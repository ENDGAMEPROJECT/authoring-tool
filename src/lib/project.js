/**
 * The project file.
 *
 * A project is a zip, and it is *the same zip shape* the editor can re-open.
 * Export must never be a one-way door: a teacher who emails a room to a
 * colleague has also emailed them an editable project.
 *
 *   room.json, locales/…, accounts/…, …   the content bundle
 *   media/<name>.webp                      bundled images
 *   .editor/project.json                   editor-only metadata (schema version)
 */
import JSZip from 'jszip';
import { mediaRef } from './images.js';
import { schema, files, isParallel, pathFor, activeRoomId, get } from './schema.js';

const EDITOR_META = '.editor/project.json';

/**
 * Fill in manifest settings the project does not mention, from the schema's
 * defaults. A template was written before a setting existed, and a project
 * saved by an older editor knows nothing about one added since — neither
 * should open with "no districts" or a blank reading-waits choice just because
 * their file predates the field.
 *
 * Only ever adds: a value a teacher has set, including one they deliberately
 * emptied, is left exactly as it is.
 */
export function withManifestDefaults(project) {
  if (!project?.manifest) return project;
  for (const f of schema.manifest.fields) {
    if (f.default === undefined) continue;
    if (get(project.manifest, f.name) !== undefined) continue;
    set(project.manifest, f.name, structuredClone(f.default));
  }
  return project;
}

/**
 * Heal references written before uploads knew where they lived.
 *
 * An upload used to be recorded as "logo.webp" while the file went to
 * content/media/logo.webp, so the game looked for it beside index.html and
 * showed a broken image. Any reference that names a file this project carries
 * is rewritten to the bundle-relative form the engine resolves. Saved projects
 * and exported rooms both come back through here, so a teacher reopening last
 * term's room gets it fixed by opening it.
 */
export function withMediaRefs(project) {
  const names = new Set(Object.keys(project?.media ?? {}));
  if (!names.size) return project;
  let healed = 0;
  const walk = (node) => {
    if (Array.isArray(node)) return node.map(walk);
    if (node && typeof node === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(node)) out[k] = walk(v);
      return out;
    }
    if (typeof node === 'string' && names.has(node)) { healed++; return mediaRef(node); }
    return node;
  };
  const next = { ...project, manifest: walk(project.manifest), content: walk(project.content) };
  if (healed) console.info(`[editor] repointed ${healed} image reference(s) at the room's own media folder.`);
  return next;
}

export function emptyProject(languages = ['en']) {
  const manifest = {};
  for (const f of schema.manifest.fields) {
    if (f.default !== undefined) set(manifest, f.name, structuredClone(f.default));
  }
  manifest.languages = languages;
  manifest.defaultLanguage = languages[0];

  const content = {};
  for (const file of files) {
    if (file.shape === 'tree') content[file.id] = Object.fromEntries(languages.map((l) => [l, {}]));
    else if (file.shape === 'groupedArray') content[file.id] = Object.fromEntries((file.groups ?? []).map((g) => [g, []]));
    else if (isParallel(file)) content[file.id] = [];
    else content[file.id] = Object.fromEntries(languages.map((l) => [l, []]));
  }

  return { roomType: activeRoomId, manifest, content, media: {}, config: defaultConfig() };
}

/** Deployment settings seeded from the schema, so nothing starts empty. */
export function defaultConfig() {
  const config = {};
  for (const f of schema.deploymentConfig?.fields ?? []) {
    if (f.default !== undefined) set(config, f.name, structuredClone(f.default));
  }
  return config;
}

function set(obj, dotted, value) {
  const keys = dotted.split('.');
  const last = keys.pop();
  let cur = obj;
  for (const k of keys) {
    if (cur[k] == null || typeof cur[k] !== 'object') cur[k] = {};
    cur = cur[k];
  }
  cur[last] = value;
}

/** Serialise a project to a zip Blob. */
export async function saveProject(project) {
  const zip = new JSZip();
  const langs = project.manifest.languages ?? ['en'];

  zip.file('room.json', JSON.stringify(project.manifest, null, 2));

  for (const file of files) {
    const data = project.content[file.id];
    if (data == null) continue;
    if (file.path.includes('{lang}')) {
      for (const lang of langs) {
        zip.file(pathFor(file, lang), JSON.stringify(data[lang] ?? (file.shape === 'tree' ? {} : []), null, 2));
      }
    } else {
      zip.file(file.path, JSON.stringify(data, null, 2));
    }
  }

  for (const [name, blob] of Object.entries(project.media)) {
    zip.file(`media/${name}`, blob);
  }

  zip.file(EDITOR_META, JSON.stringify({
    roomType: activeRoomId,
    schemaVersion: schema.schemaVersion,
    savedAt: new Date().toISOString(),
    tool: 'er2-authoring-tool',
    // Remembered so a reopened project can still be compared with the room it began as.
    ...(project._meta?.from ? { from: project._meta.from } : {}),
  }, null, 2));

  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

/** Read a project (or an exported room) back into editable state. */
export async function loadProject(fileOrBlob) {
  const zip = await JSZip.loadAsync(fileOrBlob);

  /* Where this zip keeps the room.
   *
   *   a saved project    room.json at the root
   *   a self-host export content/room.json
   *   an Escapp export   assets/<webapp id>/<file id>/content/room.json,
   *                      because Escapp serves the app as an uploaded asset
   *
   * The last one used to be rejected — "Not an ER2 room" — while its own
   * README told teachers to reopen it here. Find the folder instead of
   * assuming it. */
  const roomPath = Object.keys(zip.files)
    .filter((p) => p === 'room.json' || p.endsWith('/content/room.json') || p === 'content/room.json')
    .sort((a, b) => a.length - b.length)[0];
  const prefix = roomPath ? roomPath.slice(0, roomPath.length - 'room.json'.length) : '';

  const readJson = async (p, fallback) => {
    const entry = zip.file(prefix + p);
    if (!entry) return fallback;
    try { return JSON.parse(await entry.async('string')); } catch { return fallback; }
  };

  const manifest = await readJson('room.json', null);
  if (!manifest) throw new Error('Not an ER2 room: room.json is missing.');

  const meta = await readJson(EDITOR_META, {});
  const langs = manifest.languages ?? ['en'];

  const content = {};
  for (const file of files) {
    if (file.path.includes('{lang}')) {
      content[file.id] = {};
      for (const lang of langs) {
        content[file.id][lang] = await readJson(pathFor(file, lang), file.shape === 'tree' ? {} : []);
      }
    } else {
      content[file.id] = await readJson(file.path, isParallel(file) ? [] : {});
    }
  }

  const media = {};
  await Promise.all(
    zip.file(/(^|\/)(content\/)?media\//).map(async (entry) => {
      media[entry.name.replace(/^.*?(content\/)?media\//, '')] = await entry.async('blob');
    })
  );

  // config.json always sits at the zip root — it is deployment config, not content.
  const appRoot = prefix.endsWith('content/') ? prefix.slice(0, -'content/'.length) : prefix;
  const configEntry = zip.file(`${appRoot}config.json`) ?? zip.file('config.json');
  const config = configEntry
    ? JSON.parse(await configEntry.async('string'))
    : zip.file('escape-room.json')
      ? { ...defaultConfig(), platform: 'escapp' }
      : { platform: 'standalone', router: 'history' };

  return withMediaRefs({
    roomType: meta.roomType ?? activeRoomId,
    manifest,
    content,
    media,
    config,
    _meta: { ...meta, schemaMismatch: meta.schemaVersion && meta.schemaVersion !== schema.schemaVersion ? meta.schemaVersion : null },
  });
}

export function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
