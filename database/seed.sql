-- ============================================================================
-- Smart Retail Billing System - Initial Catalog Seed Data (Phase 5)
-- Safe to re-run (uses INSERT IGNORE on unique names and barcodes).
-- Note: User & employee accounts are seeded in Node.js using bcrypt hashing.
-- ============================================================================

USE smart_retail_billing;

INSERT IGNORE INTO categories (name, description) VALUES
  ('Dairy & Bakery', 'Milk, bread, butter, and fresh bakery items'),
  ('Beverages', 'Tea, coffee, juices, and soft drinks'),
  ('Snacks & Packaged Food', 'Chips, biscuits, noodles, and ready-to-eat items'),
  ('Personal Care', 'Soaps, shampoos, and hygiene essentials'),
  ('Household & Cleaning', 'Detergents, dishwash, and cleaning supplies');

INSERT IGNORE INTO products
  (name, barcode, category_id, cost_price, selling_price, tax_rate, stock_qty, min_stock_threshold, status)
VALUES
  (
    'Amul Taaza Milk 1L',
    '8901262010016',
    (SELECT id FROM categories WHERE name = 'Dairy & Bakery'),
    54.00, 62.00, 0.00, 45, 15, 'active'
  ),
  (
    'Whole Wheat Bread 400g',
    '8901491101837',
    (SELECT id FROM categories WHERE name = 'Dairy & Bakery'),
    32.00, 45.00, 5.00, 8, 10, 'active'
  ),
  (
    'Tata Tea Gold 500g',
    '8901052000123',
    (SELECT id FROM categories WHERE name = 'Beverages'),
    240.00, 295.00, 5.00, 25, 8, 'active'
  ),
  (
    'Real Mixed Fruit Juice 1L',
    '8901888001122',
    (SELECT id FROM categories WHERE name = 'Beverages'),
    95.00, 125.00, 12.00, 0, 10, 'active'
  ),
  (
    'Lays Classic Salted 90g',
    '8901491100519',
    (SELECT id FROM categories WHERE name = 'Snacks & Packaged Food'),
    28.00, 40.00, 12.00, 60, 15, 'active'
  ),
  (
    'Dove Cream Beauty Bar 100g',
    '8901030701122',
    (SELECT id FROM categories WHERE name = 'Personal Care'),
    48.00, 65.00, 18.00, 30, 10, 'active'
  ),
  (
    'Surf Excel Easy Wash 1kg',
    '8901030654321',
    (SELECT id FROM categories WHERE name = 'Household & Cleaning'),
    115.00, 145.00, 18.00, 6, 10, 'active'
  );
