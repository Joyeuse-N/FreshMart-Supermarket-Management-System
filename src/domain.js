function validateSale(items) {
  if (!Array.isArray(items) || items.length === 0) {
    return 'Sale must contain at least one item';
  }

  const productIds = new Set();
  for (const item of items) {
    if (!item || !Number.isInteger(Number(item.productId)) || Number(item.productId) < 1) {
      return 'Each item must have a valid productId';
    }
    if (!Number.isInteger(Number(item.quantity)) || Number(item.quantity) < 1) {
      return 'Each item must have a positive integer quantity';
    }
    if (productIds.has(Number(item.productId))) {
      return 'Each product may only appear once';
    }
    productIds.add(Number(item.productId));
  }

  return null;
}

function calculateLoyaltyPoints(total) {
  return Math.floor(Number(total) / 1000);
}

module.exports = { calculateLoyaltyPoints, validateSale };
