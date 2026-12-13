// Unit tests for repeatCells (scripts/geometry.js), the cells "Repeated along this tile" plays an effect in.
import { test } from "node:test";
import assert from "node:assert/strict";

const { repeatCells, MAX_REPEAT } = await import("../scripts/geometry.js");

const near = (a, b) => Math.abs(a - b) < 1e-6;

test("a 40 x 3 strip gets 13 cells that cover it exactly", () => {
  const tile = { x: 1800, y: 3800, width: 4000, height: 300 };
  const cells = repeatCells(tile);
  assert.equal(cells.length, 13);
  const left = cells[0].x - cells[0].width / 2, right = cells.at(-1).x + cells.at(-1).width / 2;
  assert.ok(near(left, 1800) && near(right, 5800));
  for (const c of cells) {
    assert.ok(near(c.y, 3950) && near(c.height, 300) && near(c.width, 4000 / 13));
  }
});

test("a tall strip repeats down its height", () => {
  const cells = repeatCells({ x: 0, y: 0, width: 100, height: 500 });
  assert.equal(cells.length, 5);
  assert.deepEqual(cells.map(c => c.y), [50, 150, 250, 350, 450]);
  assert.ok(cells.every(c => c.x === 50 && c.width === 100 && c.height === 100));
});

test("a square or nearly square tile is one cell, the whole tile", () => {
  assert.deepEqual(repeatCells({ x: 10, y: 20, width: 200, height: 200 }), [{ x: 110, y: 120, width: 200, height: 200 }]);
  const one = repeatCells({ x: 0, y: 0, width: 400, height: 300 });
  assert.equal(one.length, 1);
  assert.ok(near(one[0].width, 400) && near(one[0].height, 300));
});

test("rotation moves the cell centres along the rotated tile", () => {
  const cells = repeatCells({ x: 0, y: 0, width: 300, height: 100, rotation: 90 });
  assert.equal(cells.length, 3);
  // centre (150, 50); the long side now runs vertically
  assert.ok(cells.every(c => near(c.x, 150)));
  assert.deepEqual(cells.map(c => Math.round(c.y)), [-50, 50, 150]);
});

test("negative sizes count as their size, empty tiles give no cells, and the count is capped", () => {
  assert.equal(repeatCells({ x: 0, y: 0, width: -300, height: 100 }).length, 3);
  assert.deepEqual(repeatCells({ x: 0, y: 0, width: 0, height: 100 }), []);
  assert.equal(repeatCells({ x: 0, y: 0, width: 100000, height: 100 }).length, MAX_REPEAT);
});
