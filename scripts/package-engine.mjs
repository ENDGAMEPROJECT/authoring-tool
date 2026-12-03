#!/usr/bin/env node
/**
 * Package a built room into a vendored engine zip.
 *
 *   npm run package-engine -- --room er3 --from ../ER3/dist
 *   npm run package-engine -- --room er3 --target escapp --from ../lastchance-escapp/dist
 *
 * Only needed for a PINNED engine (see enginePinned in the registry): one built
 * from a branch, because no published build can read a content bundle yet.
 * Everything else comes from `npm run sync-engine`, which fetches what is
 * actually published.
 *
 * BUILD IT WITH THE .env MOVED ASIDE. Vite inlines every VITE_-prefixed
 * variable at build time, so a build made on a machine that has the project's
 * .env carries the LRS endpoint and key in its JavaScript — and these zips are
 * committed to a public repository and republished to GitHub Pages. The engines
 * read their LRS from config.json at run time precisely so they never need a
 * baked one. This script refuses to write a zip that contains anything shaped
 * like a credential, which is the check that was missing when one got through.
 *
 * `--from` must already be exactly what the engine should contain: the HTML,
 * the hashed assets, and for an Escapp build its client and fonts. Never the
 * room's media — hundreds of megabytes of it, served from the site named by
 * the bundle's media.baseUrl.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i !== -1 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : fallback;
};

const room = flag('room', null);
const target = flag('target', 'standalone');
const from = flag('from', null);
if (!room || !from) {
  console.error('Usage: npm run package-engine -- --room <id> --from <dist dir> [--target escapp]');
  process.exit(1);
}
const out = path.join(ROOT, 'vendor/engines', room, target === 'escapp' ? 'engine-escapp.zip' : 'engine.zip');
if (!fs.existsSync(path.dirname(out))) {
  console.error(`✗ No vendor/engines/${room}/ — is "${room}" in the registry?`);
  process.exit(1);
}

const zip = new JSZip();
let files = 0;
(function walk(dir, prefix = '') {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    // A bundle is written per export; one left in a dist would be shipped to everyone.
    if (rel === 'content' || entry.name === '.DS_Store') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, rel);
    else { zip.file(rel, fs.readFileSync(full)); files++; }
  }
})(path.resolve(from));

/* The one check worth failing a build over. */
const SUSPECT = [
  [/https?:\/\/[^\s"']*\/data\/xAPI/i, 'an LRS endpoint'],
  [/Basic\s+[A-Za-z0-9+/=]{16,}/, 'a Basic auth header'],
  [/VITE_XAPI_AUTH["']?\s*[:=]\s*["'][^"']{8,}/i, 'an inlined xAPI key'],
];
const texts = Object.values(zip.files).filter((f) => !f.dir && /\.(js|mjs|html|css|json)$/.test(f.name));
const bodies = await Promise.all(texts.map((f) => f.async('string')));
const found = [];
texts.forEach((f, i) => SUSPECT.forEach(([re, what]) => { if (re.test(bodies[i])) found.push(`${f.name} carries ${what}`); }));
if (found.length) {
  console.error(`✗ REFUSING to write ${path.relative(ROOT, out)}:\n   ${found.join('\n   ')}`);
  console.error('\n   Move the room repo\'s .env aside, rebuild, and run this again.');
  console.error('   The engine reads its LRS from config.json at run time; it needs no baked key.');
  process.exit(2);
}

const data = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 9 } });
fs.writeFileSync(out, data);
console.log(`✓ ${path.relative(ROOT, out)} — ${files} files, ${(data.length / 1e6).toFixed(2)} MB, no baked credential`);
console.log(`  Remember: a pinned engine is committed, so commit this zip too.`);
