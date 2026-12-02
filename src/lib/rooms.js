/**
 * Which escape rooms this editor can author.
 *
 * Each room owns a content schema, a base template and one engine build per
 * platform, all vendored under vendor/engines/<id>/. Nothing here knows what is
 * *in* a room — picking one just points the editor at a different schema.
 */
import registry from '../../vendor/engines/index.json';

const schemas = import.meta.glob('../../vendor/engines/*/content-schema.json');
const templates = import.meta.glob('../../vendor/engines/*/template/**/*.json');
const engineUrls = import.meta.glob('../../vendor/engines/*/engine*.zip', {
  query: '?url', import: 'default', eager: true,
});

const key = (id, rest) => `../../vendor/engines/${id}/${rest}`;

export const rooms = registry.rooms;
export const roomById = (id) => rooms.find((r) => r.id === id);

export const hasSchema = (id) => !!schemas[key(id, 'content-schema.json')];
export const hasTemplateFor = (id) => !!templates[key(id, 'template/room.json')];
export const hasEngine = (id, target = 'standalone') =>
  !!engineUrls[key(id, target === 'escapp' ? 'engine-escapp.zip' : 'engine.zip')];

export async function loadSchema(id) {
  const mod = schemas[key(id, 'content-schema.json')];
  if (!mod) throw new Error(`No schema vendored for "${id}". Run \`npm run sync-engine -- --room ${id}\`.`);
  return (await mod()).default;
}

/** A template file, addressed the way the content bundle addresses it. */
export async function loadTemplateFile(id, rel, fallback) {
  const mod = templates[key(id, `template/${rel}`)];
  if (!mod) return fallback;
  return (await mod()).default ?? fallback;
}

export const engineUrl = (id, target = 'standalone') =>
  engineUrls[key(id, target === 'escapp' ? 'engine-escapp.zip' : 'engine.zip')] ?? null;
