import test from 'node:test';
import assert from 'node:assert/strict';
import { verticalNeighbor } from '@/app/lib/itemNav';

// Three folders, then files in rows of two wider tiles: 3 4 / 5.
const rects = [[0, 0, 100], [110, 0, 100], [220, 0, 100], [0, 80, 155], [165, 80, 155], [0, 300, 155]];
const container = {
  querySelector(selector) {
    const rect = rects[Number(selector.match(/"(-?\d+)"/)[1])];
    return rect ? { getBoundingClientRect: () => ({ left: rect[0], top: rect[1], width: rect[2] }) } : null;
  },
};

test('arrows move to the closest item in the next row, across sections', () => {
  assert.equal(verticalNeighbor(container, 0, 1), 3);
  assert.equal(verticalNeighbor(container, 2, 1), 4);
  assert.equal(verticalNeighbor(container, 4, 1), 5); // short last row
  assert.equal(verticalNeighbor(container, 4, -1), 2);
});

test('arrows stay put at the edges', () => {
  assert.equal(verticalNeighbor(container, 1, -1), 1);
  assert.equal(verticalNeighbor(container, 5, 1), 5);
  assert.equal(verticalNeighbor(container, 9, 1), 9);
});
