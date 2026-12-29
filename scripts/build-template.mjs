#!/usr/bin/env node
/**
 * Builds the default ECHO room template from the ER2 repository.
 *
 * This is ER2 Phase 0's content extraction, performed from the outside: it
 * reads the live content sources and emits the content bundle the editor and
 * engine are meant to consume. Once ER2 ships `templates/echo-social-media/`
 * itself, `sync-engine` will pull that instead and this script retires.
 *
 *   npm run build-template
 *   npm run build-template -- --local ../SocialMediaER2
 *
 * Images are referenced at their published URLs on the deployed room rather
 * than downloaded: ER2's assets are 136 MB and nobody needs a copy to start
 * editing text. Replacing one in the editor turns it into a bundled WebP.
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENGINES = path.join(ROOT, 'vendor/engines');
const REGISTRY = JSON.parse(fs.readFileSync(path.join(ENGINES, 'index.json'), 'utf8'));

const argv = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i !== -1 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : fallback;
};

const ROOM_ID = flag('room', 'er2');
const ROOM = REGISTRY.rooms.find((r) => r.id === ROOM_ID);
if (!ROOM) {
  console.error(`✗ Unknown room "${ROOM_ID}". Known: ${REGISTRY.rooms.map((r) => r.id).join(', ')}`);
  process.exit(1);
}

const OUT = path.join(ENGINES, ROOM.id, 'template');
const LOCAL = flag('local', null) && path.resolve(flag('local'));
const REPO = ROOM.repo;
const REF = 'main';
const PUBLISHED = (ROOM.published ?? '').replace(/\/$/, '');

const LANGS = ROOM.languages ?? ['en'];
const DEFAULT_LANG = LANGS[0];

// ---------------------------------------------------------------- sources --
async function readSource(rel) {
  if (LOCAL) return fs.readFileSync(path.join(LOCAL, rel), 'utf8');
  const res = await fetch(`https://raw.githubusercontent.com/${REPO}/${REF}/${rel}`);
  if (!res.ok) throw new Error(`${rel}: HTTP ${res.status}`);
  return res.text();
}

const readJson = async (rel) => JSON.parse(await readSource(rel));

/**
 * ER2's data modules are plain object literals that happen to call uuid() and
 * formatDate(). Strip the imports, shim those two, and import the result.
 */
async function readModule(rel, exportName, prelude = '') {
  let src = await readSource(rel);
  // ER2 ends statements with semicolons, ER3 does not — match the whole line.
  src = src.replace(/^\s*import\s[^\n]*$/gm, '');
  /* The engines now read their own content through a loader (content/external.js)
     that is absent here, because imports are stripped. Stubbed to the "no bundle"
     answer — which is exactly what this script wants: the values the app is BUILT
     with are what the template records. */
  /* Every import an engine module may use has to be stubbed, because the
     imports were just stripped: a binding that is merely referenced — even
     inside a getter nobody calls here — crashes the evaluation with a bare
     ReferenceError that says nothing about which engine or which field. */
  const shim = `const uuid = () => '';\nconst formatDate = () => new Date().toISOString();\n`
    + `const roomSetting = (path, fallback) => fallback;\n`
    + `const externalCodes = () => null;\nconst externalTestItems = () => null;\n`
    + `const mediaBase = () => '';\n`
    /* The reading-wait switch (Last Chance): the template records what the
       build itself does, and settings.typewriter.holdMs asks this. "Waits on"
       is the arm the room was authored against. Both spellings, because a
       build published before the switch became lazy names the constant
       directly at module scope. */
    + `const readingWaits = () => true;\nconst readingWaitsArm = () => 'on';\n`
    + `const READING_WAITS = true;\nconst READING_WAITS_ARM = 'on';\n${prelude}`;
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'er2-')), 'mod.mjs');
  fs.writeFileSync(tmp, shim + src);
  const mod = await import(`file://${tmp}`);
  fs.rmSync(path.dirname(tmp), { recursive: true, force: true });
  if (!(exportName in mod)) throw new Error(`${rel} has no export "${exportName}"`);
  return mod[exportName];
}

// ---------------------------------------------------------------- helpers --
const slug = (s, fallback = 'item') =>
  String(s ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || fallback;

/** ER2 asset paths point at the deployed room; absolute URLs pass through. */
const mediaUrl = (p) => {
  if (!p) return '';
  if (/^https?:\/\//.test(p)) return p;
  return `${PUBLISHED}/${String(p).replace(/^\//, '')}`;
};

const iso = (d) => {
  const v = d instanceof Date ? d : new Date(d);
  return Number.isNaN(+v) ? null : v.toISOString();
};

/** A value that is already {en,es,…} passes through; a bare string is wrapped. */
const localized = (v) =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(LANGS.filter((l) => v[l] != null).map((l) => [l, v[l]]))
    : v != null && v !== '' ? { [DEFAULT_LANG]: v } : {};

const pick = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v[DEFAULT_LANG] ?? Object.values(v)[0] : v);

const media = new Map(); // url -> where it came from, for credits

/**
 * Credits cover third-party artwork, so the project's own interface assets are
 * left out: the ECHO logo doubling as the official account's avatar, icons,
 * badges and other chrome need no provenance row.
 */
const UI_ASSET = /\/assets\/(echo[-.]|social-media-logo|login|folder|verified_badge|tips-icon|calls-icon|messages-icon)/i;

function noteMedia(url, where) {
  if (url && !UI_ASSET.test(url)) media.set(url, where);
  return url;
}

// ------------------------------------------------------------------ build --
const bundle = { content: {}, media };

console.log(`Room:   ${ROOM.id} — ${ROOM.name}`);
console.log(`Source: ${LOCAL ? `local:${LOCAL}` : `${REPO}@${REF}`}\n`);

if (ROOM.id !== 'er2') {
  await buildSimpleLocaleTemplate();
  process.exit(0);
}

/**
 * Rooms whose authorable content lives in the i18n tree (Last Chance) need only
 * their locales extracting. Per-node puzzle data joins this once that repo
 * pulls it out of its components.
 */
async function buildSimpleLocaleTemplate() {
  const locales = {};
  for (const lang of LANGS) {
    locales[lang] = await readModule(`src/i18n/locales/${lang}.js`, 'default');
    console.log(`  locales/${lang}   ${Object.keys(locales[lang]).length} sections`);
  }

  // Structure that is NOT in the dictionary but still belongs to a teacher:
  // the countdown, the four codes, and which test option is correct.
  const settings = await readModule('src/game/settings.js', 'settings');
  const codes = await readModule(
    'src/game/gameData.js', 'CODES',
    `const settings = ${JSON.stringify(settings)};\n`
  );
  const testItems = await readModule('src/game/testItems.js', 'TEST_ITEMS');

  const CODE_LABELS = {
    algorithmRoom: 'Algorithm Control Room — entered from the Data Report',
    adsCorridor: 'Ads Corridor — revealed under the posters',
    persuasion: 'Persuasion Lab — formed from the revealed letters',
    final: 'Final code',
  };
  /* Two of these are NOT language-independent: each locale writes its own
     poster copy and circles its own letters, so the wall spells a different
     word per language (SAVE / CEBO / ANSA / TRIK). gameData.CODES holds only
     the English one. Deriving the rest needs the posters' display order, which
     lives in the room component, not in the dictionary — the game repo's
     `npm run check:escapp` is what derives them properly. Flagged rather than
     guessed, so the value here is never mistaken for the whole story. */
  const LOCALISED = {
    adsCorridor: 'rooms.ads.posters',
    persuasion: 'rooms.persuasion.posters',
  };
  const codeRows = Object.entries(codes).map(([id, value]) => ({
    id,
    label: CODE_LABELS[id] ?? id,
    value: String(value),
    perLanguage: LOCALISED[id] ?? '',
  }));
  console.log(`  codes          ${codeRows.map((c) => `${c.id}=${c.value}`).join('  ')}`);

  const itemRows = testItems.map((it) => ({
    slug: it.slug, name: it.name, correct: it.correct, options: it.options ?? {},
  }));
  console.log(`  testItems      ${itemRows.length} items, correct: ${itemRows.map((i) => i.correct).join('')}`);
  console.log(`  timer          ${settings.timerMinutes} min`);

  /* The slug the game's own xapi.js hangs its activity ids off. */
  const XAPI_SLUG = ROOM.id === 'er3' ? 'lastchance' : ROOM.id;

  const manifest = {
    id: ROOM.id === 'er3' ? 'last-chance' : ROOM.id,
    title: Object.fromEntries(LANGS.map((l) => [l, ROOM.name])),
    description: { [DEFAULT_LANG]: ROOM.description ?? '' },
    author: 'ENDGAME project',
    languages: LANGS,
    defaultLanguage: DEFAULT_LANG,
    timer: { durationMs: (settings.timerMinutes ?? ROOM.timerMinutes ?? 40) * 60 * 1000 },
    branding: { logo: '' },
    /* The room's media stays where it already is. It is about 40 MB against a
       few hundred kilobytes of code, so an exported room points at the site
       that serves it rather than carrying a copy — see the engine's
       content/external.js mediaBase(). */
    media: { baseUrl: PUBLISHED || `https://endgameproject.github.io/${ROOM.id}/` },
    /* NOT the published site: an xAPI activity id is an identifier, and the
       engine's own namespace is this one. Pointing it at the web page would
       rename every activity the published room already reports under. */
    xapi: { activityIdBase: `https://endgameproject.github.io/xapi/escape-rooms/${XAPI_SLUG}` },
  };

  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const put = (rel, data) => {
    const f = path.join(OUT, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify(data, null, 2) + '\n');
  };
  put('room.json', manifest);
  for (const lang of LANGS) put(`locales/${lang}.json`, locales[lang]);
  put('codes.json', codeRows);
  put('test-items.json', itemRows);
  put('credits.json', []);

  const bytes = fs.readdirSync(OUT, { recursive: true })
    .map((f) => path.join(OUT, f))
    .filter((f) => fs.statSync(f).isFile())
    .reduce((a, f) => a + fs.statSync(f).size, 0);
  console.log(`\n✓ template written to vendor/engines/${ROOM.id}/template (${(bytes / 1024).toFixed(0)} KB)`);
  console.log('  Credits are empty: image provenance is not recorded in the repo yet.');
}

// --- interface text ---------------------------------------------------------
const locales = {};
for (const lang of LANGS) {
  locales[lang] = await readModule(`src/constants/langs/${lang}.js`, lang);
}
bundle.content.locales = locales;
console.log(`  locales        ${LANGS.map((l) => `${l}:${Object.keys(locales[l]).length} sections`).join('  ')}`);

// --- accounts ---------------------------------------------------------------
const accounts = {};
for (const lang of LANGS) {
  const rows = await readModule(`src/backend/db/users_${lang}.jsx`, `users${lang.toUpperCase()}`);
  accounts[lang] = rows.map((u) => ({
    username: u.username,
    firstName: pick(u.firstName) ?? u.username,
    lastName: pick(u.lastName) ?? '',
    bio: pick(u.bio) ?? '',
    avatarURL: noteMedia(mediaUrl(u.avatarURL), `account ${u.username}`),
    verified: !!u.verified,
    createdAt: iso(u.createdAt),
    stats: {
      followersCount: u.stats?.followersCount ?? '',
      followingCount: u.stats?.followingCount ?? '',
      postsCount: u.stats?.postsCount ?? '',
    },
    puzzle: u.puzzle ?? { isBot: false },
    // Not editable in the UI and uniform across every account, but carried so
    // an untouched round trip returns exactly what it was given.
    password: u.password ?? 'ECHO',
  }));
}
bundle.content.accounts = accounts;
console.log(`  accounts       ${LANGS.map((l) => `${l}:${accounts[l].length}`).join('  ')}`);

// --- account posts ----------------------------------------------------------
const posts = {};
for (const lang of LANGS) {
  const rows = await readModule(`src/backend/db/posts_${lang}.jsx`, `posts${lang.toUpperCase()}`);
  const seen = new Map();
  posts[lang] = rows.map((p) => {
    const base = slug(p.username, 'post');
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return {
      id: `${base}-${n}`,
      username: p.username,
      // Shown on the post itself, and it does not always match the account:
      // 27 Spanish posts and 5 Finnish ones carry a different display name.
      firstName: pick(p.firstName) ?? '',
      lastName: pick(p.lastName) ?? '',
      // Left empty when it is the account's own picture: the game then shows
      // that one, and the posts follow when a teacher changes it.
      avatarURL: accounts[lang].some((a) => a.username === p.username && a.avatarURL === mediaUrl(p.avatarURL))
        ? '' : noteMedia(mediaUrl(p.avatarURL), `post author ${p.username}`),
      content: pick(p.content) ?? '',
      type: p.type ?? 'image',
      mediaUrl: noteMedia(mediaUrl(p.mediaUrl), `post by ${p.username}`),
      createdAt: iso(p.createdAt),
      likes: { likeCount: p.likes?.likeCount ?? 0 },
      comments: (p.comments ?? []).map((c, ci) => ({
        id: `${base}-${n}-c${ci + 1}`,
        username: c.username ?? '',
        firstName: pick(c.firstName) ?? '',
        lastName: pick(c.lastName) ?? '',
        avatarURL: noteMedia(mediaUrl(c.avatarURL), `comment by ${c.username}`),
        text: pick(c.text) ?? '',
        createdAt: iso(c.createdAt),
      })),
    };
  });
}
bundle.content.posts = posts;
console.log(`  posts          ${LANGS.map((l) => `${l}:${posts[l].length}`).join('  ')}`);

// --- official ECHO posts (localized in place -> parallel rows) ---------------
const echoRows = await readModule('src/backend/db/posts_echo.jsx', 'postsECHO');
bundle.content.postsEcho = echoRows.map((p, i) => ({
  id: `echo-${i + 1}`,
  username: p.username ?? 'ECHO',
  firstName: localized(p.firstName),
  lastName: pick(p.lastName) ?? '',
  content: localized(p.content),
  avatarURL: noteMedia(mediaUrl(p.avatarURL), 'ECHO avatar'),
  mediaUrl: noteMedia(mediaUrl(p.mediaUrl), `ECHO post ${i + 1}`),
  createdAt: iso(p.createdAt),
  likes: { likeCount: p.likes?.likeCount ?? 0 },
}));
console.log(`  postsEcho      ${bundle.content.postsEcho.length}`);

// --- educational feed (parallel: same rows, localized text) ------------------
const feedRaw = await readJson('src/pages/Home/FeedData.json');
bundle.content.feed = (feedRaw[DEFAULT_LANG] ?? []).map((row, i) => ({
  handle: row.handle,
  firstName: row.firstName ?? '',
  lastName: row.lastName ?? '',
  imageUser: noteMedia(mediaUrl(row.imageUser), `feed avatar ${row.handle}`),
  text: Object.fromEntries(LANGS.filter((l) => feedRaw[l]?.[i]?.text).map((l) => [l, feedRaw[l][i].text])),
  imageURL: noteMedia(mediaUrl(row.imageURL), `feed image ${row.handle}`),
  date: row.date ?? '',
  likes: row.likes ?? '',
}));
console.log(`  feed           ${bundle.content.feed.length}`);

// --- hints (grouped by challenge, parallel rows) -----------------------------
const hintsRaw = await readJson('src/components/HintsApp/HintsData.json');
const hintGroups = Object.keys(hintsRaw[DEFAULT_LANG] ?? {}).sort();
bundle.content.hints = Object.fromEntries(hintGroups.map((g) => [
  g,
  (hintsRaw[DEFAULT_LANG][g] ?? []).map((_, i) => ({
    context: Object.fromEntries(LANGS.filter((l) => hintsRaw[l]?.[g]?.[i]?.context).map((l) => [l, hintsRaw[l][g][i].context])),
    clue: Object.fromEntries(LANGS.filter((l) => hintsRaw[l]?.[g]?.[i]?.clue).map((l) => [l, hintsRaw[l][g][i].clue])),
  })),
]));
console.log(`  hints          ${hintGroups.map((g) => `${g}:${bundle.content.hints[g].length}`).join('  ')}`);

// --- challenge 2 (independent per language) ---------------------------------
const ai = await readJson('src/pages/AIContent/AIContent.json');
bundle.content.challenge2 = Object.fromEntries(LANGS.map((l) => [l,
  (ai[l] ?? []).map((c, i) => ({
    id: `phrase-${i + 1}`,
    prompt: c.prompt ?? '',
    words: (c.words ?? []).map((w) => ({ correct: w.correct, percentage: w.percentage, alts: w.alts ?? [] })),
  })),
]));
console.log(`  challenge2     ${LANGS.map((l) => `${l}:${bundle.content.challenge2[l].length}`).join('  ')}`);

// --- challenge 3 (independent per language) ---------------------------------
const uses = await readJson('src/pages/AIIncorrectUses/AIIncorrectUses.json');
bundle.content.challenge3 = Object.fromEntries(LANGS.map((l) => [l,
  (uses[l] ?? []).map((c, i) => ({
    id: c.id ?? `case-${i + 1}`,
    aiOk: !!c.aiOk,
    post: {
      name: c.post?.name ?? '',
      handle: c.post?.handle ?? '',
      date: c.post?.date ?? '',
      image: noteMedia(mediaUrl(c.post?.image), `challenge 3 avatar (${l})`),
      postImage: noteMedia(mediaUrl(c.post?.postImage), `challenge 3 image (${l})`),
      text: c.post?.text ?? '',
    },
    options: (c.options ?? []).map((o) => ({ text: o.text, isCorrect: !!o.isCorrect })),
  })),
]));
console.log(`  challenge3     ${LANGS.map((l) => `${l}:${bundle.content.challenge3[l].length}`).join('  ')}`);

// --- final statements (parallel, keyed by id) -------------------------------
const stmts = await readJson('src/pages/CommunityNote/CommunityNoteStatements.json');
bundle.content.final = (stmts[DEFAULT_LANG] ?? []).map((s) => ({
  /* The engine's own id, not a slug of it. These ids ARE the answer the room
     submits to Escapp — renaming them here is how a default export came to
     send "statement-1;statement-3;…" against a solution of "1;3;6;8;9". */
  id: s.id,
  text: Object.fromEntries(LANGS
    .map((l) => [l, (stmts[l] ?? []).find((x) => x.id === s.id)?.text])
    .filter(([, v]) => v)),
  correct: !!s.correct,
  category: s.category ?? '',
}));
console.log(`  final          ${bundle.content.final.length}`);

// --- credits ----------------------------------------------------------------
bundle.content.credits = [...media.keys()].sort().map((url) => ({
  asset: url,
  source: 'Original ECHO escape room (ENDGAME project)',
  licence: '',
  attribution: '',
}));
console.log(`  credits        ${bundle.content.credits.length} referenced images`);

// --- manifest ---------------------------------------------------------------
/* The description Escapp shows on the room's page: what the room is, then the
   funding statement these rooms carry — the shape a working ECHO room uses.
   English is written here, Finnish taken verbatim from that room. Spanish and
   Serbian are left blank rather than machine translated: translations for these
   rooms come from the translation sheet, and the editor flags the gap. */
const FUNDING = {
  en: 'This activity is co-funded by the European Union and developed as part of the IGLUE project '
    + 'of the Erasmus+ programme (2024-1-ES01-KA220-HED-000256356) and the ENDGAME project of the '
    + 'Creative Europe programme (CREA) (101185763).',
  fi: 'Tämä aktiviteetti on Euroopan unionin osarahoittama, ja se on kehitetty osana Erasmus+ '
    + '-ohjelman IGLUE-projektia (2024-1-ES01-KA220-HED-000256356) ja Luova Eurooppa -ohjelman '
    + '(CREA) ENDGAME-projektia (101185763).',
};
const SUMMARY = {
  en: 'An educational escape room about artificial intelligence in social media.',
  fi: 'Opettavainen pakohuone tekoälystä sosiaalisessa mediassa.',
};
const describe = (l) => (SUMMARY[l] && FUNDING[l]) ? `<p>${SUMMARY[l]}</p>\n\n<p>${FUNDING[l]}</p>` : '';

const videoSlot = (name) => Object.fromEntries(LANGS.map((l) => [l, `${PUBLISHED}/assets/${name}_${l}.mp4`]));
bundle.manifest = {
  id: 'echo-social-media',
  title: Object.fromEntries(LANGS.map((l) => [l, locales[l]?.header?.appName ?? 'ECHO'])),
  description: Object.fromEntries(LANGS.map((l) => [l, describe(l)]).filter(([, v]) => v)),
  author: 'ENDGAME project',
  languages: LANGS,
  defaultLanguage: DEFAULT_LANG,
  timer: { durationMs: 20 * 60 * 1000 },
  credentials: { username: 'echo', password: 'MintAI_mod' },
  branding: {
    appName: Object.fromEntries(LANGS.map((l) => [l, locales[l]?.header?.appName ?? 'ECHO'])),
    logo: `${PUBLISHED}/assets/echo-logo.png`,
    logoShort: `${PUBLISHED}/assets/echo-logo-short.png`,
  },
  sampling: { bots: 3, humans: 2, cases: 3 },
  video: {
    intro1: videoSlot('intro1'),
    intro2: videoSlot('intro2'),
    explainer: videoSlot('video_IA'),
    outroSuccess: videoSlot('outro_success'),
    outroFail: videoSlot('outro_fail'),
  },
  xapi: { activityIdBase: 'https://endgameproject.github.io/ECHO' },
};

// ------------------------------------------------------------------ write --
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const write = (rel, data) => {
  const f = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(data, null, 2) + '\n');
};

write('room.json', bundle.manifest);
for (const lang of LANGS) write(`locales/${lang}.json`, followCredentials(locales[lang], bundle.manifest.credentials));
for (const lang of LANGS) write(`accounts/${lang}.json`, accounts[lang]);
for (const lang of LANGS) write(`posts/${lang}.json`, posts[lang]);
for (const lang of LANGS) write(`challenge2/${lang}.json`, bundle.content.challenge2[lang]);
for (const lang of LANGS) write(`challenge3/${lang}.json`, bundle.content.challenge3[lang]);
write('posts-echo.json', bundle.content.postsEcho);
write('feed.json', bundle.content.feed);
write('hints.json', followCredentials(bundle.content.hints, bundle.manifest.credentials));
write('final.json', bundle.content.final);
write('credits.json', bundle.content.credits);

/* A hint that spells the password out goes stale the moment a teacher changes
   it — and the room then tells players a login that no longer works. The
   engine interpolates {{credentials.*}} in any room text for exactly this
   reason, so the extracted template refers to the settings rather than
   repeating their values.

   Only the password is substituted automatically: it is a distinctive string,
   whereas the username ("echo") is also the network's name and appears all
   over the copy. The editor flags a literal username instead. */
function followCredentials(value, creds) {
  if (typeof value === 'string') {
    return creds.password ? value.split(creds.password).join('{{credentials.password}}') : value;
  }
  if (Array.isArray(value)) return value.map((v) => followCredentials(v, creds));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, followCredentials(v, creds)]));
  }
  return value;
}


const bytes = fs.readdirSync(OUT, { recursive: true })
  .map((f) => path.join(OUT, f))
  .filter((f) => fs.statSync(f).isFile())
  .reduce((a, f) => a + fs.statSync(f).size, 0);

console.log(`\n✓ template written to vendor/engines/${ROOM.id}/template (${(bytes / 1024).toFixed(0)} KB)`);
console.log(`  ${media.size} images referenced at ${PUBLISHED}/assets/… rather than bundled.`);
