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

/** Nothing there for a player to read: missing, or only spaces. */
const isEmpty = (v) => v == null || (typeof v === 'string' && v.trim() === '');

/** A wrong option that is the same as the right word marks a correct player wrong. */
function checkRightWord(f, row, where, out) {
  const list = get(row, f.name);
  const norm = (x) => String(x ?? '').trim().toLowerCase();
  const right = typeof row?.correct === 'string' ? norm(row.correct) : '';
  if (f.type !== 'stringList' || !right || !Array.isArray(list)) return;
  if (list.some((x) => norm(x) === right)) {
    out.push(err(where, `"${f.label ?? f.name}" includes "${row.correct}", which is the same as the right word.`));
  }
}

/**
 * A shape the room needs, declared by the schema: a username that has to
 * survive being part of a web address, a video the room can play.
 *
 * Checked per language where the field holds one value per language — a video
 * link is written once per language, and the wrong one can be any of them.
 * Shared by the row fields and the room's own settings, which is the bug this
 * was: the rule lived in one walk and the video fields are in the other.
 */
function checkPattern(f, v, where, out) {
  if (!f.pattern) return;
  const re = new RegExp(f.pattern);
  const name = f.label ?? f.name;
  const entries = v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v) : [[null, v]];
  for (const [lang, value] of entries) {
    if (value == null || value === '' || re.test(String(value))) continue;
    const which = lang ? `"${name}" (${lang})` : `"${name}"`;
    /* Not every shape a field dislikes is broken. A pattern that declares
       `patternSeverity: "warning"` describes a choice that will work but has a
       catch worth knowing about -- a hosted video the room cannot carry
       offline, say -- so it is reported without blocking the export. */
    out.push(err(where, f.patternMessage
      ? `${which} is "${value}". ${f.patternMessage}`
      : `${which} is "${value}", which is not the shape this field needs.`,
      f.patternSeverity ?? 'error'));
  }
}

/**
 * One field of one row. Split out of checkFields because the same rules have
 * to reach inside a list: the words of a phrase to reconstruct are fields in
 * their own right, and an empty one is as broken as an empty row.
 */
function checkField(f, v, where, out, seen = null, rowIndex = 0) {
  /* A box nobody ticked is "no", not "unanswered": `undefined` and `false`
     mean the same thing to the game. Treating it as empty asked teachers to
     tick and untick a box to get past Validate. */
  const empty = f.type === 'boolean' ? false : isEmpty(v);
  const name = f.label ?? f.name;

  if (f.required && empty) {
    out.push(err(where, `"${name}" is empty — it needs filling in.`));
    return;
  }
  if (empty) return;

  if (f.unique && seen) {
    const key = `${f.name}:${v}`;
    if (seen.has(key)) out.push(err(where, `"${name}" is "${v}", the same as #${seen.get(key) + 1}. Each one needs to be different.`));
    else seen.set(key, rowIndex);
  }
  checkPattern(f, v, where, out);

  if (f.type === 'number' && Number.isFinite(Number(v))) {
    /* Only the range, and only when the value is a number at all: rooms write
       "3k" into a like count on purpose, and that is display text, not a
       count this editor should argue with. */
    const n = Number(v);
    if (f.min != null && n < f.min) out.push(err(where, `"${name}" is ${v}, below ${f.min}.`));
    else if (f.max != null && n > f.max) out.push(err(where, `"${name}" is ${v}, above ${f.max}.`));
  }

  /* A list of plain strings — the wrong options a player chooses between.
     Two identical ones are one choice wearing two hats, and a blank one is an
     option the player cannot tell from the others. */
  if (f.type === 'stringList' && Array.isArray(v)) {
    const blanks = v.filter((x) => x == null || String(x).trim() === '').length;
    if (blanks) out.push(err(where, `"${name}" has ${blanks} blank ${blanks === 1 ? 'entry' : 'entries'}.`));
    const lower = v.filter((x) => x != null).map((x) => String(x).trim().toLowerCase()).filter(Boolean);
    const twice = lower.filter((x, i) => lower.indexOf(x) !== i);
    if (twice.length) {
      out.push(err(where, `"${name}" lists "${twice[0]}" more than once. Players would see the same option twice.`));
    }
  }

  /* A list of objects — comments on a post, words in a phrase, options in a
     question. Each item gets the same treatment its row did. */
  if (Array.isArray(f.itemFields) && Array.isArray(v)) {
    const itemSeen = new Map();
    v.forEach((item, j) => {
      for (const sub of f.itemFields) {
        const at = `${where} · ${f.label ?? f.name} ${j + 1}`;
        checkField(sub, get(item, sub.name), at, out, itemSeen, j);
        checkRightWord(sub, item, at, out);
      }
    });
  }
}

function checkFields(rows, file, where, out) {
  const seen = new Map();
  rows.forEach((row, i) => {
    for (const f of file.fields ?? []) {
      checkField(f, get(row, f.name), `${where} #${i + 1}`, out, seen, i);
    }
  });
}

/**
 * Room settings. Same rules the per-row fields get, applied to the manifest:
 * required means filled, localized means filled in every language, and a
 * number means a number the game can use — a count of nothing, half an
 * account or a negative clock are all things players would meet, not notice.
 */
function checkManifest(manifest, langs, out) {
  const where = 'Room settings';
  for (const f of visibleFields(schema.manifest.fields ?? [], manifest)) {
    const v = get(manifest, f.name);
    const name = f.label ?? f.name;
    const required = isRequired(f, manifest);
    /* An absent tick list is the room as published — every puzzle in it. Only
       an empty list is a teacher saying "none", which no room can be. */
    const blank = f.type === 'checkboxes'
      ? Array.isArray(v) && !v.length
      : isEmpty(v) || (Array.isArray(v) && !v.length);

    if (required && blank) {
      out.push(err(where, `"${name}" is empty — it needs filling in.`));
      continue;
    }
    if (blank) continue;

    checkPattern(f, v, where, out);

    if (f.localized && typeof v === 'object' && !Array.isArray(v)) {
      const missing = langs.filter((l) => !v[l] || !String(v[l]).trim());
      /* Only where the game needs the words. An optional description with no
         Finnish is a choice, and a warning on an untouched room is noise that
         teaches teachers to ignore the panel. */
      if (missing.length && required) {
        out.push(err(where, `"${name}" has no ${missing.join(', ')} text. `
          + `Players who pick ${missing.length === 1 ? 'that language' : 'those languages'} would see nothing there.`));
      }
    }

    if (f.type === 'number' || f.type === 'duration') {
      const n = f.type === 'duration' ? Number(v) : Number(v);
      if (!Number.isFinite(n)) { out.push(err(where, `"${name}" is not a number.`)); continue; }
      /* Durations are stored in milliseconds; a room that starts at or below
         zero ends before anybody reads the first screen. */
      const floor = f.type === 'duration' ? 60000 : f.min ?? 1;
      if (n < floor) {
        out.push(err(where, f.type === 'duration'
          ? `"${name}" is ${Math.round(n / 60000)} minutes. The room needs at least one minute on the clock.`
          : `"${name}" is ${n}, below the minimum of ${floor}.`));
      } else if (f.max != null && n > f.max) {
        out.push(err(where, `"${name}" is ${n}, above the maximum of ${f.max}.`));
      } else if (f.type === 'number' && !Number.isInteger(n)) {
        out.push(err(where, `"${name}" is ${n}. It counts things, so it has to be a whole number.`));
      }
    }
  }
}

function checkRule(rule, { project, original, file, lang, rows, manifest }, out) {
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

      /* The questions live in the dictionary and the answers live here, so
         the two lists have to be the same length. Deleting an answer used to
         leave its question in the room: players were still asked, nothing
         could be marked right, and Validate said the room was ready. */
      const branch = String(src.path ?? '').split('.{index}')[0];
      for (const l of manifest.languages ?? []) {
        const asked = branch.split('.').reduce(
          (o, k) => (o == null ? undefined : o[k]), project.content[src.file]?.[l]);
        if (!Array.isArray(asked) || asked.length === rows.length) continue;
        const gap = Math.abs(asked.length - rows.length);
        const q = (n) => `${n} question${n === 1 ? '' : 's'}`;
        out.push(err(where, asked.length > rows.length
          ? `${l}: the room asks ${q(asked.length)} but only ${rows.length} ${rows.length === 1 ? 'has' : 'have'} an answer here. `
            + `Players would be asked ${q(gap)} that nothing can mark.`
          : `${l}: ${rows.length} answer${rows.length === 1 ? '' : 's'} here, but the room only asks ${q(asked.length)}. `
            + `The last ${gap} would never be used.`));
      }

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
    case 'spelledByLetters': {
      /* Some codes are not typed, they are spelled: each poster hides one
         letter, and the wall reads left to right. The game joins those
         letters, so the value here is a copy — a teacher who edits it changes
         nothing, and the room still wants what the posters spell.

         Compared as a set of letters rather than in order: the reading order
         lives in the room's own component, not in the dictionary, so order is
         not knowable here. Different letters is the case that locks a room. */
      const sorted = (word) => [...String(word ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')].sort().join('');
      rows.forEach((row, i) => {
        const path = get(row, rule.pathField ?? 'perLanguage');
        if (!path) return;
        const value = get(row, rule.field ?? 'value');
        if (!value) return;
        for (const l of manifest.languages ?? []) {
          const posters = String(path).split('.').reduce(
            (o, k) => (o == null ? undefined : o[k]), project.content[rule.file ?? 'locales']?.[l]);
          if (!Array.isArray(posters) || !posters.length) continue;
          const letters = posters.map((poster) => poster?.letter ?? '').join('');
          if (!letters) continue;
          /* Only the default language can be compared with this single value;
             the others each spell their own word, which is the point. */
          if (l !== (manifest.defaultLanguage ?? (manifest.languages ?? [])[0])) continue;
          if (sorted(letters) !== sorted(value)) {
            out.push(err(`${where} #${i + 1}`,
              `"${value}" is not what the posters spell. The game reads the letter hidden in each poster `
              + `(${l}: ${[...letters].join(', ')}), so this row follows the posters — change their letters `
              + `under the room's text, not this value.`));
          }
        }
      });
      break;
    }
    case 'knownPlaceholders': {
      /* {friend} and {minutes} are filled in by the room; most other
         placeholders are filled in by the screen that shows the line, and
         only that screen knows them. So the test is not a list of names: it
         is whether a placeholder was in this line before the teacher edited
         it. A new one nobody fills in reaches the player as {brackets}. */
      const globals = new Set(rule.supplied ?? []);
      for (const id of (project.content.codes ?? []).map((c) => c?.id).filter(Boolean)) globals.add(`code_${id}`);
      const forms = new Set();
      for (const l of manifest.languages ?? []) {
        const names = project.content[rule.file ?? 'locales']?.[l]?.names ?? {};
        for (const character of Object.values(names)) {
          if (character && typeof character === 'object') for (const form of Object.keys(character)) forms.add(form);
        }
      }
      for (const form of forms) { globals.add(`friend_${form}`); globals.add(`player_${form}`); }

      const names = (text) => [...String(text).matchAll(/\{([a-zA-Z_][\w]*)\}/g)].map((m) => m[1]);
      for (const l of manifest.languages ?? []) {
        const mine = project.content[rule.file ?? 'locales']?.[l];
        const was = original?.content?.[rule.file ?? 'locales']?.[l];
        if (!mine) continue;
        walkStrings(mine, (text, path) => {
          const before = new Set(names(pathValue(was, path) ?? ''));
          for (const name of names(text)) {
            if (globals.has(name) || before.has(name)) continue;
            out.push(err(`${rule.title ?? where} (${l})`,
              `"{${name}}" in ${path} is not something the room fills in, so players would see it as it is written. `
              + `Did you mean one of ${[...globals].slice(0, 4).join(', ')}…?`));
          }
        });
      }
      break;
    }
    case 'printedInArtwork': {
      /* Some words are part of a picture, not of the text: a discount code
         printed on the photograph it belongs to. Renaming it in the caption
         leaves the two disagreeing in front of the class, and no editor can
         repaint the photograph. */
      for (const l of manifest.languages ?? []) {
        const tree = project.content[rule.file ?? 'locales']?.[l];
        const where2 = `${rule.title ?? where} (${l})`;
        for (const word of rule.words ?? []) {
          const found = someText(String(rule.path).split('.').reduce(
            (o, k) => (o == null ? undefined : o[k]), tree), (text) => text.includes(word));
          if (!found) {
            out.push(warn(where2,
              `${msg} "${word}" is printed on the picture, and no text here says it any more — `
              + `players would read one thing and see another.`));
          }
        }
      }
      break;
    }
    case 'distinctValues': {
      /* Words players tell apart by reading them. Two notes both saying
         COLLAB are one word on two stickers, and the room still expects each
         on its own post — so the pair can only be swapped by guessing. */
      for (const l of manifest.languages ?? []) {
        const group = String(rule.path).split('.').reduce(
          (o, k) => (o == null ? undefined : o[k]), project.content[rule.file ?? 'locales']?.[l]);
        if (!group || typeof group !== 'object') continue;
        const seenWord = new Map();
        for (const [key, value] of Object.entries(group)) {
          const word = String(value ?? '').trim().toLowerCase();
          if (!word) continue;
          if (seenWord.has(word)) {
            out.push(err(`${rule.title ?? where} (${l})`,
              `${msg} "${value}" is used for both ${seenWord.get(word)} and ${key}.`));
          } else {
            seenWord.set(word, key);
          }
        }
      }
      break;
    }
    case 'letterAppearsIn': {
      /* Each poster hides one letter inside its own copy, and the room
         highlights the first occurrence. A letter that is not in the text
         lights nothing up — yet the door still wants it, so the wall spells a
         word players cannot read. */
      for (const l of manifest.languages ?? []) {
        const posters = String(rule.path).split('.').reduce(
          (o, k) => (o == null ? undefined : o[k]), project.content[rule.file ?? 'locales']?.[l]);
        if (!Array.isArray(posters)) continue;
        posters.forEach((poster, i) => {
          const letter = String(get(poster, rule.letterField ?? 'letter') ?? '').trim();
          if ([...letter].length !== 1) {
            out.push(err(`${rule.title ?? where} (${l}) #${i + 1}`,
              letter ? `The code letter must be one letter, and it is "${letter}".` : 'The code letter is empty — it needs one letter.'));
            return;
          }
          const texts = (rule.textFields ?? []).map((f) => String(get(poster, f) ?? ''));
          if (!texts.some((t) => t.toLowerCase().includes(letter.toLowerCase()))) {
            out.push(err(`${rule.title ?? where} (${l}) #${i + 1}`,
              `${msg} The letter is "${letter}", and it is not in this poster's ${(rule.textFields ?? []).join(' or ')}. `
              + 'Nothing would be marked for players to read.'));
          }
        });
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
    case 'readOffArtwork': {
      /* Some answers are printed on a picture the editor cannot redraw. The
         keypad takes whatever is typed here, so a different value locks the
         room: the door wants one thing and the artwork shows another. */
      const row = rows.find((r) => get(r, rule.idField ?? 'id') === rule.id);
      if (!row) break;
      const value = get(row, rule.field);
      if (value == null || value === '' || String(value) === String(rule.expected)) break;
      out.push(err(where,
        `${msg} It is "${value}" here, and the picture shows "${rule.expected}".`, sev));
      break;
    }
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
      for (const rule of file.rules ?? []) checkRule(rule, { project, original, file, rows: [], manifest }, out);
      if (original) checkEmptyTreeTexts(project, original, file, langs, out);
      continue;
    }

    for (const { label, rows, lang } of rowSets(project, file, langs)) {
      if (!rows.length && lang) {
        out.push(err(label, 'No entries for this language.'));
        continue;
      }
      checkFields(rows, file, label, out);
      for (const rule of file.rules ?? []) checkRule(rule, { project, original, file, lang, rows, manifest }, out);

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

  /* The room's own settings. Every field here is declared in the schema with
     its `required`, `min` and `max`, but nothing read them: a room with no
     title, no time limit and no password exported with "0 to fix", and the
     game showed a clock counting down from "-5:00". */
  checkManifest(manifest, langs, out);

  /* An Escapp room is graded by Escapp's server against answers written into
     escape-room.json at export. A puzzle whose answer cannot be worked out
     ships with an empty one, and every player's correct answer is then marked
     wrong — with nothing on screen to say so. The builder already knows when
     it cannot derive a value; this is where a teacher hears about it. */
  if (project.config?.platform === 'escapp' && schema.escappPuzzles) {
    for (const puzzle of escappSolutions(project)) {
      if (puzzle.value != null && puzzle.value !== '') continue;
      out.push(err('Deployment',
        `Escapp grades "${puzzle.title ?? `puzzle ${puzzle.id}`}" against an answer this room cannot provide. `
        + (puzzle.warning ?? 'Nothing here can tell Escapp what a correct answer looks like.')
        + ' Exported as it is, players who solve it would be marked wrong.'));
    }
  }

  // Manifest-level rules, then deployment config.
  for (const rule of schemaRules()) checkRule(rule, { project, original, file: null, rows: [], manifest }, out);
  if (original) checkPlaceholders(project, original, langs, out);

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

/** Every string in a tree, with its dotted path. */
function walkStrings(node, visit, prefix = '') {
  if (typeof node === 'string') { visit(node, prefix); return; }
  if (Array.isArray(node)) { node.forEach((v, i) => walkStrings(v, visit, `${prefix}[${i}]`)); return; }
  if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) walkStrings(v, visit, prefix ? `${prefix}.${k}` : k);
  }
}

/** The value at a path walkStrings produced, in another tree. */
function pathValue(tree, path) {
  return String(path).split('.').reduce((o, part) => {
    if (o == null) return undefined;
    const m = /^(.*?)((?:\[\d+\])*)$/.exec(part);
    let cur = m[1] ? o[m[1]] : o;
    for (const idx of m[2].match(/\d+/g) ?? []) cur = cur?.[Number(idx)];
    return cur;
  }, tree);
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
    /* A dictionary with its own placeholder rule is judged there. */
    if ((file.rules ?? []).some((r) => r.kind === 'knownPlaceholders')) continue;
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
  if (door?.value) warnInTree(String(door.value).trim(), '{code_algorithmRoom}', langs, 'Algorithm Control Room code');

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
