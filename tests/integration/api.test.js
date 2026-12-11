const test = require('node:test');
const assert = require('node:assert/strict');
const { Pool } = require('pg');
const { createApp } = require('../../src/app');

const databaseUrl = process.env.TEST_DATABASE_URL;

if (!databaseUrl) {
  throw new Error('TEST_DATABASE_URL is required. Run "npm run test:integration" to load it from .env or the running Compose database.');
}

test('FreshMart API persists inventory, processes sales, and reports daily totals', async () => {
  const pool = new Pool({ connectionString: databaseUrl });
  const app = createApp(pool);
  const server = app.listen(0);
  const address = await new Promise(resolve => server.once('listening', () => resolve(server.address())));
  const baseUrl = `http://127.0.0.1:${address.port}`;
  let saleId;
  let orderId;
  let customerId;
  let customerPhone;
  let productSku;

  try {
    const healthResponse = await fetch(`${baseUrl}/health`);
    assert.equal(healthResponse.status, 200);

    const suppliersResponse = await fetch(`${baseUrl}/api/suppliers`);
    assert.equal(suppliersResponse.status, 200);
    const suppliers = await suppliersResponse.json();
    assert.ok(suppliers.length > 0);

    const suffix = Date.now();
    productSku = `TEST-${suffix}`;
    customerPhone = `+2507${String(suffix).slice(-8)}`;
    const productResponse = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sku: productSku, name: 'Test apples', category: 'Produce', price: 2500, stock: 8 })
    });
    assert.equal(productResponse.status, 201);
    const product = await productResponse.json();

    const customerResponse = await fetch(`${baseUrl}/api/loyalty`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Integration Test Customer', phone: customerPhone })
    });
    assert.equal(customerResponse.status, 201);
    const customer = await customerResponse.json();
    customerId = customer.id;

    const customerLookupResponse = await fetch(`${baseUrl}/api/loyalty/${encodeURIComponent(customerPhone)}`);
    assert.equal(customerLookupResponse.status, 200);
    assert.equal((await customerLookupResponse.json()).id, customerId);

    const orderResponse = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        supplierId: suppliers[0].id,
        items: [{ productId: product.id, quantity: 3 }]
      })
    });
    assert.equal(orderResponse.status, 201);
    orderId = (await orderResponse.json()).id;

    const saleResponse = await fetch(`${baseUrl}/api/sales`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ customerId, items: [{ productId: product.id, quantity: 2 }] })
    });
    assert.equal(saleResponse.status, 201);
    const sale = await saleResponse.json();
    saleId = sale.id;
    assert.equal(Number(sale.total), 5000);
    assert.equal(sale.points_earned, 5);

    const inventoryResponse = await fetch(`${baseUrl}/api/products`);
    const inventory = await inventoryResponse.json();
    assert.equal(inventory.find(item => item.id === product.id).stock, 6);

    const updatedCustomerResponse = await fetch(`${baseUrl}/api/loyalty/${encodeURIComponent(customerPhone)}`);
    assert.equal((await updatedCustomerResponse.json()).points, 5);

    const reportResponse = await fetch(`${baseUrl}/api/reports/daily`);
    const report = await reportResponse.json();
    assert.ok(Number(report.transactions) >= 1);
    assert.ok(Number(report.revenue) >= 5000);
  } finally {
    await new Promise(resolve => server.close(resolve));
    if (saleId) await pool.query('DELETE FROM sales WHERE id = $1', [saleId]);
    if (orderId) await pool.query('DELETE FROM purchase_orders WHERE id = $1', [orderId]);
    if (productSku) await pool.query('DELETE FROM products WHERE sku = $1', [productSku]);
    if (customerId) await pool.query('DELETE FROM customers WHERE id = $1', [customerId]);
    await pool.end();
  }
});
