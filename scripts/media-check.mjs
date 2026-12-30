#!/usr/bin/env node
/**
 * An exported room carries its own text, but not the artwork: the engine shell
 * is shipped without it (300+ MB of it), and every picture is fetched from the
 * room's published site at play time.
 *
 * That makes the published site part of the product. When it falls behind —
 * as it did for most of December, when ECHO's site was a three-week-old build —
 * every room a teacher exports has holes in it: desktop icons, logos and the
 * examples a challenge is about, all missing with no error anywhere.
 *
 * So: ask the shell what it fetches, and check the site has it.
 *
 * Run: npm run check:media  [-- --room er2]
 */
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import JSZip from 'jszip';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const registry = JSON.parse(readFileSync(path.join(ROOT, 'vendor/engines/index.json'), 'utf8'));
const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : null;
};
const only = arg('room');

/* Paths the shell asks for at run time, read out of its own scripts. */
const REFERENCE = /assets\/[\w.\-/]+\.(?:png|jpe?g|webp|svg|gif|mp4|mp3|wav|woff2?)/g;

const problems = [];
for (const room of registry.rooms) {
  if (only && room.id !== only) continue;
  const zipPath = path.join(ROOT, `vendor/engines/${room.id}/engine.zip`);
  if (!existsSync(zipPath)) { console.log(`  ${room.id}: no engine vendored — skipped`); continue; }
  const base = room.published;
  if (!base) { console.log(`  ${room.id}: no published site registered — skipped`); continue; }

  const zip = await JSZip.loadAsync(readFileSync(zipPath));
  const carried = new Set(Object.keys(zip.files));
  const wanted = new Set();
  for (const name of Object.keys(zip.files)) {
    if (!/\.(js|css|html)$/.test(name)) continue;
    const text = await zip.file(name).async('string');
    for (const ref of text.match(REFERENCE) ?? []) wanted.add(ref);
  }
  /* Anything the zip carries itself is not the site's problem. */
  const fetched = [...wanted].filter((ref) => !carried.has(ref));

  const missing = [];
  await Promise.all(fetched.map(async (ref) => {
    const res = await fetch(new URL(ref, base), { method: 'HEAD' }).catch(() => null);
    if (!res || !res.ok) missing.push(`${ref} (${res ? res.status : 'no answer'})`);
  }));

  console.log(`  ${room.id}: ${fetched.length} file(s) fetched from ${base}`);
  if (missing.length) {
    problems.push(`${room.id}: ${missing.length} missing from ${base}`);
    for (const m of missing.slice(0, 10)) console.log(`      ✗ ${m}`);
    if (missing.length > 10) console.log(`      … and ${missing.length - 10} more`);
  } else {
    console.log('      ✅ every one of them is there');
  }
}

if (problems.length) {
  console.error(`\n✗ ${problems.length} room(s) would export with holes:\n`);
  for (const p of problems) console.error(`  - ${p}`);
  console.error('\nPublish the room again (its site is what exported rooms read artwork from).');
  process.exit(1);
}
console.log('\n✅ every picture an exported room fetches is on the site it fetches it from.');
