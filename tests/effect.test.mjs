// Unit tests for the "Play animation" action's placement (scripts/actions.js), with Sequencer stubbed:
// every effect records what it was told, so the test reads where, how big and how late each copy plays.
import { test } from "node:test";
import assert from "node:assert/strict";

Math.clamp ??= (n, min, max) => Math.min(Math.max(n, min), max);
globalThis.foundry = { utils: { deepClone: v => structuredClone(v), randomID: () => "r" } };
globalThis.game = {
  settings: { get: () => true }, user: { isGM: true, id: "gm" }, users: [], socket: { emit() {}, on() {} },
  i18n: { localize: k => k, format: k => k }, modules: new Map([["sequencer", { active: true }]])
};
globalThis.ui = { notifications: { warn() {}, info() {} } };
globalThis.Hooks = { on() {}, once() {}, callAll() {} };

let played = [];
globalThis.Sequence = class {
  constructor() { this.effects = []; }
  effect() {
    const e = { delay: 0, below: false };
    const api = {
      file: f => (e.file = f, api), atLocation: p => (e.at = p, api), size: s => (e.size = s, api),
      scaleToObject: s => (e.scaleToObject = s, api), delay: d => (e.delay = d, api), belowTokens: () => (e.below = true, api)
    };
    this.effects.push(e);
    return api;
  }
  async play() { played.push(this.effects); }
};

const { ACTIONS } = await import("../scripts/actions.js");
const run = (action, tile) => { played = []; return ACTIONS.effect.run({ file: "fx.webm", scale: 1, below: false, ...action }, { tile, scene: {}, depth: 0 }); };
const strip = { x: 1800, y: 3800, width: 4000, height: 300 };

test("Repeated along this tile plays 13 copies on a 40 x 3 strip, in one sequence", async () => {
  await run({ at: "repeat", stagger: 250 }, strip);
  assert.equal(played.length, 1);
  const fx = played[0];
  assert.equal(fx.length, 13);
  assert.ok(fx.every(e => e.file === "fx.webm" && e.at.y === 3950 && Math.abs(e.size.width - 4000 / 13) < 1e-6 && e.size.height === 300));
  assert.ok(fx.every(e => e.delay >= 0 && e.delay <= 250));
});

test("scale, below tokens and stagger 0 apply to every copy", async () => {
  await run({ at: "repeat", stagger: 0, scale: 1.5, below: true }, strip);
  const fx = played[0];
  assert.ok(fx.every(e => e.delay === 0 && e.below && e.size.height === 450));
});

test("This tile still plays one effect the size of the tile", async () => {
  await run({ at: "tile" }, strip);
  assert.equal(played[0].length, 1);
  assert.deepEqual(played[0][0].size, { width: 4000, height: 300 });
});

test("the summary names the repeat placement", () => {
  assert.equal(ACTIONS.effect.summary({ at: "repeat", file: "a/b/fx.webm" }), "DXTT.Option.RepeatTile · fx.webm");
});

/* ---- Reveal: an animation on each token shown ---- */

globalThis.canvas = { scene: { id: "here" } };

function token(id, hidden, x = 0, y = 0, scene = "here") {
  return { id, documentName: "Token", hidden, x, y, width: 1, height: 1, parent: { id: scene, grid: { sizeX: 100, sizeY: 100 } },
    updates: [], async update(d) { this.updates.push(d); Object.assign(this, d); } };
}

test("Reveal plays the animation once per token it shows, sized to the token", async () => {
  const a = token("a", true, 0, 0), b = token("b", true, 300, 100), c = token("c", false, 500, 500);
  const docs = { a, b, c };
  globalThis.fromUuidSync = uuid => docs[uuid];
  played = [];
  await ACTIONS.reveal.run({ docs: ["a", "b", "c"], mode: "show", effect: "puff.webm", effectScale: 1.5 }, { depth: 0 });
  assert.equal(played.length, 1);
  const fx = played[0];
  assert.equal(fx.length, 2);                                   // c was already visible
  assert.deepEqual(fx.map(e => e.at), [{ x: 50, y: 50 }, { x: 350, y: 150 }]);
  assert.ok(fx.every(e => e.file === "puff.webm" && e.size.width === 150 && e.size.height === 150));
  assert.equal(a.hidden, false); assert.equal(b.hidden, false); assert.equal(c.updates.length, 0);
});

test("Reveal plays nothing without an effect, or when it hides tokens", async () => {
  const a = token("a", true), b = token("b", false);
  globalThis.fromUuidSync = uuid => ({ a, b })[uuid];
  played = [];
  await ACTIONS.reveal.run({ docs: ["a"], mode: "show", effect: "" }, { depth: 0 });
  await ACTIONS.reveal.run({ docs: ["b"], mode: "hide", effect: "puff.webm" }, { depth: 0 });
  assert.equal(played.length, 0);
  assert.equal(a.hidden, false); assert.equal(b.hidden, true);
});

test("Reveal clamps a bad scale and skips tokens on another scene, but still reveals them", async () => {
  const a = token("a", true), b = token("b", true, 0, 0, "elsewhere");
  globalThis.fromUuidSync = uuid => ({ a, b })[uuid];
  played = [];
  await ACTIONS.reveal.run({ docs: ["a", "b"], mode: "show", effect: "puff.webm", effectScale: 1e308 }, { depth: 0 });
  assert.equal(played.length, 1);
  assert.equal(played[0].length, 1);                            // only the token on the viewed scene
  assert.equal(played[0][0].size.width, 1000);                  // 100 px × the clamped scale 10
  assert.equal(a.hidden, false); assert.equal(b.hidden, false);
});

test("An animation that throws doesn't stop the reveal", async () => {
  const a = token("a", true);
  globalThis.fromUuidSync = uuid => ({ a })[uuid];
  const real = globalThis.Sequence;
  globalThis.Sequence = class { effect() { throw new Error("bad file"); } };
  try {
    await ACTIONS.reveal.run({ docs: ["a"], mode: "show", effect: "puff.webm", effectScale: 1.5 }, { depth: 0 });
  } finally { globalThis.Sequence = real; }
  assert.equal(a.hidden, false);
});
