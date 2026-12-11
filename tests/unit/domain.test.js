const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateLoyaltyPoints, validateSale } = require('../../src/domain');

test('sale validation rejects empty carts and non-positive quantities', () => {
  assert.match(validateSale([]), /at least one item/);
  assert.match(validateSale([{ productId: 1, quantity: 0 }]), /positive integer/);
  assert.match(validateSale([{ productId: 'bad', quantity: 1 }]), /valid productId/);
  assert.match(validateSale([null]), /valid productId/);
});

test('sale validation accepts a cart with valid product quantities', () => {
  assert.equal(validateSale([{ productId: 1, quantity: 2 }]), null);
  assert.match(validateSale([{ productId: 1, quantity: 1 }, { productId: 1, quantity: 2 }]), /only appear once/);
});

test('loyalty awards one point for each complete 1,000 RWF', () => {
  assert.equal(calculateLoyaltyPoints(999), 0);
  assert.equal(calculateLoyaltyPoints(2500), 2);
});
