/**
 * The selected room's default content.
 *
 * Built by `npm run build-template -- --room <id>` from that room's repository
 * and vendored as JSON, so a new project starts as a fork of the real escape
 * room rather than as an empty shell. Loaded lazily — it is a few hundred KB.
 */
import { schema, files, get, isParallel, pathFor, activeRoomId } from './schema.js';
import { loadTemplateFile, hasTemplateFor } from './rooms.js';
import { defaultConfig } from './project.js';

export const hasTemplate = (roomId = activeRoomId) => hasTemplateFor(roomId);

const load = (rel, fallback) => loadTemplateFile(activeRoomId, rel, fallback);

export async function loadTemplate() {
  const manifest = await load('room.json', null);
  if (!manifest) {
    throw new Error(`No template vendored for "${activeRoomId}". Run \`npm run build-template -- --room ${activeRoomId}\`.`);
  }

  const langs = manifest.languages ?? ['en'];
  const content = {};

  for (const file of files) {
    if (file.path.includes('{lang}')) {
      content[file.id] = {};
      for (const lang of langs) {
        content[file.id][lang] = await load(pathFor(file, lang), file.shape === 'tree' ? {} : []);
      }
    } else {
      content[file.id] = await load(file.path, defaultFor(file));
    }
  }

  return {
    roomType: activeRoomId,
    manifest: structuredClone(manifest),
    content,
    media: {},
    config: defaultConfig(),
    _meta: { from: 'template', schemaVersion: schema.schemaVersion },
  };
}

/**
 * Interface text for a blank room.
 *
 * A teacher cannot invent keys like `desktop.apps.messages` — the engine needs
 * every one of them or the UI renders blank. So even an empty room starts with
 * the full string scaffold: the real translation for any language the original
 * has, and the default-language strings as a starting point for any other,
 * which then read as obviously-untranslated rather than missing.
 */
export async function loadLocaleScaffold(languages) {
  const manifest = await load('room.json', null);
  if (!manifest) return Object.fromEntries(languages.map((l) => [l, {}]));

  const available = manifest.languages ?? [];
  const fallbackLang = manifest.defaultLanguage ?? available[0];
  const fallback = await load(`locales/${fallbackLang}.json`, {});

  const out = {};
  for (const lang of languages) {
    out[lang] = available.includes(lang)
      ? await load(`locales/${lang}.json`, structuredClone(fallback))
      : structuredClone(fallback);
  }
  return out;
}

/**
 * Rows the game needs and the editor cannot add: Last Chance's door codes, and
 * the answer key of its test questions. The texts that go with them come with
 * the scaffold above, so a blank room starts with these rows too. Also repairs
 * a blank room saved before this, which has none.
 */
const FIXED_ROWS = ['codes', 'testItems'];

export async function withFixedRows(project) {
  if (!hasTemplate()) return project;
  for (const file of files) {
    if (!FIXED_ROWS.includes(file.id) || project.content[file.id]?.length) continue;
    let rows = await load(file.path, []);
    // Never more answers than there are questions left in the game text.
    for (const { source } of file.fields ?? []) {
      if (!source?.path?.includes('.{index}')) continue;
      const list = get(project.content[source.file]?.[project.manifest.defaultLanguage], source.path.split('.{index}')[0]);
      rows = rows.slice(0, list?.length ?? 0);
    }
    project.content[file.id] = structuredClone(rows);
  }
  return project;
}

const defaultFor = (file) =>
  file.shape === 'groupedArray'
    ? Object.fromEntries((file.groups ?? []).map((g) => [g, []]))
    : file.shape === 'tree' ? {} : isParallel(file) ? [] : {};
