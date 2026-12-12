/**
 * The Sequencer side of the "Play animation" and "Stop animation" actions: how one action's settings become
 * Sequencer effects. Kept apart from Foundry's documents so it can be unit tested with a stub Sequence.
 *
 * A file is a path (modules/jb2a_patreon/Library/…/x.webm) or a Sequencer database entry (jb2a.explosion.01.orange,
 * blfx.spell.template.circle.explosion1.fireball1.orange). Sequencer picks the right length of a ranged entry
 * (05ft / 15ft / 30ft / …) itself when the effect is stretched from one place to another.
 */

export const SEQUENCER_ID = "sequencer";

/** Most repeats one action plays. */
export const MAX_REPEATS = 20;

/** Sequencer's globals while the module is active, else null. */
export function sequencerApi() {
  const { Sequence, Sequencer } = globalThis;
  if (!Sequence || !Sequencer || !game.modules.get(SEQUENCER_ID)?.active) return null;
  return { Sequence, Sequencer };
}

/** A file that is a Sequencer database entry (dot path, no folder), not a file path. */
export function isDatabasePath(file) {
  const f = String(file ?? "").trim();
  return !!f && !f.includes("/") && !/\.(webm|webp|mp4|m4v|ogv|png|jpe?g|gif|svg|apng|avif)$/i.test(f);
}

/**
 * Whether Sequencer knows a database entry. File paths, and entries with a wildcard (Sequencer picks one at
 * random), are not checked.
 */
export function databaseEntryKnown(Sequencer, file) {
  if (!isDatabasePath(file) || file.includes("*")) return true;
  try {
    return Sequencer.Database?.entryExists?.(file) !== false;
  } catch {
    return true;
  }
}

const num = (v, fallback) => (Number.isFinite(Number(v)) && v !== "" && v !== null ? Number(v) : fallback);

/** The numbers of an action, checked. */
export function effectOptions(action) {
  const persist = !!action.persist;
  return {
    projectile: action.mode === "projectile",
    scale: Math.clamp(num(action.scale, 1), 0.05, 20),
    repeats: Math.clamp(Math.round(num(action.repeats, 1)), 1, MAX_REPEATS),
    repeatDelay: Math.round(Math.clamp(num(action.repeatDelay, 0.5), 0, 60) * 1000),
    duration: Math.round(Math.clamp(num(action.duration, 0), 0, 3600) * 1000),
    fade: Math.round(Math.clamp(num(action.fade, 0), 0, 60) * 1000),
    opacity: Math.clamp(num(action.opacity, 1), 0, 1),
    randomRotation: !!action.randomRotation && action.mode !== "projectile",
    mirror: !!action.mirror,
    below: !!action.below,
    persist,
    name: persist ? String(action.name ?? "").trim() : "",
    wait: !!action.wait && !persist
  };
}

/**
 * Add one effect per place to a Sequence.
 * @param {object} seq     a Sequencer Sequence (or a stub with the same chain methods)
 * @param {string} file    file path or database entry
 * @param {object} opts    from effectOptions
 * @param {object[]} places  where to play: {point:{x,y}, size:{width,height}} or {token: TokenDocument}
 * @param {object} [more]  {from: {x,y}|document (projectiles start there), origin: uuid, users: user ids or null}
 * @returns {number} how many effects were added
 */
export function addEffects(seq, file, opts, places, { from = null, origin = null, users = null } = {}) {
  let added = 0;
  places.forEach((place, i) => {
    const fx = seq.effect().file(file);
    if (opts.projectile) {
      const to = place.token ?? place.point;
      fx.atLocation(from);
      if (opts.persist && place.token) fx.stretchTo(to, { attachTo: true });
      else fx.stretchTo(to);
      if (opts.scale !== 1) fx.scale(opts.scale);
    } else if (place.token) {
      if (opts.persist) fx.attachTo(place.token);
      else fx.atLocation(place.token);
      fx.scaleToObject(opts.scale);
    } else {
      fx.atLocation(place.point).size({ width: place.size.width * opts.scale, height: place.size.height * opts.scale });
    }
    if (opts.below) fx.belowTokens();
    if (opts.randomRotation) fx.randomRotation();
    if (opts.mirror) fx.randomizeMirrorY();
    if (opts.opacity < 1) fx.opacity(opts.opacity);
    if (opts.duration) fx.duration(opts.duration);
    if (opts.fade) fx.fadeIn(opts.fade).fadeOut(opts.fade);
    if (opts.repeats > 1) fx.repeats(opts.repeats, opts.repeatDelay);
    if (opts.persist) {
      fx.persist();
      if (opts.name) fx.name(opts.name);
    }
    if (origin) fx.origin(origin);
    if (Array.isArray(users)) fx.forUsers(users);
    if (opts.wait && i === places.length - 1) fx.waitUntilFinished();
    added++;
  });
  return added;
}

/**
 * End lasting animations: those with a name (on the scene), or all that a tile started.
 * @returns {Promise<boolean>} false when there was nothing to ask Sequencer for
 */
export async function endEffects(Sequencer, { name = "", origin = null, sceneId = null } = {}) {
  const filter = {};
  if (name) filter.name = name;
  else if (origin) filter.origin = origin;
  else return false;
  if (sceneId) filter.sceneId = sceneId;
  await Sequencer.EffectManager.endEffects(filter);
  return true;
}
