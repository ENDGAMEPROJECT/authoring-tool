/**
 * The answer the engine submits for a statement puzzle, derived from the same
 * rule the engine applies — see IGLUE-project/ECHO src/utils/statementAnswer.js.
 *
 * Kept as its own module, and deliberately a copy of that one rather than a
 * near-miss: when the editor's idea of the answer and the app's differ by a
 * sort or a prefix, every team in the room is told their correct answer is
 * wrong, and nothing in either codebase looks broken.
 */
const numberIn = (id) => {
  const match = String(id).match(/(\d+)\s*$/);
  return match ? Number(match[1]) : null;
};

export function statementAnswer(ids) {
  const list = [...(ids ?? [])];
  const numbers = list.map(numberIn);
  if (numbers.length && numbers.every((n) => n !== null)) {
    return numbers.sort((a, b) => a - b).join(';');
  }
  return list
    .map(String)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .join(';');
}
