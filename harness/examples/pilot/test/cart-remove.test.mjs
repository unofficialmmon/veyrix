import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setQuantity } from '../src/cart.mjs';

test('zero removes the existing item', () => {
  const cart = [{ sku: 'tea', quantity: 2 }, { sku: 'bread', quantity: 1 }];
  assert.deepEqual(setQuantity(cart, 'tea', 0), [{ sku: 'bread', quantity: 1 }]);
  assert.deepEqual(cart, [{ sku: 'tea', quantity: 2 }, { sku: 'bread', quantity: 1 }]);
});

test('zero for an absent item leaves the cart unchanged', () => {
  const cart = [{ sku: 'tea', quantity: 2 }];
  assert.deepEqual(setQuantity(cart, 'coffee', 0), [{ sku: 'tea', quantity: 2 }]);
});
