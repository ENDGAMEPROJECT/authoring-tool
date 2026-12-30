/**
 * Escapp grades answers server-side against solutions configured in its
 * authoring UI. Several of those depend on the room's content, so they are
 * derived here — used both by the Deployment panel and by the exported
 * package, so the two can never disagree.
 *
 * Reference: IGLUE-project/ECHO src/constants/escapp.js for ECHO, and the Last
 * Chance Escapp port's src/game/escapp.js — whose own `npm run check:escapp`
 * derives the same values from the game and fails if they drift.
 */
import { schema } from './schema.js';
import { statementAnswer } from './statementAnswer.js';

export function escappSolutions(project) {
  const spec = schema.escappPuzzles;
  if (!spec) return [];
  return selectedPuzzles(spec.puzzles, project).map((p) => ({ ...p, ...solutionFor(p, project) }));
}

/**
 * The word spelled out by poster letters for each language of `project`,
 * using `letterOrder` from `schema.escappPuzzles` when declared.
 */
export function spelledWordsFor(perLanguagePath, project) {
  const puzzle = (schema.escappPuzzles?.puzzles ?? []).find(
    (p) => p.derivation === 'letterAlternation'
      && String(p.derivedFrom ?? '').startsWith(`locales:${perLanguagePath}.`)
  );
  const field = puzzle ? String(puzzle.derivedFrom).split('.').pop() : 'letter';
  const parts = String(perLanguagePath ?? '').split('.').filter(Boolean);
  const langs = project.manifest?.languages ?? [];
  const out = {};
  for (const lang of langs) {
    const list = at(project.content?.locales?.[lang], parts);
    if (!Array.isArray(list) || !list.length) { out[lang] = ''; continue; }
    const order = puzzle?.letterOrder ?? list.map((_, i) => i);
    out[lang] = order.map((i) => list[i]?.[field] ?? '').join('').toUpperCase();
  }
  return out;
}

/**
 * Only the puzzles this room actually has, renumbered from 1.
 *
 * Escapp identifies a puzzle by its POSITION — the app POSTs to
 * /puzzles/<order>/… — so a room that leaves a district out renumbers every
 * puzzle after it. The app resolves the same list from the same setting (the
 * Escapp port's escapp.js escappPuzzles), so the two agree by construction:
 * puzzle 3 means the same thing to the room and to the server.
 *
 * A room whose manifest says nothing about districts keeps the list exactly as
 * the schema declares it — ECHO has no such setting, and renumbering its
 * puzzles here would move ids that are already right.
 */
function selectedPuzzles(puzzles, project) {
  const chosen = project.manifest?.puzzles;
  if (!Array.isArray(chosen) || !chosen.length) return puzzles;
  const present = new Set(chosen);
  return puzzles
    .filter((p) => !p.node || present.has(p.node))
    .map((p, index) => ({ ...p, id: index + 1, fullRouteId: p.id }));
}

function solutionFor(puzzle, project) {
  if (puzzle.fixed) return { value: puzzle.fixed };

  /* ---- Last Chance ---- */

  /* The pre-test is deliberately ungraded: a permissive regex, one group per
     item, so any complete set of answers counts. Its LENGTH still has to match
     the item bank, or a room with four questions could never be submitted. */
  if (puzzle.derivation === 'onePerItem') {
    const count = (project.content.testItems ?? []).length;
    if (!count) return { value: null, warning: 'The pre/post-test has no items yet.' };
    return { value: `^${Array(count).fill('[A-D]').join(';')}$` };
  }

  /* The post-test IS graded, on the answer key. */
  if (puzzle.derivation === 'correctLetters') {
    const items = project.content.testItems ?? [];
    const letters = items.map((i) => i.correct).filter(Boolean);
    if (!items.length) return { value: null, warning: 'The pre/post-test has no items yet.' };
    if (letters.length !== items.length) {
      return { value: null, warning: 'Some test items have no correct answer marked.' };
    }
    return { value: letters.join(';') };
  }

  /* A code spelled out of translated copy: each language circles its own
     letters, so the wall spells a different word and Escapp — which holds one
     solution per puzzle — needs an alternation of all of them. Miss one and
     that language cannot finish the room. The on-wall order is not the order
     the posters appear in the dictionary, which is what letterOrder carries. */
  if (puzzle.derivation === 'letterAlternation') {
    const [, dotted] = String(puzzle.derivedFrom ?? '').split('locales:');
    const parts = (dotted ?? '').split('.');
    const field = parts.pop();
    const langs = project.manifest.languages ?? [];
    const words = [];
    const missing = [];
    for (const lang of langs) {
      const list = at(project.content.locales?.[lang], parts);
      if (!Array.isArray(list) || !list.length) { missing.push(lang); continue; }
      const order = puzzle.letterOrder ?? list.map((_, i) => i);
      const word = order.map((i) => list[i]?.[field] ?? '').join('').toUpperCase();
      if (word.length !== order.length) { missing.push(lang); continue; }
      if (!words.includes(word)) words.push(word);
    }
    if (missing.length || !words.length) {
      return {
        value: words.length ? `^(${words.join('|')})$` : null,
        warning: `No code could be read off the posters in ${missing.join(', ') || 'any language'} `
          + `(${parts.join('.')}[].${field}), so that language could not finish this puzzle.`,
      };
    }
    return { value: `^(${words.join('|')})$` };
  }

  if (String(puzzle.derivedFrom ?? '').startsWith('codes.')) {
    const id = puzzle.derivedFrom.slice('codes.'.length);
    const row = (project.content.codes ?? []).find((c) => c.id === id);
    return row?.value
      ? { value: String(row.value) }
      : { value: null, warning: `There is no code called "${id}" to open this puzzle with.` };
  }

  /* ---- ECHO ---- */

  /* The two statement puzzles. Both send the ids the player ticked, so the
     same set must always produce the same string however the player got there
     — see the engine's utils/statementAnswer.js, which applies this exact rule
     so the two cannot drift. The number in an id is what counts, because the
     app numbers its statements 1, 2, 3… while a bundle writes "statement-1". */
  if (puzzle.derivedFrom === 'final') {
    const correct = (project.content.final ?? []).filter((s) => s.correct);
    if (!correct.length) return { value: null, warning: 'No statements marked correct yet.' };

    if (puzzle.derivation === 'anyOfCount') {
      /* The pre-test asks for as many statements as the room has correct ones,
         and accepts any of them: one group per selection, nothing assumed
         about how long an id is. */
      const n = correct.length;
      return { value: `^[^;]+${';[^;]+'.repeat(n - 1)}$` };
    }
    return { value: statementAnswer(correct.map((s) => s.id)) };
  }

  if (puzzle.derivedFrom === 'sampling') {
    const { bots = 0, humans = 0 } = project.manifest.sampling ?? {};
    // The Escapp build samples identities at random but pins their positions,
    // precisely so one solution can be verified server-side. The arrangement is
    // human, bot, bot, human, bot (IGLUE-project/ECHO src/pages/Admin/Admin.jsx).
    if (bots === 3 && humans === 2) return { value: '10010' };
    /* The Escapp build does not read these numbers at all: its Admin page
       picks three bots and two humans and lays them out human, bot, bot,
       human, bot, so the answer "10010" can be graded server-side. Telling a
       teacher to "read the sequence off a playthrough" was wrong advice —
       there is no other sequence to read. */
    return {
      value: null,
      warning: `The Escapp version of this room always shows 3 fake accounts and 2 real ones, in a fixed order, and ignores these numbers — this room asks for ${bots} and ${humans}. Set them back to 3 and 2, or publish this room to your own web space instead, where the numbers are used.`,
    };
  }

  if (puzzle.derivedFrom === 'challenge3') {
    // A fixed number of cases is sampled from the pool, so the answer length is
    // the same in every language however big each pool is. The correct option
    // is always index 0, which is what makes the solution stable.
    const shown = project.manifest.sampling?.cases ?? 3;
    // The Escapp build always shows three, whatever the room asks for, so an
    // answer of any other length could never be given.
    if (shown !== 3) {
      return {
        value: null,
        warning: `The Escapp version of the game always shows 3 cases in Challenge 3, but this room asks for ${shown}. Set "Cases per game" to 3 in Room settings.`,
      };
    }
    const short = (project.manifest.languages ?? []).filter(
      (l) => (project.content.challenge3?.[l] ?? []).length < shown);
    if (short.length) {
      return {
        value: null,
        warning: `${short.join(', ')} ${short.length === 1 ? 'has' : 'have'} fewer than ${shown} cases, so no single solution can match.`,
      };
    }
    return { value: Array(shown).fill('0').join(';') };
  }

  return { value: null };
}

const at = (obj, keys) => keys.reduce((o, k) => (o == null ? undefined : o[k]), obj);
