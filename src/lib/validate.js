/**
 * Declarative validation. Rule kinds are interpreted here; which rules apply to
 * which file lives in the schema, so ER2 can add a constraint without touching
 * the editor.
 *
 * The point of this module: a teacher must not be able to export a room that
 * cannot be completed.
 */
import { schema, files, fileById, get, isParallel, visibleFields, isRequired } from './schema.js';

const err = (where, message, severity = 'error') => ({ where, message, severity });

const resolveMin = (min, manifest) =>
  typeof min === 'string' && min.startsWith('manifest:')
    ? get(manifest, min.slice('manifest:'.length))
    : min;

const rowsOf = (project, file, lang) =>
  isParallel(file) ? project.content[file.id] ?? [] : project.content[file.id]?.[lang] ?? [];

/**
 * Every (label, rows) pair in a file, whichever shape it has: parallel files
 * have one set, per-language files one per language, grouped files one per
 * group (the hints, grouped by challenge).
 */
function rowSets(project, file, langs) {
  if (file.shape === 'groupedArray') {
    return (file.groups ?? []).map((g) => ({
      label: `${file.title} · ${file.groupLabels?.[g] ?? g}`,
      rows: project.content[file.id]?.[g] ?? [],
      lang: null,
    }));
  }
  if (isParallel(file)) return [{ label: file.title, rows: project.content[file.id] ?? [], lang: null }];
  return langs.map((l) => ({ label: `${file.title} (${l})`, rows: rowsOf(project, file, l), lang: l }));
}

function checkFields(rows, file, where, out) {
  const seen = new Map();
  rows.forEach((row, i) => {
    for (const f of file.fields ?? []) {
      const v = get(row, f.name);
      const empty = v == null || v === '';
      if (f.required && empty) out.push(err(`${where} #${i + 1}`, `Missing required field "${f.name}".`));
      if (f.unique && !empty) {
        const key = `${f.name}:${v}`;
        if (seen.has(key)) out.push(err(`${where} #${i + 1}`, `Duplicate ${f.name} "${v}" (also row #${seen.get(key) + 1}).`));
        else seen.set(key, i);
      }
      if (f.type === 'number' && !empty) {
        if (f.min != null && v < f.min) out.push(err(`${where} #${i + 1}`, `"${f.name}" is below ${f.min}.`));
        if (f.max != null && v > f.max) out.push(err(`${where} #${i + 1}`, `"${f.name}" is above ${f.max}.`));
      }
    }
  });
}

function checkRule(rule, { project, file, lang, rows, manifest }, out) {
  const where = file ? `${file.title}${lang ? ` (${lang})` : ''}` : 'Room settings';
  const msg = rule.message ?? rule.kind;

  switch (rule.kind) {
    case 'minCountWhere': {
      const [[field, want]] = Object.entries(rule.where);
      const n = rows.filter((r) => get(r, field) === want).length;
      const min = resolveMin(rule.min, manifest);
      if (min != null && n < min) out.push(err(where, `${msg} (have ${n}, need ${min}).`));
      break;
    }
    case 'minCount': {
      const min = resolveMin(rule.min, manifest);
      if (min != null && rows.length < min) out.push(err(where, `${msg} (have ${rows.length}, need ${min}).`));
      break;
    }
    case 'atLeastOneMandatoryIndicator': {
      const [[field, want]] = Object.entries(rule.where);
      rows.forEach((r, i) => {
        if (get(r, field) !== want) return;
        const indicators = (file.fields ?? []).filter((f) => f.type === 'indicator');
        const hasMandatory = indicators.some((f) => get(r, f.name)?.mandatory === true);
        if (!hasMandatory) out.push(err(`${where} #${i + 1}`, msg));
      });
      break;
    }
    case 'refExists': {
      const target = fileById(rule.refFile ?? (file.fields.find((f) => f.name === rule.field)?.refFile));
      if (!target) break;
      const idField = target.idField;
      const valid = new Set(rowsOf(project, target, lang).map((r) => get(r, idField)));
      rows.forEach((r, i) => {
        const v = get(r, rule.field);
        if (v && !valid.has(v)) out.push(err(`${where} #${i + 1}`, `${msg} ("${v}").`));
      });
      break;
    }
    case 'exactlyOneWhere': {
      rows.forEach((r, i) => {
        const list = get(r, rule.field) ?? [];
        const n = list.filter((it) => get(it, rule.itemField) === rule.equals).length;
        if (n !== 1) out.push(err(`${where} #${i + 1}`, `${msg} (found ${n}).`));
      });
      break;
    }
    case 'minListLength': {
      rows.forEach((r, i) => {
        const list = get(r, rule.field) ?? [];
        if (list.length < rule.min) out.push(err(`${where} #${i + 1}`, `${msg} (have ${list.length}).`));
      });
      break;
    }
    case 'everyItemMinListLength': {
      rows.forEach((r, i) => {
        (get(r, rule.field) ?? []).forEach((item, j) => {
          const list = get(item, rule.itemField) ?? [];
          if (list.length < rule.min) out.push(err(`${where} #${i + 1}`, `${msg} (item ${j + 1} has ${list.length}).`));
        });
      });
      break;
    }
    case 'coversEnum': {
      const field = file.fields.find((f) => f.name === rule.field);
      const present = new Set(rows.map((r) => get(r, rule.field)));
      for (const opt of field?.options ?? []) {
        if (!present.has(opt)) out.push(err(where, `${msg} (nothing unlocks "${opt}").`));
      }
      break;
    }
    case 'sameKeysAcrossLanguages': {
      // Tree-shaped files (locales): report keys missing in any language.
      const langs = manifest.languages ?? [];
      const keysOf = (o, p = '') =>
        Object.entries(o ?? {}).flatMap(([k, v]) =>
          v && typeof v === 'object' && !Array.isArray(v) ? keysOf(v, `${p}${k}.`) : [`${p}${k}`]);
      const byLang = Object.fromEntries(langs.map((l) => [l, new Set(keysOf(project.content[file.id]?.[l]))]));
      const all = new Set(Object.values(byLang).flatMap((s) => [...s]));
      for (const l of langs) {
        const missing = [...all].filter((k) => !byLang[l].has(k));
        if (missing.length) {
          out.push(err(`${file.title} (${l})`, `${missing.length} untranslated key(s), e.g. ${missing.slice(0, 3).join(', ')}.`, 'warning'));
        }
      }
      break;
    }
    case 'sublistOf': {
      const v = get(manifest, rule.field);
      const of = get(manifest, rule.of) ?? [];
      if (v && !of.includes(v)) out.push(err(where, msg));
      break;
    }
    case 'allOrNothing': {
      // Only meaningful while the fields apply to the chosen platform.
      const config = project.config ?? {};
      const applicable = visibleFields(
        schema.deploymentConfig.fields.filter((f) => rule.fields.includes(f.name)), config);
      if (applicable.length !== rule.fields.length) break;
      const vals = rule.fields.map((f) => get(config, f));
      const some = vals.some((v) => v != null && v !== '');
      if (some && !vals.every((v) => v != null && v !== '')) out.push(err('Deployment', msg));
      break;
    }
    case 'requiredIf': {
      const config = project.config ?? {};
      for (const f of visibleFields(schema.deploymentConfig.fields, config)) {
        if (!isRequired(f, config)) continue;
        const v = get(config, f.name);
        if (f.type === 'keyMap') {
          const missing = (f.keys ?? []).filter((k) => !v?.[k]);
          if (missing.length) {
            out.push(err('Deployment', `"${f.name}" is missing an id for ${missing.join(', ')}.`));
          }
        } else if (v == null || v === '') {
          out.push(err('Deployment', `"${f.name}" is required when platform is "${config.platform}".`));
        }
      }
      break;
    }
    default:
      break;
  }
}

export function validate(project) {
  const out = [];
  const manifest = project.manifest ?? {};
  const langs = manifest.languages ?? [];

  if (!langs.length) {
    out.push(err('Room settings', 'No languages configured.'));
    return out;
  }

  for (const file of files) {
    if (file.shape === 'tree') {
      for (const rule of file.rules ?? []) checkRule(rule, { project, file, rows: [], manifest }, out);
      continue;
    }

    for (const { label, rows, lang } of rowSets(project, file, langs)) {
      if (!rows.length && lang) {
        out.push(err(label, 'No entries for this language.'));
        continue;
      }
      checkFields(rows, file, label, out);
      for (const rule of file.rules ?? []) checkRule(rule, { project, file, lang, rows, manifest }, out);

      // Localized fields must be filled in every language.
      for (const f of (file.fields ?? []).filter((x) => x.localized && x.required)) {
        rows.forEach((row, i) => {
          const v = get(row, f.name);
          const missing = langs.filter((l) => !v || typeof v !== 'object' || !v[l]);
          if (missing.length) {
            out.push(err(`${label} #${i + 1}`, `"${f.name}" has no ${missing.join(', ')} translation.`, 'warning'));
          }
        });
      }
    }
  }

  // Manifest-level rules, then deployment config.
  for (const rule of schemaRules()) checkRule(rule, { project, file: null, rows: [], manifest }, out);

  // Bundled media must be present. An absolute URL is inherited from the
  // published original room, which is valid but worth surfacing once.
  let inherited = 0;
  for (const file of files) {
    if (file.shape === 'tree') continue;
    for (const f of (file.fields ?? []).filter((x) => x.type === 'image')) {
      for (const { label, rows } of rowSets(project, file, langs)) {
        rows.forEach((row, i) => {
          const v = get(row, f.name);
          if (!v) return;
          if (/^https?:\/\//.test(v)) { inherited += 1; return; }
          if (!project.media?.[v]) {
            out.push(err(`${label} #${i + 1}`, `Image "${v}" is referenced but not in the project.`));
          }
        });
      }
    }
  }
  if (inherited) {
    out.push(err('Media', `${inherited} image(s) are still the original ECHO artwork, loaded from the published room. Replace one to bundle it with your zip.`, 'warning'));
  }

  return out;
}

function schemaRules() {
  return [...(schema.manifest.rules ?? []), ...(schema.deploymentConfig.rules ?? [])];
}
