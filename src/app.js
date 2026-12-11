const express = require('express');
const { calculateLoyaltyPoints, validateSale } = require('./domain');

function createApp(pool) {
  const app = express();
  app.use(express.json({ limit: '100kb' }));
  app.use(express.static('public'));

  app.get('/health', async (req, res) => {
    try {
      await pool.query('SELECT 1');
      res.json({ status: 'ok' });
    } catch (error) {
      console.error('Database health check failed:', error.message);
      res.status(503).json({ status: 'unavailable' });
    }
  });

  app.get('/api/products', async (req, res, next) => {
    try {
      const { rows } = await pool.query(
        'SELECT id, sku, name, category, price, stock FROM products ORDER BY name'
      );
      res.json(rows);
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/products', async (req, res, next) => {
    const { sku, name, category, price, stock } = req.body;
    if (!sku || !name || !category || !Number.isFinite(Number(price)) || Number(price) < 0 ||
        !Number.isInteger(Number(stock)) || Number(stock) < 0) {
      return res.status(400).json({ error: 'sku, name, category, non-negative price and stock are required' });
    }
    try {
      const { rows } = await pool.query(
        `INSERT INTO products (sku, name, category, price, stock)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, sku, name, category, price, stock`,
        [sku.trim(), name.trim(), category.trim(), Number(price), Number(stock)]
      );
      res.status(201).json(rows[0]);
    } catch (error) {
      if (error.code === '23505') {
        return res.status(409).json({ error: 'A product with that SKU already exists' });
      }
      next(error);
    }
  });

  app.get('/api/suppliers', async (req, res, next) => {
    try {
      const { rows } = await pool.query(
        'SELECT id, name, email, phone FROM suppliers ORDER BY name'
      );
      res.json(rows);
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/orders', async (req, res, next) => {
    const { supplierId, items } = req.body;
    if (!Number.isInteger(Number(supplierId)) || !Array.isArray(items) || items.length === 0 ||
        items.some(item => !item || !Number.isInteger(Number(item.productId)) || !Number.isInteger(Number(item.quantity)) || Number(item.quantity) < 1)) {
      return res.status(400).json({ error: 'A supplier and at least one valid product/quantity are required' });
    }
    let client;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const orderResult = await client.query(
        'INSERT INTO purchase_orders (supplier_id) VALUES ($1) RETURNING id, supplier_id, status, created_at',
        [supplierId]
      );
      for (const item of items) {
        await client.query(
          'INSERT INTO purchase_order_items (order_id, product_id, quantity) VALUES ($1, $2, $3)',
          [orderResult.rows[0].id, item.productId, item.quantity]
        );
      }
      await client.query('COMMIT');
      res.status(201).json({ ...orderResult.rows[0], items });
    } catch (error) {
      if (client) await client.query('ROLLBACK');
      if (error.code === '23503') {
        return res.status(400).json({ error: 'Supplier or product does not exist' });
      }
      next(error);
    } finally {
      if (client) client.release();
    }
  });

  app.get('/api/loyalty/:phone', async (req, res, next) => {
    try {
      const { rows } = await pool.query(
        'SELECT id, name, phone, points FROM customers WHERE phone = $1',
        [req.params.phone]
      );
      if (!rows.length) return res.status(404).json({ error: 'Customer not found' });
      res.json(rows[0]);
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/loyalty', async (req, res, next) => {
    const { name, phone } = req.body;
    if (!name || !phone) return res.status(400).json({ error: 'name and phone are required' });
    try {
      const { rows } = await pool.query(
        'INSERT INTO customers (name, phone) VALUES ($1, $2) RETURNING id, name, phone, points',
        [name.trim(), phone.trim()]
      );
      res.status(201).json(rows[0]);
    } catch (error) {
      if (error.code === '23505') return res.status(409).json({ error: 'Phone number is already registered' });
      next(error);
    }
  });

  app.post('/api/sales', async (req, res, next) => {
    const { items, customerId } = req.body;
    const validationError = validateSale(items);
    if (validationError) return res.status(400).json({ error: validationError });

    let client;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const saleItems = [];
      let totalCents = 0;
      for (const item of items) {
        const { rows } = await client.query(
          'SELECT id, name, price, stock FROM products WHERE id = $1 FOR UPDATE',
          [item.productId]
        );
        if (!rows.length) {
          const error = new Error(`Product ${item.productId} was not found`);
          error.status = 404;
          throw error;
        }
        const product = rows[0];
        if (product.stock < item.quantity) {
          const error = new Error(`Insufficient stock for ${product.name}`);
          error.status = 409;
          throw error;
        }
        const unitPriceCents = Math.round(Number(product.price) * 100);
        const lineTotalCents = unitPriceCents * item.quantity;
        totalCents += lineTotalCents;
        saleItems.push({ product, quantity: item.quantity, unitPriceCents, lineTotalCents });
      }

      const pointsEarned = calculateLoyaltyPoints(totalCents / 100);
      const saleResult = await client.query(
        'INSERT INTO sales (customer_id, branch, total, points_earned) VALUES ($1, $2, $3, $4) RETURNING id, branch, total, points_earned, created_at',
        [customerId || null, process.env.BRANCH_NAME || 'Kigali Central', totalCents / 100, pointsEarned]
      );
      for (const item of saleItems) {
        await client.query(
          'UPDATE products SET stock = stock - $1 WHERE id = $2',
          [item.quantity, item.product.id]
        );
        await client.query(
          'INSERT INTO sale_items (sale_id, product_id, quantity, unit_price) VALUES ($1, $2, $3, $4)',
          [saleResult.rows[0].id, item.product.id, item.quantity, item.unitPriceCents / 100]
        );
      }
      if (customerId) {
        const customer = await client.query(
          'UPDATE customers SET points = points + $1 WHERE id = $2 RETURNING id',
          [pointsEarned, customerId]
        );
        if (!customer.rowCount) {
          const error = new Error('Customer was not found');
          error.status = 404;
          throw error;
        }
      }
      await client.query('COMMIT');
      res.status(201).json({ ...saleResult.rows[0], items: saleItems.map(item => ({
        productId: item.product.id,
        name: item.product.name,
        quantity: item.quantity,
        unitPrice: Number(item.product.price),
        lineTotal: item.lineTotalCents / 100
      })) });
    } catch (error) {
      if (client) await client.query('ROLLBACK');
      if (error.status) return res.status(error.status).json({ error: error.message });
      if (error.code === '23503') return res.status(400).json({ error: 'Customer does not exist' });
      next(error);
    } finally {
      if (client) client.release();
    }
  });

  app.get('/api/reports/daily', async (req, res, next) => {
    try {
      const branch = req.query.branch || process.env.BRANCH_NAME || 'Kigali Central';
      const { rows } = await pool.query(
        `SELECT COUNT(*)::int AS transactions,
                COALESCE(SUM(total), 0)::numeric(12,2) AS revenue,
                COALESCE(SUM(points_earned), 0)::int AS points_earned
         FROM sales WHERE branch = $1 AND created_at >= CURRENT_DATE AND created_at < CURRENT_DATE + INTERVAL '1 day'`,
        [branch]
      );
      res.json({ branch, ...rows[0] });
    } catch (error) {
      next(error);
    }
  });

  app.use((req, res) => res.status(404).json({ error: 'Not found' }));
  app.use((error, req, res, next) => {
    console.error(error);
    res.status(500).json({ error: 'Internal server error' });
  });
  return app;
}

module.exports = { createApp };
