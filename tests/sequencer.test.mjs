// Unit tests for the Sequencer side of the "Play animation" / "Stop animation" actions (scripts/sequencer.js).
// A stub Sequence records the chain calls, so no Foundry or Sequencer is needed.
import { test } from "node:test";
import assert from "node:assert/strict";

Math.clamp ??= (n, min, max) => Math.min(Math.max(n, min), max);
globalThis.game = { modules: new Map() };

const { isDatabasePath, databaseEntryKnown, effectOptions, addEffects, endEffects, sequencerApi, MAX_REPEATS } =
  await import("../scripts/sequencer.js");

/** A Sequence stub: each effect() is a list of [method, ...args]. */
function stubSequence() {
  const effects = [];
  return {
    effects,
    effect() {
      const calls = [];
      effects.push(calls);
      const fx = new Proxy({}, { get: (_t, name) => (...args) => { calls.push([name, ...args]); return fx; } });
      return fx;
    }
  };
}
const names = calls => calls.map(c => c[0]);
const call = (calls, name) => calls.find(c => c[0] === name);

test("database entries and file paths are told apart", () => {
  assert.equal(isDatabasePath("jb2a.explosion.01.orange"), true);
  assert.equal(isDatabasePath("blfx.spell.template.circle.explosion1.fireball1.orange"), true);
  assert.equal(isDatabasePath("modules/JB2A_DnD5e/Library/Generic/Explosion/Explosion_01_Orange_400x400.webm"), false);
  assert.equal(isDatabasePath("explosion.webm"), false);
  assert.equal(isDatabasePath(""), false);
});

test("unknown database entries are caught; files and wildcards are not checked", () => {
  const Sequencer = { Database: { entryExists: p => p === "jb2a.explosion.01.orange" } };
  assert.equal(databaseEntryKnown(Sequencer, "jb2a.explosion.01.orange"), true);
  assert.equal(databaseEntryKnown(Sequencer, "jb2a.explosion.99.pink"), false);
  assert.equal(databaseEntryKnown(Sequencer, "jb2a.explosion.*"), true);
  assert.equal(databaseEntryKnown(Sequencer, "worlds/x/boom.webm"), true);
  assert.equal(databaseEntryKnown({ Database: { entryExists() { throw new Error("x"); } } }, "jb2a.a"), true);
});

test("sequencerApi needs the module active and its globals", () => {
  assert.equal(sequencerApi(), null);
  globalThis.Sequence = class {};
  globalThis.Sequencer = {};
  game.modules.set("sequencer", { active: true });
  assert.ok(sequencerApi());
  game.modules.set("sequencer", { active: false });
  assert.equal(sequencerApi(), null);
  delete globalThis.Sequence;
  delete globalThis.Sequencer;
});

test("options are clamped and old actions keep their behaviour", () => {
  const old = effectOptions({ file: "x.webm", at: "token", scale: 1, below: false });
  assert.deepEqual(old, {
    projectile: false, scale: 1, repeats: 1, repeatDelay: 500, duration: 0, fade: 0, opacity: 1,
    randomRotation: false, mirror: false, below: false, persist: false, name: "", wait: false
  });
  const o = effectOptions({ repeats: 999, repeatDelay: 1.25, duration: 4, fade: 0.5, opacity: 3, scale: "", persist: true, name: " pit ", wait: true });
  assert.equal(o.repeats, MAX_REPEATS);
  assert.equal(o.repeatDelay, 1250);
  assert.equal(o.duration, 4000);
  assert.equal(o.fade, 500);
  assert.equal(o.opacity, 1);
  assert.equal(o.scale, 1);
  assert.equal(o.name, "pit");
  assert.equal(o.wait, false, "a lasting animation never ends, so it is not waited for");
  assert.equal(effectOptions({ mode: "projectile", randomRotation: true }).randomRotation, false);
});

test("an animation on a token scales to it; on an area it is sized to it", () => {
  const seq = stubSequence();
  const token = { id: "t1" };
  const n = addEffects(seq, "jb2a.explosion.01.orange", effectOptions({ scale: 1.5, below: true }), [
    { token },
    { point: { x: 50, y: 60 }, size: { width: 100, height: 200 } }
  ], { origin: "Scene.s.Tile.a" });
  assert.equal(n, 2);
  const [a, b] = seq.effects;
  assert.deepEqual(a.slice(0, 3), [["file", "jb2a.explosion.01.orange"], ["atLocation", token], ["scaleToObject", 1.5]]);
  assert.ok(call(a, "belowTokens"));
  assert.deepEqual(call(a, "origin"), ["origin", "Scene.s.Tile.a"]);
  assert.deepEqual(call(b, "atLocation"), ["atLocation", { x: 50, y: 60 }]);
  assert.deepEqual(call(b, "size"), ["size", { width: 150, height: 300 }]);
  assert.equal(call(a, "forUsers"), undefined);
});

test("a projectile is stretched from the source to each target", () => {
  const seq = stubSequence();
  const from = { x: 0, y: 0 };
  const t1 = { id: "t1" }, t2 = { id: "t2" };
  addEffects(seq, "blfx.weapon.range.snipe.arrow2.physical.impact1.red",
    effectOptions({ mode: "projectile", repeats: 3, repeatDelay: 0.2, wait: true }), [{ token: t1 }, { token: t2 }], { from, users: ["u1"] });
  for (const fx of seq.effects) {
    assert.deepEqual(call(fx, "atLocation"), ["atLocation", from]);
    assert.equal(call(fx, "scaleToObject"), undefined);
    assert.deepEqual(call(fx, "repeats"), ["repeats", 3, 200]);
    assert.deepEqual(call(fx, "forUsers"), ["forUsers", ["u1"]]);
  }
  assert.deepEqual(call(seq.effects[0], "stretchTo"), ["stretchTo", t1]);
  assert.deepEqual(call(seq.effects[1], "stretchTo"), ["stretchTo", t2]);
  assert.equal(call(seq.effects[0], "waitUntilFinished"), undefined, "only the last effect is waited for");
  assert.ok(call(seq.effects[1], "waitUntilFinished"));
});

test("a lasting animation persists, has its name and follows its token", () => {
  const seq = stubSequence();
  const token = { id: "t1" };
  addEffects(seq, "jb2a.markers.poison.dark_green.01", effectOptions({ persist: true, name: "poisoned", fade: 1, duration: 3 }), [{ token }]);
  const fx = seq.effects[0];
  assert.deepEqual(call(fx, "attachTo"), ["attachTo", token]);
  assert.equal(call(fx, "atLocation"), undefined);
  assert.ok(call(fx, "persist"));
  assert.deepEqual(call(fx, "name"), ["name", "poisoned"]);
  assert.deepEqual(call(fx, "fadeIn"), ["fadeIn", 1000]);
  assert.deepEqual(call(fx, "fadeOut"), ["fadeOut", 1000]);
  assert.ok(names(fx).includes("duration"));

  const beam = stubSequence();
  addEffects(beam, "jb2a.energy_strands.range.standard.purple.01", effectOptions({ mode: "projectile", persist: true }), [{ token }], { from: { x: 1, y: 2 } });
  assert.deepEqual(call(beam.effects[0], "stretchTo"), ["stretchTo", token, { attachTo: true }]);
});

test("stopping ends by name or by the tile that started them", async () => {
  const filters = [];
  const Sequencer = { EffectManager: { endEffects: async f => filters.push(f) } };
  assert.equal(await endEffects(Sequencer, { name: "pit", origin: "o", sceneId: "s" }), true);
  assert.equal(await endEffects(Sequencer, { origin: "Scene.s.Tile.a", sceneId: "s" }), true);
  assert.equal(await endEffects(Sequencer, {}), false);
  assert.deepEqual(filters, [{ name: "pit", sceneId: "s" }, { origin: "Scene.s.Tile.a", sceneId: "s" }]);
});
