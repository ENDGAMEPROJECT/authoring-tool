/**
 * Adding a language should be a translation job, not a creation job.
 *
 * A new language starts empty, which for ECHO means no accounts, no posts, no
 * cases and no interface text — nothing to translate and nothing that runs. So
 * a newly added language is seeded from the default one: the same entries, the
 * same strings, ready to be translated in place.
 *
 * Removing a language only takes it out of `languages`; its content stays in
 * the project, so re-adding it restores everything. Export and validation walk
 * `languages`, so a removed language is genuinely absent from the room.
 */
import { files, isParallel } from './schema.js';

/** Languages in `next` that hold no content yet. */
export function languagesNeedingSeed(content, next, previous) {
  const added = next.filter((l) => !previous.includes(l));
  return added.filter((lang) => !files.some((file) => hasContent(content, file, lang)));
}

function hasContent(content, file, lang) {
  const data = content[file.id];
  if (data == null) return false;
  if (file.path.includes('{lang}')) {
    const v = data[lang];
    return Array.isArray(v) ? v.length > 0 : v && Object.keys(v).length > 0;
  }
  return false; // parallel files carry every language inside each row
}

/**
 * Copy `from`'s content into each of `langs`. Per-language files are duplicated
 * wholesale; localized fields inside shared files get the source language's
 * value under the new key.
 */
export function seedLanguages(content, langs, from) {
  const next = structuredClone(content);

  for (const file of files) {
    const data = next[file.id];
    if (data == null) continue;

    if (file.path.includes('{lang}')) {
      // accounts, posts, challenge2/3, locales — one file per language.
      for (const lang of langs) {
        const existing = data[lang];
        const empty = Array.isArray(existing) ? existing.length === 0
          : !existing || Object.keys(existing).length === 0;
        if (empty) data[lang] = structuredClone(data[from] ?? (file.shape === 'tree' ? {} : []));
      }
      continue;
    }

    // feed, final statements, ECHO posts, hints — shared rows with localized
    // fields inside them.
    const rows = file.shape === 'groupedArray'
      ? Object.values(data).flat()
      : Array.isArray(data) ? data : [];
    for (const row of rows) copyLocalized(row, file.fields ?? [], langs, from);
  }

  return next;
}

function copyLocalized(row, fields, langs, from) {
  for (const f of fields) {
    if (!f.localized) continue;
    const v = dig(row, f.name);
    if (!v || typeof v !== 'object' || v[from] == null) continue;
    for (const lang of langs) if (v[lang] == null) v[lang] = v[from];
  }
}

const dig = (obj, dotted) =>
  dotted.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
