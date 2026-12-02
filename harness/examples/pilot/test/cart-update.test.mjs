import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setQuantity } from '../src/cart.mjs';

test('positive quantity replaces the existing quantity without mutating input', () => {
  const cart = [{ sku: 'tea', quantity: 2 }, { sku: 'bread', quantity: 1 }];
  assert.deepEqual(setQuantity(cart, 'tea', 4), [{ sku: 'tea', quantity: 4 }, { sku: 'bread', quantity: 1 }]);
  assert.deepEqual(cart, [{ sku: 'tea', quantity: 2 }, { sku: 'bread', quantity: 1 }]);
});

test('positive quantity adds an absent item', () => {
  const cart = [{ sku: 'tea', quantity: 2 }];
  assert.deepEqual(setQuantity(cart, 'coffee', 1), [{ sku: 'tea', quantity: 2 }, { sku: 'coffee', quantity: 1 }]);
});
