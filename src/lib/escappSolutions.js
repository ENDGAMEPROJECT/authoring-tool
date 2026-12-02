/**
 * Escapp grades answers server-side against solutions configured in its
 * authoring UI. Several of those depend on the room's content, so they are
 * derived here — used both by the Deployment panel and by the exported
 * package, so the two can never disagree.
 *
 * Reference: IGLUE-project/ECHO src/constants/escapp.js.
 */
import { schema } from './schema.js';

export function escappSolutions(project) {
  const spec = schema.escappPuzzles;
  if (!spec) return [];
  return spec.puzzles.map((p) => ({ ...p, ...solutionFor(p, project) }));
}

function solutionFor(puzzle, project) {
  if (puzzle.fixed) return { value: puzzle.fixed };

  if (puzzle.derivedFrom === 'final') {
    const ids = (project.content.final ?? [])
      .filter((s) => s.correct)
      .map((s) => Number(String(s.id).match(/(\d+)$/)?.[1]))
      .filter((n) => Number.isFinite(n))
      .sort((a, b) => a - b);
    return ids.length
      ? { value: ids.join(';') }
      : { value: null, warning: 'No statements marked correct yet.' };
  }

  if (puzzle.derivedFrom === 'sampling') {
    const { bots = 0, humans = 0 } = project.manifest.sampling ?? {};
    // The Escapp build samples identities at random but pins their positions,
    // precisely so one solution can be verified server-side. The arrangement is
    // human, bot, bot, human, bot (IGLUE-project/ECHO src/pages/Admin/Admin.jsx).
    if (bots === 3 && humans === 2) return { value: '10010' };
    return {
      value: null,
      warning: `The Escapp build pins the on-screen arrangement for 3 bots and 2 humans ("10010"). This room samples ${bots} and ${humans}, so read the sequence off a playthrough — or keep the default sampling.`,
    };
  }

  if (puzzle.derivedFrom === 'challenge3') {
    // A fixed number of cases is sampled from the pool, so the answer length is
    // the same in every language however big each pool is. The correct option
    // is always index 0, which is what makes the solution stable.
    const shown = project.manifest.sampling?.cases ?? 3;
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
