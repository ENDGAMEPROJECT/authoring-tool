/**
 * Schema access helpers.
 *
 * Nothing in this editor hardcodes a room's content shapes. Everything is
 * driven by the selected room's content-schema.json, which is owned by that
 * room's repository and pulled in by `npm run sync-engine -- --room <id>`.
 *
 * `schema` and `files` are exported as `let` so that activating a room updates
 * them for every importer — ES module bindings are live. Nothing may read them
 * at module scope; by the time any editor component renders, a room has been
 * chosen.
 */
export let schema = null;
export let files = [];
export let activeRoomId = null;

export function setActiveSchema(roomId, s) {
  activeRoomId = roomId;
  schema = s;
  files = s.files ?? [];
}

export const fileById = (id) => files.find((f) => f.id === id);

/** Resolve a dotted path like "puzzle.isBot" or "stats.followersCount". */
export const get = (obj, dotted) =>
  dotted.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);

export const set = (obj, dotted, value) => {
  const keys = dotted.split('.');
  const last = keys.pop();
  let cur = obj;
  for (const k of keys) {
    if (cur[k] == null || typeof cur[k] !== 'object') cur[k] = {};
    cur = cur[k];
  }
  cur[last] = value;
  return obj;
};

/** "parallel" files share rows across languages; "independent" ones do not. */
export const isParallel = (file) => file.layout === 'parallel';

/** Path for a content file in the bundle, with {lang} substituted. */
export const pathFor = (file, lang) => file.path.replace('{lang}', lang);

/**
 * `showIf` / `requiredIf` conditions, e.g. { platform: "escapp" }. Every key
 * must match for the condition to hold.
 */
export const conditionHolds = (cond, value) =>
  !cond || Object.entries(cond).every(([k, want]) => get(value, k) === want);

/** Fields that apply given the current values — the xAPI/Escapp swap uses this. */
export const visibleFields = (fields, value) =>
  fields.filter((f) => conditionHolds(f.showIf, value));

/** `required` can be unconditional or contingent on another field. */
export const isRequired = (field, value) =>
  field.required === true || conditionHolds(field.requiredIf, value) && !!field.requiredIf;

export const mediaProfiles = () => schema?.media?.images?.profiles ?? {};
