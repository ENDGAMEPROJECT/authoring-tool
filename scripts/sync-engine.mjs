#!/usr/bin/env node
/**
 * Keeps this tool in step with the ER2 engine.
 *
 * Syncs from the ER2 GitHub repository, not from a local checkout. The editor
 * must track what is actually published, so nobody's half-finished local branch
 * silently becomes the contract.
 *
 *   npm run sync-engine                  # pull from ENDGAMEPROJECT/ECHO
 *   npm run check-engine                 # report drift, download nothing
 *   npm run sync-engine -- --ref dev     # a different content branch or tag
 *   npm run sync-engine -- --local ../SocialMediaER2
 *                                        # escape hatch: unpushed local work
 *
 * Content (schema + base template) comes from the content ref (default `main`).
 * The engine build comes from a release asset if one exists, otherwise from the
 * `gh-pages` branch, because `dist/` is gitignored and never lands on `main`.
 *
 * Drift detection compares git blob SHAs straight from the trees API, so
 * `--check` is one HTTP request and downloads no file contents at all.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import JSZip from 'jszip';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENGINES = path.join(ROOT, 'vendor/engines');
const REGISTRY = JSON.parse(fs.readFileSync(path.join(ENGINES, 'index.json'), 'utf8'));

const argv = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i !== -1 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : fallback;
};

const CHECK_ONLY = argv.includes('--check');

const ROOM_ID = flag('room', process.env.ER_ROOM ?? 'er2');
const ROOM = REGISTRY.rooms.find((r) => r.id === ROOM_ID);
if (!ROOM) {
  console.error(`✗ Unknown room "${ROOM_ID}". Known: ${REGISTRY.rooms.map((r) => r.id).join(', ')}`);
  process.exit(1);
}
const VENDOR = path.join(ENGINES, ROOM.id);
const MANIFEST = path.join(VENDOR, 'sync-manifest.json');

const REPO = flag('repo', process.env.ER2_REPO ?? ROOM.repo);
/**
 * The Escapp build is a different repository: IGLUE-project/ECHO is the fork
 * integrated with the Escapp platform — Escapp owns identity, the timer and
 * puzzle verification there, and the app carries no xAPI at all. Exports for
 * the two platforms therefore ship different engines around the same content.
 */
const ESCAPP_REPO = flag('escapp-repo', process.env.ER2_ESCAPP_REPO ?? ROOM.escappRepo);
const REF = flag('ref', process.env.ER2_REF ?? 'main');
const ENGINE_REF = flag('engine-ref', ROOM.engineRef ?? 'gh-pages');
const LOCAL = flag('local', null);
const TOKEN = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN ?? null;

/**
 * ER2 paths that define content shape or still hardcode something the room
 * manifest is meant to own. `role` is what to re-check when one changes.
 */
const WATCH_BY_ROOM = {
  er2: [
    ['src/constants/langs/en.js', 'locales shape'],
    ['src/constants/langs/es.js', 'locales shape'],
    ['src/constants/langs/fi.js', 'locales shape'],
    ['src/constants/langs/sr.js', 'locales shape'],
    ['src/backend/db/users_en.jsx', 'accounts shape'],
    ['src/backend/db/posts_en.jsx', 'posts shape'],
    ['src/backend/db/posts_echo.jsx', 'postsEcho shape'],
    ['src/pages/Home/FeedData.json', 'feed shape'],
    ['src/components/HintsApp/HintsData.json', 'hints shape'],
    ['src/pages/AIContent/AIContent.json', 'challenge2 shape'],
    ['src/pages/AIIncorrectUses/AIIncorrectUses.json', 'challenge3 shape'],
    ['src/pages/CommunityNote/CommunityNoteStatements.json', 'final shape'],
    ['src/contexts/StatsProvider.jsx', 'timer duration -> manifest timer.durationMs'],
    ['src/components/SocialMediaApp/SocialMediaApp.jsx', 'login credentials -> manifest credentials.*'],
    ['src/pages/Admin/Admin.jsx', 'bot/human sampling -> manifest sampling.*'],
    ['src/components/PlayerOnboarding/PlayerOnboarding.jsx', 'intro video paths -> manifest video.intro*'],
    ['src/components/HintsApp/HintsApp.jsx', 'intro video replay paths -> manifest video.intro*'],
    ['src/pages/AIContent/AIContent.jsx', 'explainer video path -> manifest video.explainer'],
    ['src/pages/Desktop/Desktop.jsx', 'outro video paths -> manifest video.outro*'],
    ['src/contexts/XAPIProvider.jsx', 'xAPI config must come from runtime config.json'],
    ['src/server.jsx', 'Mirage seeding + xAPI passthrough must come from runtime config'],
    ['vite.config.js', 'base must be "./" for drop-anywhere zips'],
    ['content/schema.json', 'THE content contract'],
  ],
  er3: [
    ['src/i18n/locales/en.js', 'locales shape (generated from the translation Sheet)'],
    ['src/i18n/locales/es.js', 'locales shape'],
    ['src/i18n/locales/fi.js', 'locales shape'],
    ['src/i18n/locales/sr.js', 'locales shape'],
    ['src/i18n/locales/characters.js', 'per-language character names'],
    ['src/game/GameContext.jsx', 'timer + screen flow'],
    ['src/rooms/AdsCorridor.jsx', 'puzzle content'],
    ['src/rooms/AlgorithmRoom.jsx', 'puzzle content'],
    ['src/rooms/InfluencerAvenue.jsx', 'puzzle content'],
    ['src/rooms/LinkDistrict.jsx', 'puzzle content'],
    ['src/rooms/PersuasionRoom.jsx', 'puzzle content'],
    ['src/rooms/RouletteCorridor.jsx', 'puzzle content'],
    ['scripts/i18n-import.mjs', 'how translations reach the repo'],
    ['vite.config.js', 'base must be "./" for drop-anywhere zips'],
    ['content/schema.json', 'THE content contract'],
  ],
};

const WATCH = WATCH_BY_ROOM[ROOM.id] ?? [];


/**
 * Only these engine-build paths are vendored. An allowlist rather than an
 * extension blocklist, because gh-pages contains media files with no extension
 * at all (assets/feed/Alex_image and three siblings) that a blocklist misses.
 */
const ENGINE_ALLOW = (p) =>
  ['index.html', '404.html', '_redirects'].includes(p) ||
  /^assets\/[^/]+\.(js|css|map|woff2?|svg)$/.test(p);

const api = async (url, accept = 'application/vnd.github+json') => {
  const res = await fetch(url, {
    headers: { Accept: accept, ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}) },
  });
  if (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0') {
    fail('GitHub API rate limit reached. Set GITHUB_TOKEN to raise it.');
  }
  if (res.status === 404) return null;
  if (!res.ok) fail(`GitHub API ${res.status} for ${url}`);
  return res;
};

const fail = (msg) => { console.error(`✗ ${msg}`); process.exit(1); };

/** path -> git blob sha for a whole ref, in one request. */
async function treeOf(ref, repo = REPO) {
  const res = await api(`https://api.github.com/repos/${repo}/git/trees/${ref}?recursive=1`);
  if (!res) fail(`Ref "${ref}" not found in ${repo}.`);
  const { tree, truncated } = await res.json();
  if (truncated) console.warn('⚠ Tree listing was truncated by GitHub; some paths may be missing.');
  return new Map(tree.filter((t) => t.type === 'blob').map((t) => [t.path, { sha: t.sha, size: t.size }]));
}

const rawUrl = (ref, p, repo = REPO) => `https://raw.githubusercontent.com/${repo}/${ref}/${p}`;

async function fetchRaw(ref, p, repo = REPO) {
  const res = await fetch(rawUrl(ref, p, repo), TOKEN ? { headers: { Authorization: `Bearer ${TOKEN}` } } : {});
  if (!res.ok) fail(`Could not fetch ${p} from ${repo}@${ref} (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

async function headCommit(ref) {
  const res = await api(`https://api.github.com/repos/${REPO}/commits/${ref}`);
  if (!res) return null;
  return (await res.json()).sha?.slice(0, 12) ?? null;
}

// --- local escape hatch -----------------------------------------------------
function localTree(dir) {
  const out = new Map();
  if (!fs.existsSync(dir)) fail(`Local checkout not found at ${dir}`);
  for (const [rel] of WATCH) {
    const abs = path.join(dir, rel);
    if (fs.existsSync(abs)) {
      // Git's blob id, so local and remote fingerprints are directly comparable.
      const buf = fs.readFileSync(abs);
      const header = Buffer.from(`blob ${buf.length}\0`);
      const sha = createHash('sha1').update(Buffer.concat([header, buf])).digest('hex');
      out.set(rel, { sha, size: buf.length });
    }
  }
  return out;
}
// --- drift ------------------------------------------------------------------
function diffWatch(tree, previous) {
  const drift = [];
  for (const [rel, role] of WATCH) {
    const now = tree.get(rel)?.sha ?? null;
    const before = previous?.files?.[rel]?.sha ?? undefined;
    if (before === undefined) { if (now) drift.push([rel, role, 'now watched']); continue; }
    if (before === now) continue;
    drift.push([rel, role, before === null ? 'added to ER2' : now === null ? 'removed from ER2' : 'changed']);
  }
  return drift;
}

const watchSnapshot = (tree) =>
  Object.fromEntries(WATCH.map(([rel, role]) => [rel, { role, sha: tree.get(rel)?.sha ?? null }]));

// --- engine build -----------------------------------------------------------
async function buildEngineZip(report, { repo = REPO, out = 'engine.zip', label = 'engine' } = {}) {
  // A published release asset is the right source once the repo starts cutting
  // them — for Escapp that would be the output of its own `npm run package`.
  const rel = await api(`https://api.github.com/repos/${repo}/releases/latest`);
  if (rel) {
    const asset = (await rel.json()).assets?.find((a) => /^engine.*\.zip$/i.test(a.name));
    if (asset) {
      const res = await fetch(asset.browser_download_url, TOKEN ? { headers: { Authorization: `Bearer ${TOKEN}` } } : {});
      const buf = Buffer.from(await res.arrayBuffer());
      fs.writeFileSync(path.join(VENDOR, out), buf);
      report.push(`✓ ${out.padEnd(21)} ← ${repo} release asset ${asset.name} (${mb(buf.length)})`);
      return { source: `release:${asset.name}`, repo };
    }
  }

  // Fall back to the deployed build. `dist/` is gitignored, so gh-pages is the
  // only published artifact. Fetch only the shell: the full branch is ~328 MB
  // because room media is committed alongside it.
  const tree = await treeOf(ENGINE_REF, repo);
  const wanted = [...tree.keys()].filter(ENGINE_ALLOW);
  if (!wanted.length) fail(`No engine files found on ${repo}@${ENGINE_REF}.`);

  const skipped = tree.size - wanted.length;
  const zip = new JSZip();
  let bytes = 0;
  let bakedBase = null;

  let scrubbed = 0;
  for (const p of wanted) {
    let buf = await fetchRaw(ENGINE_REF, p, repo);
    bytes += buf.length;

    /* A room's published build has its LRS endpoint and key inlined by Vite
       at build time, so the JS carries a live credential. Vendoring that into
       the editor would copy it into a second public place AND into every room
       a teacher exports — their self-hosted room would quietly report to the
       project's own LRS. Blank both: with neither set the engine's own check
       (`isConfigured`) turns reporting off, which is the right default for a
       shell that gets its settings from config.json at run time. */
    if (p.endsWith('.js')) {
      const before = buf.toString('utf8');
      const after = before
        .replace(/(["'])https?:\/\/[^"']*xAPI[^"']*\1/g, '""')
        .replace(/(["'])Basic\s+[A-Za-z0-9+/=]{16,}\1/g, '""');
      if (after !== before) {
        scrubbed += 1;
        buf = Buffer.from(after, 'utf8');
      }
    }

    // gh-pages is built with VITE_BASE_PATH=/ECHO/, so its HTML points at
    // absolute /ECHO/... paths. Rewrite the markup so the zip works in any
    // directory. See the warning below for why this is only half a fix.
    if (p.endsWith('.html')) {
      const text = buf.toString('utf8');
      const fixed = text.replace(/(?:src|href)="\/[^/"]+\//g, (m) => m.replace(/="\/[^/"]+\//, '="./'));
      if (fixed !== text) bakedBase = detectBase(text);
      buf = Buffer.from(fixed, 'utf8');
    }
    zip.file(p, buf);
  }

  const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  fs.writeFileSync(path.join(VENDOR, out), buf);

  report.push(`✓ ${out.padEnd(21)} ← ${repo}@${ENGINE_REF} (${wanted.length} files, ${mb(buf.length)})`);
  if (scrubbed) {
    report.push(`  ${' '.repeat(21)}   stripped a baked-in LRS endpoint/key from ${scrubbed} script(s)`);
  }
  report.push(`  ${' '.repeat(21)}   ${skipped} media file(s) excluded — room media belongs in the content bundle`);

  if (bakedBase) {
    report.push('');
    report.push(`⚠ ${repo}@${ENGINE_REF} was built with base "${bakedBase}". The HTML has been rewritten to`);
    report.push('  relative paths, but assetPath() reads import.meta.env.BASE_URL, which Vite');
    report.push(`  inlines at build time — so bundled images will resolve under "${bakedBase}" and 404.`);
    report.push('  Fix in ER2 (Phase 1): publish an engine artifact built with base "./",');
    report.push('  ideally as a release asset named engine-<version>.zip.');
  }

  return { source: `${repo}@${ENGINE_REF}`, bakedBase, repo };
}

const detectBase = (html) => html.match(/(?:src|href)="(\/[^/"]+\/)/)?.[1] ?? null;
const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;

// --- main -------------------------------------------------------------------
const previous = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) : null;
const source = LOCAL ? `local:${path.resolve(LOCAL)}` : `${REPO}@${REF}`;
const tree = LOCAL ? localTree(path.resolve(LOCAL)) : await treeOf(REF);

if (CHECK_ONLY) {
  if (!previous) fail('No sync-manifest.json yet. Run `npm run sync-engine` first.');
  const drift = diffWatch(tree, previous);
  console.log(`Room:      ${ROOM.id} — ${ROOM.name}\nSource:    ${source}\nLast sync: ${previous.syncedAt} (${previous.source} @ ${previous.commit ?? 'unknown'})\n`);
  if (!drift.length) {
    console.log('✓ No drift. The vendored schema matches what ER2 looks like.');
  } else {
    console.log(`⚠ ${drift.length} watched file(s) changed since the last sync:\n`);
    for (const [rel, role, how] of drift) {
      console.log(`  ${how.padEnd(18)} ${rel}`);
      console.log(`  ${' '.repeat(18)} ↳ re-check: ${role}\n`);
    }
    console.log('Update content/schema.json in ER2, then run `npm run sync-engine` here.');
    process.exitCode = 2;
  }
  process.exit();
}

fs.mkdirSync(VENDOR, { recursive: true });
const report = [];

// 1. The contract.
const schemaPath = 'content/schema.json';
if (tree.has(schemaPath)) {
  const buf = LOCAL
    ? fs.readFileSync(path.join(path.resolve(LOCAL), schemaPath))
    : await fetchRaw(REF, schemaPath);
  fs.writeFileSync(path.join(VENDOR, 'content-schema.json'), buf);
  report.push(`✓ content-schema.json  ← ${source}:${schemaPath}`);
} else {
  report.push(`• content-schema.json  kept local DRAFT (${source} has no ${schemaPath} — Phase 0 not landed)`);
}

// 2. The base template, once ER2 publishes one.
const tplPrefix = 'templates/echo-social-media/';
const tplFiles = [...tree.keys()].filter((p) => p.startsWith(tplPrefix));
if (tplFiles.length) {
  const dest = path.join(VENDOR, 'template');
  fs.rmSync(dest, { recursive: true, force: true });
  for (const p of tplFiles) {
    const buf = LOCAL ? fs.readFileSync(path.join(path.resolve(LOCAL), p)) : await fetchRaw(REF, p);
    const out = path.join(dest, p.slice(tplPrefix.length));
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, buf);
  }
  report.push(`✓ template/            ← ${source}:${tplPrefix} (${tplFiles.length} files)`);
} else {
  report.push(`• template/            skipped (${source} has no ${tplPrefix} yet)`);
}

// 3. The engine shell. Always from the published build, never from a local dist.
let engine = null;
let escappEngine = null;
if (LOCAL && !argv.includes('--engine-remote')) {
  report.push('• engines              skipped (--local syncs the contract only; drop --local to refresh them)');
} else {
  engine = await buildEngineZip(report, { repo: REPO, out: 'engine.zip', label: 'standalone' });
  if (ESCAPP_REPO) {
    escappEngine = await buildEngineZip(report, {
      repo: ESCAPP_REPO, out: 'engine-escapp.zip', label: 'escapp',
    });
  } else {
    report.push(`• engine-escapp.zip    skipped (no Escapp repo registered for "${ROOM.id}" yet)`);
  }
}

// 4. Fingerprints for later drift checks.
const drift = previous ? diffWatch(tree, previous) : [];
fs.writeFileSync(MANIFEST, JSON.stringify({
  syncedAt: new Date().toISOString(),
  source,
  repo: REPO,
  ref: REF,
  engineRef: engine?.source ?? previous?.engineRef ?? null,
  escappRepo: ESCAPP_REPO,
  escappEngineRef: escappEngine?.source ?? previous?.escappEngineRef ?? null,
  commit: LOCAL ? null : await headCommit(REF),
  engineBakedBase: engine?.bakedBase ?? null,
  files: watchSnapshot(tree),
}, null, 2) + '\n');

console.log(`Room:   ${ROOM.id} — ${ROOM.name}\nSource: ${source}\n`);
for (const line of report) console.log(line ? '  ' + line : '');
if (drift.length) {
  console.log(`\n  ${drift.length} watched ER2 file(s) changed since the previous sync:`);
  for (const [rel, , how] of drift) console.log(`    ${how.padEnd(18)} ${rel}`);
}
console.log('\n✓ sync-manifest.json written. Use `npm run check-engine` to spot ER2 drift.');
