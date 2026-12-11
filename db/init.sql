CREATE TABLE IF NOT EXISTS products (
  id SERIAL PRIMARY KEY,
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  price NUMERIC(12,2) NOT NULL CHECK (price >= 0),
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS suppliers (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT,
  phone TEXT
);

CREATE TABLE IF NOT EXISTS customers (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  points INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id SERIAL PRIMARY KEY,
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'received', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS purchase_order_items (
  order_id INTEGER NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (order_id, product_id)
);

CREATE TABLE IF NOT EXISTS sales (
  id SERIAL PRIMARY KEY,
  customer_id INTEGER REFERENCES customers(id),
  branch TEXT NOT NULL,
  total NUMERIC(12,2) NOT NULL CHECK (total >= 0),
  points_earned INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sale_items (
  sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(12,2) NOT NULL CHECK (unit_price >= 0),
  PRIMARY KEY (sale_id, product_id)
);

INSERT INTO products (sku, name, category, price, stock) VALUES
  ('FM-001', 'Irish Potatoes (1kg)', 'Produce', 1200, 100),
  ('FM-002', 'Fresh Milk (1L)', 'Dairy', 1500, 60),
  ('FM-003', 'Rice (2kg)', 'Pantry', 3200, 45),
  ('FM-004', 'Cooking Oil (1L)', 'Pantry', 2800, 40)
ON CONFLICT (sku) DO NOTHING;

INSERT INTO suppliers (name, email, phone)
SELECT 'Kigali Fresh Produce', 'orders@kigalifresh.example', '+250788000001'
WHERE NOT EXISTS (SELECT 1 FROM suppliers WHERE name = 'Kigali Fresh Produce');
INSERT INTO suppliers (name, email, phone)
SELECT 'Rwanda Dairy Cooperative', 'supply@rwandadairy.example', '+250788000002'
WHERE NOT EXISTS (SELECT 1 FROM suppliers WHERE name = 'Rwanda Dairy Cooperative');
