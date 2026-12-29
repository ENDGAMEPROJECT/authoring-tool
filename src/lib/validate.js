/**
 * Declarative validation. Rule kinds are interpreted here; which rules apply to
 * which file lives in the schema, so ER2 can add a constraint without touching
 * the editor.
 *
 * The point of this module: a teacher must not be able to export a room that
 * cannot be completed.
 */
import { schema, files, fileById, get, isParallel, visibleFields, isRequired } from './schema.js';
import { mediaKey } from './images.js';
import { escappSolutions, spelledWordsFor } from './escappSolutions.js';

const err = (where, message, severity = 'error') => ({ where, message, severity });
const warn = (where, message) => err(where, message, 'warning');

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

const isEmpty = (v) => v == null || (typeof v === 'string' && v.trim() === '');

function checkNumberValue(f, v, where, out, prefix = '') {
  const name = f.label ?? f.name;
  if (f.type === 'duration') {
    const mins = typeof v === 'number' ? v / 60000 : NaN;
    if (!Number.isFinite(mins) || mins < 1 || !Number.isInteger(mins)) {
      out.push(err(where, `${prefix}"${name}" must be a whole number of minutes (at least 1).`));
    }
    return;
  }
  if (f.type === 'number') {
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      out.push(err(where, `${prefix}"${name}" must be a number.`));
      return;
    }
    if (f.min != null && v < f.min) out.push(err(where, `${prefix}"${name}" is below ${f.min}.`));
    if (f.max != null && v > f.max) out.push(err(where, `${prefix}"${name}" is above ${f.max}.`));
    if (f.name.startsWith('sampling.') && !Number.isInteger(v)) {
      out.push(err(where, `${prefix}"${name}" must be a whole number.`));
    }
  }
}

function checkManifestFields(manifest, langs, out) {
  for (const f of visibleFields(schema.manifest?.fields ?? [], manifest)) {
    const v = get(manifest, f.name);
    const name = f.label ?? f.name;
    const req = isRequired(f, manifest);
    if (f.localized || f.perLanguage) {
      if (!req) continue;
      for (const l of langs) {
        const lv = v && typeof v === 'object' ? v[l] : null;
        if (isEmpty(lv)) {
          out.push(err('Room settings', `"${name}" (${l}) is empty — it needs filling in.`));
        }
      }
      continue;
    }
    const empty = isEmpty(v);
    if (req && empty && f.type !== 'boolean') {
      out.push(err('Room settings', `"${name}" is empty — it needs filling in.`));
    }
    if (!empty) checkNumberValue(f, v, 'Room settings', out);
  }
}

function checkStringList(list, fieldLabel, where, prefix, rightWord, out) {
  if (!Array.isArray(list)) return;
  const seen = new Set();
  const reportedDupe = new Set();
  const rightNorm = typeof rightWord === 'string' ? rightWord.trim().toLowerCase() : '';
  let reportedRight = false;
  for (const raw of list) {
    const trimmed = String(raw ?? '').trim();
    if (!trimmed) continue;
    const norm = trimmed.toLowerCase();
    if (seen.has(norm) && !reportedDupe.has(norm)) {
      reportedDupe.add(norm);
      out.push(err(where, `${prefix}"${fieldLabel}" lists "${trimmed}" more than once.`));
    }
    seen.add(norm);
    if (rightNorm && norm === rightNorm && !reportedRight) {
      reportedRight = true;
      out.push(err(where, `${prefix}"${fieldLabel}" includes "${trimmed}", which is the same as the right word.`));
    }
  }
}

function checkFields(rows, file, where, out) {
  const seen = new Map();
  rows.forEach((row, i) => {
    for (const f of file.fields ?? []) {
      const v = get(row, f.name);
      const empty = isEmpty(v);
      const name = f.label ?? f.name;
      if (f.required && empty && f.type !== 'boolean') out.push(err(`${where} #${i + 1}`, `"${name}" is empty — it needs filling in.`));
      if (f.unique && !empty) {
        const key = `${f.name}:${v}`;
        if (seen.has(key)) out.push(err(`${where} #${i + 1}`, `"${name}" is "${v}", the same as #${seen.get(key) + 1}. Each one needs to be different.`));
        else seen.set(key, i);
      }
      if (!empty) checkNumberValue(f, v, `${where} #${i + 1}`, out);
      if (f.type === 'stringList') {
        checkStringList(v, name, `${where} #${i + 1}`, '', row.correct, out);
      }
      if (f.type === 'list' && Array.isArray(v)) {
        v.forEach((item, j) => {
          const itemPrefix = `"${name}" #${j + 1}: `;
          for (const sub of f.itemFields ?? []) {
            const sv = get(item, sub.name);
            const sEmpty = isEmpty(sv);
            const sName = sub.label ?? sub.name;
            if (sub.required && sEmpty && sub.type !== 'boolean') {
              out.push(err(`${where} #${i + 1}`, `${itemPrefix}"${sName}" is empty — it needs filling in.`));
            }
            if (!sEmpty) checkNumberValue(sub, sv, `${where} #${i + 1}`, out, itemPrefix);
            if (sub.type === 'stringList') {
              checkStringList(sv, sName, `${where} #${i + 1}`, itemPrefix, item?.correct, out);
            }
          }
        });
      }
    }
  });
}

function checkRule(rule, { project, file, lang, rows, manifest }, out) {
  const where = file ? `${file.title}${lang ? ` (${lang})` : ''}` : 'Room settings';
  const msg = rule.message ?? rule.kind;
  // Not every rule describes something broken. A rule that declares a severity
  // gets it; the rest stay errors.
  const sev = rule.severity ?? 'error';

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
        if (!hasMandatory) out.push(err(`${where} #${i + 1}`, msg, sev));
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
    case 'answerKeyInSync': {
      // The answer is stored twice: a language-independent key here, and a
      // per-option boolean in the dictionary. The repo guards this with its own
      // check; so does the editor, because a silent drift means the room grades
      // one answer and shows another.
      const field = (file.fields ?? []).find((f) => f.name === rule.field);
      const src = field?.source;
      if (!src) break;
      rows.forEach((row, i) => {
        const key = get(row, rule.field);
        const path = String(src.path ?? '').replace('{index}', String(i));
        for (const l of manifest.languages ?? []) {
          const list = path.split('.').reduce(
            (o, k) => (o == null ? undefined : o[k]), project.content[src.file]?.[l]);
          if (!Array.isArray(list) || !list.length) continue;
          const marked = list.filter((o) => o?.[src.correctField] === true);
          if (marked.length !== 1) {
            out.push(err(`${where} #${i + 1}`,
              `${l}: ${marked.length} option(s) marked correct in the dictionary, expected exactly 1.`));
            continue;
          }
          const flagged = marked[0]?.[src.valueField];
          if (key && flagged !== key) {
            out.push(err(`${where} #${i + 1}`,
              `${msg} Key says "${key}", ${l} marks "${flagged}".`));
          }
        }
      });
      break;
    }
    case 'sameKeysAcrossLanguages': {
      /*
       * Three different faults hide behind "the languages don't match", and
       * calling them all "untranslated" points at the wrong language: when en
       * holds a string and fi holds an object, it is fi that is broken, not en.
       */
      const langs2 = manifest.languages ?? [];
      const trees = Object.fromEntries(langs2.map((l) => [l, project.content[file.id]?.[l]]));

      // Every leaf path, with the kind of value found at it.
      const leaves = (o, p = '', out = new Map()) => {
        for (const [k, v] of Object.entries(o ?? {})) {
          const key = `${p}${k}`;
          if (v && typeof v === 'object' && !Array.isArray(v)) {
            if (Object.keys(v).length === 0) out.set(key, 'empty');
            else leaves(v, `${key}.`, out);
          } else out.set(key, 'text');
        }
        return out;
      };
      const byLang = Object.fromEntries(langs2.map((l) => [l, leaves(trees[l])]));

      // A spreadsheet formula that reached the locale instead of its result.
      for (const l of langs2) {
        for (const [key, kind] of byLang[l]) {
          if (kind !== 'text') continue;
          const v = key.split('.').reduce((o, k) => (o == null ? undefined : o[k]), trees[l]);
          if (typeof v === 'string' && /__xludf|DUMMYFUNCTION|GOOGLETRANSLATE/.test(v)) {
            out.push(err(`${file.title} (${l})`,
              `"${key.replace(/\.(formula|result)$/, '')}" is a spreadsheet formula, not text — the translation export leaked a cell. It will not render.`));
          }
        }
      }

      // Paths present in some languages and simply absent in others. An empty
      // section is its own finding, so it never counts as a path the other
      // languages are "missing".
      const all = new Set(Object.values(byLang)
        .flatMap((m) => [...m].filter(([, kind]) => kind !== 'empty').map(([k]) => k)));
      for (const l of langs2) {
        const own = [...byLang[l].keys()];
        const missing = [...all].filter((k) => {
          if (byLang[l].has(k)) return false;
          // Present as a shape difference rather than absent: this language
          // holds an ancestor of k as text, or holds k as a nested object.
          // Both are reported on their own below.
          return !own.some((o) => k.startsWith(`${o}.`) || o.startsWith(`${k}.`));
        });
        if (missing.length) {
          out.push(err(`${file.title} (${l})`,
            `${missing.length} key(s) have no ${l} text, e.g. ${missing.slice(0, 3).join(', ')}.`, 'warning'));
        }
        const blank = [...byLang[l]].filter(([, kind]) => kind === 'empty').map(([k]) => k);
        if (blank.length) {
          out.push(err(`${file.title} (${l})`,
            `${blank.length} empty section(s): ${blank.slice(0, 3).join(', ')}.`, 'warning'));
        }
      }

      // The same path holding text in one language and a nested object in
      // another — whichever side is nested is the broken one.
      const textAt = (l, k) => byLang[l].get(k) === 'text';
      for (const k of all) {
        const asText = langs2.filter((l) => textAt(l, k));
        const asTree = langs2.filter((l) => [...byLang[l].keys()].some((own) => own.startsWith(`${k}.`)));
        if (asText.length && asTree.length) {
          out.push(err(file.title,
            `"${k}" is text in ${asText.join(', ')} but a nested object in ${asTree.join(', ')} — ${asTree.join(', ')} will not render it.`));
        }
      }
      break;
    }
    /* A manifest list that must not be empty — a room with no districts at all
       would have nothing between its two tests. */
    case 'minListLengthOn': {
      const list = get(manifest, rule.field) ?? [];
      if (list.length < (rule.min ?? 1)) out.push(err(where, `${msg} (have ${list.length}).`));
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
            out.push(err('Deployment', `"${f.label ?? f.name}" is missing an id for ${missing.join(', ')}.`));
          }
        } else if (v == null || v === '') {
          out.push(err('Deployment', `"${f.label ?? f.name}" is required when platform is "${config.platform}".`));
        }
      }
      break;
    }
    case 'rowPattern': {
      const re = new RegExp(rule.pattern);
      const conds = Object.entries(rule.where ?? {});
      rows.forEach((r, i) => {
        if (!conds.every(([k, want]) => get(r, k) === want)) return;
        const v = get(r, rule.field);
        if (!isEmpty(v) && !re.test(String(v))) {
          out.push(err(`${where} #${i + 1}`, msg, sev));
        }
      });
      break;
    }
    case 'letterInText': {
      const place = treePlace(file, rule.path);
      for (const l of manifest.languages ?? []) {
        const list = get(project.content[file.id]?.[l], rule.path);
        if (!Array.isArray(list)) continue;
        list.forEach((poster, i) => {
          const raw = poster?.[rule.letterField];
          const letter = typeof raw === 'string' ? raw.trim() : '';
          const chars = [...letter];
          const combined = (rule.textFields ?? [])
            .map((tf) => String(poster?.[tf] ?? ''))
            .join(' ')
            .toLowerCase();
          if (chars.length !== 1 || !combined.includes(letter.toLowerCase())) {
            out.push({
              ...err(`${place.label} (${l})`, `Poster #${i + 1}: ${msg}`, sev),
              target: place.target,
            });
          }
        });
      }
      break;
    }
    case 'distinctValues': {
      const paths = rule.paths ?? [];
      if (!paths.length) break;
      const place = treePlace(file, paths[0]);
      for (const l of manifest.languages ?? []) {
        const tree = project.content[file.id]?.[l];
        if (!tree) continue;
        const seen = new Set();
        let dup = false;
        for (const p of paths) {
          const raw = get(tree, p);
          if (typeof raw !== 'string') continue;
          const norm = raw.replace(/\s+/g, '').toLowerCase();
          if (!norm) continue;
          if (seen.has(norm)) { dup = true; break; }
          seen.add(norm);
        }
        if (dup) {
          out.push({
            ...err(`${place.label} (${l})`, msg, sev),
            target: place.target,
          });
        }
      }
      break;
    }
    default:
      break;
  }
}

export function validate(project, original = null) {
  const out = [];
  const manifest = project.manifest ?? {};
  const langs = manifest.languages ?? [];

  /* Text that repeats a setting's value instead of referring to it goes stale
     the moment the setting changes — and a hint that gives the old password
     locks players out of the room it is meant to help them into. */
  for (const field of ['credentials.username', 'credentials.password']) {
    const value = get(manifest, field);
    if (!value || String(value).length < 4) continue;
    const token = `{{${field}}}`;
    // Whole words in the text only. A plain substring search flagged
    // "derecho", "echo-1" and image URLs for the username "echo" — ten
    // warnings on the untouched room, none of which a teacher could act on.
    const word = new RegExp(
      `(?<![\\p{L}\\p{N}_@/.-])${String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_/-]|\\.[\\p{L}\\p{N}])`, 'u');
    // Named by the page a teacher would open: a hit inside the mission brief
    // says "Mission brief", not the whole of the interface text.
    const places = [];
    const add = (name, target) => { if (!places.some((p) => p.name === name)) places.push({ name, target }); };
    for (const file of files) {
      const data = project.content[file.id];
      if (data == null) continue;
      if (file.shape === 'tree') {
        for (const l of langs) {
          for (const path of textPaths(data[l], (s) => word.test(s))) {
            const sub = (schema.navigation ?? []).flatMap((g) => g.items)
              .find((it) => it.file === file.id && it.subtree && (path === it.subtree || path.startsWith(`${it.subtree}.`)));
            if (sub) add(sub.title, { file: file.id, subtree: sub.subtree });
            else add(file.title ?? file.id, { file: file.id });
          }
        }
      } else if (someText(data, (s) => word.test(s))) {
        add(file.title ?? file.id, null);
      }
    }
    if (!places.length) continue;
    const what = field.split('.').pop();
    const names = places.map((p) => p.name);
    out.push({
      ...warn(names[0],
        `The login ${what} "${value}" is written out in ${names.length === 1 ? names[0] : `${names.length} places (${names.join(', ')})`}. `
        + `If you change the ${what} in Room settings, that text will still show the old one. `
        + `Write ${token} there instead and the game fills in the current ${what}.`),
      target: places[0].target,
    });
  }

  if (!langs.length) {
    out.push(err('Room settings', 'No languages configured.'));
    return out;
  }

  checkHardcodedCodes(project, langs, out);

  for (const file of files) {
    if (file.shape === 'tree') {
      for (const rule of file.rules ?? []) checkRule(rule, { project, file, rows: [], manifest }, out);
      if (original) checkEmptyTreeTexts(project, original, file, langs, out);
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
            out.push(err(`${label} #${i + 1}`, `"${f.label ?? f.name}" has no ${missing.join(', ')} translation.`, 'warning'));
          }
        });
      }
    }
  }

  // Manifest fields and manifest-level rules, then deployment config.
  checkManifestFields(manifest, langs, out);
  for (const rule of schemaRules()) checkRule(rule, { project, file: null, rows: [], manifest }, out);
  if (original) checkPlaceholders(project, original, langs, out);

  if (project.config?.platform === 'escapp') {
    for (const s of escappSolutions(project)) {
      if (s.value == null) {
        out.push(err('Deployment', s.warning || `No Escapp answer could be worked out for "${s.title}".`));
      }
    }
  }

  // Bundled media must be present. An absolute URL is inherited from the
  // published original room, which is valid but worth surfacing once.
  const inherited = new Set();
  const checkImage = (v, where) => {
    if (!v) return;
    if (/^https?:\/\//.test(v)) { inherited.add(v); return; }
    if (!project.media?.[mediaKey(v)]) {
      out.push(err(where, `Image "${v}" is referenced but not in the project.`));
    }
  };
  for (const f of (schema.manifest?.fields ?? []).filter((x) => x.type === 'image')) {
    checkImage(get(manifest, f.name), 'Room settings');
  }
  for (const file of files) {
    if (file.shape === 'tree') continue;
    for (const { label, rows } of rowSets(project, file, langs)) {
      rows.forEach((row, i) => {
        for (const f of file.fields ?? []) {
          if (f.type === 'image') checkImage(get(row, f.name), `${label} #${i + 1}`);
          else if (f.type === 'list') {
            const imgFields = (f.itemFields ?? []).filter((x) => x.type === 'image');
            if (!imgFields.length) continue;
            for (const item of get(row, f.name) ?? []) {
              for (const sub of imgFields) checkImage(get(item, sub.name), `${label} #${i + 1}`);
            }
          }
        }
      });
    }
  }
  if (inherited.size) {
    out.push(err('Media', `${inherited.size} image(s) are still the room's original artwork, loaded from the published version rather than bundled in your zip. That is fine — replace one to make it yours.`, 'warning'));
  }

  return out.map((issue) => ({ ...issue, target: issue.target ?? targetOf(issue.where) }));
}

/** Every [dottedPath, stringValue] leaf in a locale tree, including inside arrays. */
function allTextEntries(node, prefix = '', out = []) {
  if (typeof node === 'string') { out.push([prefix.slice(0, -1), node]); return out; }
  if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      allTextEntries(v, `${prefix}${k}.`, out);
    }
  }
  return out;
}

/** Sidebar label and jump target for a path inside a tree file. */
function treePlace(file, path) {
  for (const group of schema.navigation ?? []) {
    for (const it of group.items ?? []) {
      if (it.file === file.id && it.subtree && (path === it.subtree || path.startsWith(`${it.subtree}.`))) {
        const label = it.title === 'Room text' || it.title === 'Hints'
          ? `${group.title} · ${it.title}`
          : it.title;
        return { label, target: { file: file.id, subtree: it.subtree } };
      }
    }
  }
  return { label: file.title ?? file.id, target: { file: file.id } };
}

function checkEmptyTreeTexts(project, original, file, langs, out) {
  const origTrees = original.content?.[file.id] ?? {};
  const fallbackLang = original.manifest?.defaultLanguage ?? Object.keys(origTrees)[0];
  for (const l of langs) {
    const tree = project.content[file.id]?.[l];
    const origTree = origTrees[l] ?? origTrees[fallbackLang];
    if (!tree || !origTree) continue;
    for (const [path, val] of allTextEntries(tree)) {
      if (val.trim() !== '') continue;
      const origVal = get(origTree, path);
      if (typeof origVal === 'string' && origVal.trim() !== '') {
        const place = treePlace(file, path);
        out.push({
          ...warn(`${place.label} (${l})`, `"${path}" is empty (the original room has text here).`),
          target: place.target,
        });
      }
    }
  }
}

const PLACEHOLDER_RE = /\{\{([\p{L}\p{N}_.-]+)\}\}|\{([\p{L}\p{N}_.-]+)(?::[^{}|]*\|[^{}|]*)?\}/gu;

function extractPlaceholders(text) {
  if (typeof text !== 'string' || !text.includes('{')) return [];
  const found = [];
  for (const m of text.matchAll(PLACEHOLDER_RE)) {
    found.push(m[1] ? `{{${m[1]}}}` : `{${m[2]}}`);
  }
  return found;
}

function collectPlaceholders(node, out = new Set()) {
  if (typeof node === 'string') {
    for (const tok of extractPlaceholders(node)) out.add(tok);
  } else if (node && typeof node === 'object') {
    for (const v of Object.values(node)) collectPlaceholders(v, out);
  }
  return out;
}

function checkPlaceholders(project, original, langs, out) {
  const known = collectPlaceholders(original.content);
  collectPlaceholders(original.manifest, known);
  if ((schema.manifest?.fields ?? []).some((f) => f.name === 'credentials.username')) {
    known.add('{{credentials.username}}');
    known.add('{{credentials.password}}');
  }
  if (files.some((f) => f.id === 'codes')) {
    known.add('{door_code}');
    known.add('{ads_code}');
    known.add('{persuasion_code}');
  }

  const checkString = (text, where, label, target) => {
    const unknown = [...new Set(extractPlaceholders(text).filter((tok) => !known.has(tok)))];
    for (const tok of unknown) {
      out.push({
        ...err(where, `${label} uses an unknown placeholder ${tok}.`),
        ...(target ? { target } : {}),
      });
    }
  };

  for (const file of files) {
    if (file.shape === 'tree') {
      for (const l of langs) {
        const tree = project.content[file.id]?.[l];
        if (!tree) continue;
        for (const [path, val] of allTextEntries(tree)) {
          const place = treePlace(file, path);
          checkString(val, `${place.label} (${l})`, `"${path}"`, place.target);
        }
      }
      continue;
    }

    for (const { label, rows } of rowSets(project, file, langs)) {
      rows.forEach((row, i) => {
        const where = `${label} #${i + 1}`;
        for (const f of file.fields ?? []) {
          const v = get(row, f.name);
          const name = f.label ?? f.name;
          if (f.localized && v && typeof v === 'object') {
            for (const l of langs) {
              checkString(v[l], where, `"${name}" (${l})`);
            }
          } else if (f.type === 'list' && Array.isArray(v)) {
            v.forEach((item, j) => {
              for (const sub of f.itemFields ?? []) {
                const sv = get(item, sub.name);
                if (typeof sv === 'string') {
                  checkString(sv, where, `"${name}" #${j + 1} "${sub.label ?? sub.name}"`);
                }
              }
            });
          } else if (typeof v === 'string') {
            checkString(v, where, `"${name}"`);
          }
        }
      });
    }
  }
}

function wholeWordRegex(value) {
  return new RegExp(
    `(?<![\\p{L}\\p{N}_@/.-])${String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_/-]|\\.[\\p{L}\\p{N}])`,
    'u'
  );
}

function checkHardcodedCodes(project, langs, out) {
  const localesFile = fileById('locales');
  const codeRows = project.content?.codes;
  if (!localesFile || !Array.isArray(codeRows)) return;

  const warnInTree = (value, token, langList, what) => {
    if (!value || String(value).length < 3) return;
    const re = wholeWordRegex(value);
    const places = [];
    const add = (label, target) => {
      if (!places.some((p) => p.label === label)) places.push({ label, target });
    };
    for (const l of langList) {
      const tree = project.content[localesFile.id]?.[l];
      if (!tree) continue;
      for (const [path, text] of allTextEntries(tree)) {
        if (re.test(text)) {
          const place = treePlace(localesFile, path);
          add(langList.length === 1 ? `${place.label} (${l})` : place.label, place.target);
        }
      }
    }
    if (!places.length) return;
    const names = places.map((p) => p.label);
    out.push({
      ...warn(names[0],
        `The ${what} "${value}" is written out in ${names.length === 1 ? names[0] : `${names.length} places (${names.join(', ')})`}. `
        + `If you change it, that text will still show the old code. `
        + `Write ${token} there instead and the game fills in the current code.`),
      target: places[0].target,
    });
  };

  const door = codeRows.find((c) => c.id === 'algorithmRoom');
  if (door?.value) warnInTree(String(door.value).trim(), '{door_code}', langs, 'Algorithm Control Room code');

  const tokenFor = (row) => (
    row.id === 'adsCorridor' || row.perLanguage === 'rooms.ads.posters' ? '{ads_code}'
      : row.id === 'persuasion' || row.perLanguage === 'rooms.persuasion.posters' ? '{persuasion_code}'
        : null
  );
  for (const row of codeRows) {
    if (!row.perLanguage) continue;
    const token = tokenFor(row);
    if (!token) continue;
    const words = spelledWordsFor(row.perLanguage, project);
    for (const l of langs) {
      if (words[l]) warnInTree(words[l], token, [l], `${row.label || row.id} code`);
    }
  }
}

/** Dotted paths of the text values in a tree that pass `test`. */
function textPaths(tree, test, prefix = '', out = []) {
  for (const [k, v] of Object.entries(tree ?? {})) {
    if (typeof v === 'string') { if (test(v)) out.push(`${prefix}${k}`); }
    else if (v && typeof v === 'object' && !Array.isArray(v)) textPaths(v, test, `${prefix}${k}.`, out);
  }
  return out;
}

/** True when any text value (not a key) anywhere in `data` passes `test`. */
function someText(data, test) {
  if (typeof data === 'string') return test(data);
  if (Array.isArray(data)) return data.some((v) => someText(v, test));
  if (data && typeof data === 'object') return Object.values(data).some((v) => someText(v, test));
  return false;
}

/**
 * Where an issue lives, as something the editor can open: a settings panel,
 * or a content file with its language, hint group and entry number. Read back
 * from the `where` labels built above ("Accounts (es) #3", "Hints · Challenge
 * 2 #1", "Deployment"), so every rule gets a target without each having to
 * build one. Null when the label names nothing that can be opened.
 */
function targetOf(where) {
  if (!where) return null;
  if (where === 'Room settings') return { panel: 'manifest' };
  if (where === 'Deployment') return { panel: 'config' };
  const m = /^(.*?)(?: #(\d+))?$/.exec(where);
  const row = m[2] ? Number(m[2]) - 1 : null;
  let label = m[1];
  let lang = null;
  const l = / \(([a-z]{2,3}(?:-[A-Za-z]+)?)\)$/.exec(label);
  if (l) { lang = l[1]; label = label.slice(0, l.index); }
  for (const file of files) {
    const title = file.title ?? file.id;
    if (label === title) return { file: file.id, lang, row };
    if (file.shape === 'groupedArray' && label.startsWith(`${title} · `)) {
      const groupLabel = label.slice(title.length + 3);
      const group = (file.groups ?? []).find((g) => (file.groupLabels?.[g] ?? String(g)) === groupLabel);
      if (group != null) return { file: file.id, group, row };
    }
  }
  return null;
}

function schemaRules() {
  return [...(schema.manifest.rules ?? []), ...(schema.deploymentConfig.rules ?? [])];
}
