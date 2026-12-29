/**
 * Lays teacher-facing wording (src/copy/<room>.js) over a room's schema.
 *
 * The schema is owned by the room repository and re-vendored by sync-engine,
 * so wording is never edited into it: it is applied here, on a copy, when a
 * room is picked. Only presentation keys are touched (title, label, help,
 * optionLabels, addLabel, advanced) — never names, types or rules.
 */
import er2 from '../copy/er2.js';
import er3 from '../copy/er3.js';

const COPY = { er2, er3 };

const PRESENTATION = ['title', 'label', 'help', 'optionLabels', 'optionNotes', 'addLabel', 'advanced', 'emptyLabel', 'techName'];

function overlay(target, over) {
  if (!over) return;
  for (const k of PRESENTATION) {
    if (!(k in over)) continue;
    if (over[k] === null) delete target[k];
    else target[k] = over[k];
  }
}

function overlayFields(fields, overrides) {
  if (!Array.isArray(fields) || !overrides) return;
  for (const f of fields) {
    const o = overrides[f.name];
    if (!o) continue;
    overlay(f, o);
    if (o.itemFields) overlayFields(f.itemFields, o.itemFields);
  }
}

/**
 * Validate shows each rule's message. They are reworded by matching the
 * schema's own message, since one file can have two rules of the same kind.
 */
function rewordRules(rules, messages) {
  if (!messages) return;
  for (const rule of rules ?? []) {
    if (messages[rule.message]) rule.message = messages[rule.message];
  }
}

/** The room's teacher wording, or an empty object for a room without one. */
export const copyFor = (roomId) => COPY[roomId] ?? {};

export function applyCopy(roomId, schema) {
  const copy = COPY[roomId];
  if (!copy) return schema;
  const s = structuredClone(schema);

  overlayFields(s.manifest?.fields, copy.manifest?.fields);
  overlayFields(s.deploymentConfig?.fields, copy.deploymentConfig?.fields);
  rewordRules(s.manifest?.rules, copy.manifest?.ruleMessages);
  rewordRules(s.deploymentConfig?.rules, copy.deploymentConfig?.ruleMessages);
  for (const file of s.files ?? []) {
    const o = copy.files?.[file.id];
    if (!o) continue;
    overlay(file, o);
    overlayFields(file.fields, o.fields);
    rewordRules(file.rules, o.ruleMessages);
  }

  s.teacherCopy = {
    intros: copy.intros ?? {},
    screens: copy.screens ?? {},
    keyLabels: copy.keyLabels ?? {},
    startHere: copy.startHere ?? null,
    startBlank: copy.startBlank ?? null,
  };
  return s;
}
