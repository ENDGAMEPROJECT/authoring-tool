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
 * Upgrade projects saved before uploaded images carried the `media/` prefix:
 * any image field whose plain filename exists in `project.media` gets `media/`
 * prepended so the game can load it.
 */
export function withMediaPaths(project) {
  const media = project?.media;
  if (!media || !Object.keys(media).length) return project;

  const fix = (obj, fields) => {
    if (!obj || !fields) return;
    for (const f of fields) {
      if (f.type === 'image' || f.type === 'imageRef') {
        const v = get(obj, f.name);
        if (typeof v === 'string' && v && !v.startsWith('media/') && !/^https?:\/\//.test(v)
          && Object.hasOwn(media, v)) {
          set(obj, f.name, `media/${v}`);
        }
      } else if (f.type === 'list') {
        const items = get(obj, f.name);
        if (Array.isArray(items)) {
          for (const item of items) fix(item, f.itemFields);
        }
      }
    }
  };

  fix(project.manifest, schema.manifest?.fields);
  for (const file of files) {
    if (file.shape === 'tree') continue;
    const data = project.content?.[file.id];
    if (!data) continue;
    if (file.shape === 'groupedArray' || !isParallel(file)) {
      for (const rows of Object.values(data)) {
        if (Array.isArray(rows)) for (const row of rows) fix(row, file.fields);
      }
    } else if (Array.isArray(data)) {
      for (const row of data) fix(row, file.fields);
    }
  }
  return project;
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

  // Saved projects put room.json at the root; self-hosted exports put it under
  // content/; Escapp exports put it under assets/1/<id>/content/.
  const contentRoom = Object.keys(zip.files).find(
    (p) => !zip.files[p].dir && (p === 'content/room.json' || p.endsWith('/content/room.json'))
  );
  const prefix = contentRoom ? contentRoom.slice(0, -'room.json'.length) : '';
  const appPrefix = contentRoom ? contentRoom.slice(0, -'content/room.json'.length) : '';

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
  const mediaPrefix = `${prefix}media/`;
  await Promise.all(
    Object.values(zip.files)
      .filter((entry) => !entry.dir && entry.name.startsWith(mediaPrefix) && entry.name.length > mediaPrefix.length)
      .map(async (entry) => {
        media[entry.name.slice(mediaPrefix.length)] = await entry.async('blob');
      })
  );

  // config.json sits in the app folder (zip root for self-hosted exports).
  const configEntry = zip.file(`${appPrefix}config.json`);
  const config = configEntry
    ? JSON.parse(await configEntry.async('string'))
    : zip.file('escape-room.json')
      ? { ...defaultConfig(), platform: 'escapp' }
      : { platform: 'standalone', router: 'history' };

  return withMediaPaths({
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
