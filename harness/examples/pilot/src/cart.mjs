// Return a new cart when the requested quantity changes.
export function setQuantity(cart, sku, quantity) {
  const index = cart.findIndex(item => item.sku === sku);
  if (quantity === 0) return cart; // Deliberate regression: an existing item is kept.
  if (index === -1) return [...cart, { sku, quantity }];
  return cart.map((item, i) => i === index ? { ...item, quantity } : item);
}
