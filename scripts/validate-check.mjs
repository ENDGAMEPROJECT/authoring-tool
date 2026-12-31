#!/usr/bin/env node
/**
 * Validate has one job: a teacher must not be able to export a room that
 * cannot be played. A classroom QA pass found it saying "0 to fix" over a room
 * with no title, no clock and no password, and refusing to export over a
 * checkbox nobody had touched.
 *
 * Each case below is a room edited the way that report says a teacher edited
 * one. The test is not the wording of the message — it is that Validate says
 * something at all, and stays quiet when the room is fine.
 *
 * Needs the vendored schemas: `npm run vendor` (CI does this before building).
 *
 * Run: npm run check:validate
 */
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { setActiveSchema, files, pathFor, isParallel } from '../src/lib/schema.js';
import { withManifestDefaults, defaultConfig, withMediaRefs } from '../src/lib/project.js';
import { mediaRef, mediaKey, freeMediaName } from '../src/lib/images.js';
import { applyCopy } from '../src/lib/teacherCopy.js';
import { validate } from '../src/lib/validate.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => JSON.parse(readFileSync(path.join(ROOT, p), 'utf8'));

/* An account row the editor's Add button could have produced: everything
   required filled in, and "This is a bot" never touched. */
const account = () => ({
  username: 'newperson', firstName: 'New', lastName: 'Person', bio: 'a bio',
  avatarURL: 'https://example.invalid/a.png', createdAt: '2026-01-01',
  stats: { followersCount: 10, followingCount: 10, postsCount: 1 },
  puzzle: {},
});

/* A phrase to reconstruct, as the editor stores one, with an edit applied to
   its words. */
const phrase = (edit) => {
  const words = [
    { correct: 'quick', percentage: 0.8, alts: ['fast', 'rapid'] },
    { correct: 'brown', percentage: 0.5, alts: ['red', 'grey'] },
    { correct: 'fox', percentage: 0.9, alts: ['dog', 'cat'] },
  ];
  edit(words);
  return { en: [{ id: 'p1', prompt: 'Write a sentence', words }] };
};

/** [name, edit, expectation] — 'caught' means Validate must report it. */
const CASES = {
  er3: [
    /* 48: the discount code is printed on the photograph. Renaming it in the
       caption leaves the picture saying the old one. */
    ['48 · a code renamed away from the picture', (p) => {
      const inf = p.content.locales.en.rooms.influencer;
      inf.posts = JSON.parse(JSON.stringify(inf.posts).replaceAll('MIRA20', 'SCHOOL15'));
    }, 'warned', 'stock'],
    ['48 · the code as the picture shows it', (p) => {}, 'silent', 'stock'],
    /* 47: two notes reading the same word look identical to players, and the
       room still wants each on its own post. */
    ['47 · two notes with the same word', (p) => {
      p.content.locales.en.rooms.influencer.labels.gifted = 'COLLAB';
    }, 'caught', 'stock'],
    ['47 · the notes as they ship', (p) => {}, 'silent', 'stock'],
    /* 44: a placeholder nobody fills in reaches the player as {brackets}. */
    ['44 · a mistyped placeholder', (p) => {
      p.content.locales.en.rooms.ads.intro = 'Welcome {Friend}, you have {minuts} minutes';
    }, 'caught', 'stock'],
    ['44 · the placeholders the room fills in', (p) => {
      p.content.locales.en.rooms.ads.intro = 'Welcome {friend}, you have {minutes} minutes';
    }, 'silent', 'stock'],
    /* 21: the flashlight highlights the poster's letter inside the poster's
       own words. A letter that is not there lights nothing up, while the door
       still wants it. */
    ['21 · a letter that is not in the poster', (p) => {
      const posters = p.content.locales?.en?.rooms?.ads?.posters;
      if (posters?.[1]) posters[1].letter = 'Q';
    }, 'caught', 'stock'],
    ['21 · the letters as they ship', (p) => {}, 'silent', 'stock'],
    /* 24: the Ads Corridor and Persuasion Lab words are spelled by the
       letters hidden in the posters. Editing the code row changed nothing,
       and nothing said so. */
    ['24 · a code the posters do not spell', (p) => {
      const row = (p.content.codes ?? []).find((c) => c.id === 'adsCorridor');
      if (row) row.value = 'HELP';
    }, 'caught', 'stock'],
    ['24 · the word the posters spell', (p) => {
      const row = (p.content.codes ?? []).find((c) => c.id === 'adsCorridor');
      if (row) row.value = 'SAVE';
    }, 'silent', 'stock'],
    /* 3 & 38: the Data Report and the hints are text that follows this code,
       so another six digits is a playable room (the small reward picture only
       gets a warning). Fewer digits, or letters, never open the keypad. */
    ['3 · another six-digit code', (p) => {
      const row = (p.content.codes ?? []).find((c) => c.id === 'algorithmRoom');
      if (row) row.value = '111111';
    }, 'silent', 'stock'],
    ['20 · a code without six digits', (p) => {
      const row = (p.content.codes ?? []).find((c) => c.id === 'algorithmRoom');
      if (row) row.value = '1234';
    }, 'caught', 'stock'],
    ['21 · a poster with no letter', (p) => {
      p.content.locales.en.rooms.persuasion.posters[0].letter = '';
    }, 'caught', 'stock'],
    ['47 · two notes with the same label', (p) => {
      p.content.locales.en.rooms.influencer.labels.gifted = 'COLLAB';
      p.content.locales.en.rooms.influencer.labels.collab = 'Collab';
    }, 'caught', 'stock'],
    ['3 · the code the picture shows', (p) => {
      const row = (p.content.codes ?? []).find((c) => c.id === 'algorithmRoom');
      if (row) row.value = '274181';
    }, 'silent', 'stock'],
    /* 30: deleting a question on Correct answers removed only its answer.
       The question stayed in the room, unanswerable and unmarkable. */
    ['30 · an answer deleted, question left', (p) => { p.content.testItems.pop(); }, 'caught', 'stock'],
    ['30 · an answer with no question', (p) => {
      p.content.testItems.push({ slug: 'q-extra', name: 'Extra', correct: 'A', options: {} });
    }, 'caught', 'stock'],
    ['8 · the room has no title', (p) => { p.manifest.title = { en: '', es: '', fi: '', sr: '' }; }, 'caught'],
    ['8 · the room has no time limit', (p) => { p.manifest.timer.durationMs = null; }, 'caught'],
    ['25 · the clock is negative', (p) => { p.manifest.timer.durationMs = -5 * 60000; }, 'caught'],
    ['25 · the clock is zero', (p) => { p.manifest.timer.durationMs = 0; }, 'caught'],
  ],
  er2: [
    /* 18: the editor said YouTube and Vimeo links work. The room plays files
       and waits for them to end, so a link was skipped in silence. It plays
       them now, so a link is no longer wrong -- but it needs the internet,
       which an exported room on a stick does not have, and many school
       networks block these sites. That is a warning, not a refusal. */
    ['18 · a YouTube link for the intro', (p) => {
      p.manifest.video = { ...p.manifest.video, intro1: { en: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' } };
    }, 'warned'],
    ['18 · a youtu.be short link', (p) => {
      p.manifest.video = { ...p.manifest.video, intro1: { en: 'https://youtu.be/dQw4w9WgXcQ' } };
    }, 'warned'],
    ['18 · a Vimeo link for the explainer', (p) => {
      p.manifest.video = { ...p.manifest.video, explainer: { en: 'https://vimeo.com/76979871' } };
    }, 'warned'],
    ['18 · an mp4 the room can play', (p) => {
      p.manifest.video = { ...p.manifest.video, intro1: { en: 'media/intro1-en.mp4' } };
    }, 'quiet about the box'],
    /* 23: a username is part of that account's web address. A slash opened
       an error page; # or ? hid the account, and with it the answer buttons
       players needed. */
    ['23 · a slash in a username', (p) => {
      p.content.accounts = Object.fromEntries((p.manifest.languages ?? []).map((l) => {
        const row = account(); row.username = 'class/3b'; return [l, [row]];
      }));
    }, 'caught'],
    ['23 · an ordinary username', (p) => {
      p.content.accounts = Object.fromEntries((p.manifest.languages ?? []).map((l) => {
        const row = account(); row.username = 'class_3b'; return [l, [row]];
      }));
    }, 'quiet about the box'],
    ['8 · the room has no title', (p) => { p.manifest.title = { en: '', es: '', fi: '', sr: '' }; }, 'caught'],
    ['8 · the room has no time limit', (p) => { p.manifest.timer.durationMs = null; }, 'caught'],
    ['8 · the login password is blank', (p) => { p.manifest.credentials.password = ''; }, 'caught'],
    ['25 · the clock is negative', (p) => { p.manifest.timer.durationMs = -5 * 60000; }, 'caught'],
    ['25 · half an account', (p) => { p.manifest.sampling.bots = 1.5; }, 'caught'],
    ['25 · no bots at all', (p) => { p.manifest.sampling.bots = 0; }, 'caught'],
    ['31 · "This is a bot" never touched', (p) => {
      p.content.accounts = Object.fromEntries((p.manifest.languages ?? []).map((l) => [l, [account()]]));
    }, 'quiet about the box'],
    /* 26: the parts of a phrase to reconstruct are fields inside a list, which
       nothing used to look at. A blank right word leaves a gap no answer
       fills; a likelihood outside 0–1 is not a probability; the same wrong
       option twice is one choice shown twice. */
    ['26 · a right word is blank', (p) => { p.content.challenge2 = phrase((w) => { w[0].correct = ''; }); }, 'caught'],
    ['26 · a likelihood above 1', (p) => { p.content.challenge2 = phrase((w) => { w[0].percentage = 7; }); }, 'caught'],
    ['26 · the same wrong option twice', (p) => { p.content.challenge2 = phrase((w) => { w[0].alts = ['cat', 'CAT']; }); }, 'caught'],
    ['26 · the right word among the wrong ones', (p) => { p.content.challenge2 = phrase((w) => { w[0].alts = ['Quick', 'cat']; }); }, 'caught'],
    ['44 · a mistyped login placeholder', (p) => { p.content.locales.en.messagesApp.messages.missionBrief.content = 'Log in as {{credentials.user}}'; }, 'caught', 'stock'],
    ['26 · a blank wrong option', (p) => { p.content.challenge2 = phrase((w) => { w[0].alts = ['cat', '  ']; }); }, 'caught'],
    /* 22: Escapp grades against answers written at export. An answer the
       editor cannot derive used to export blank, and every correct player
       answer was then marked wrong. */
    ['22 · Escapp, with sampling it ignores', (p) => {
      p.config = { ...(p.config ?? {}), platform: 'escapp' };
      p.manifest.sampling = { ...p.manifest.sampling, bots: 3, humans: 1 };
    }, 'caught', 'stock'],
    ['22 · Escapp, with the sampling it uses', (p) => {
      p.config = { ...(p.config ?? {}), platform: 'escapp' };
      p.manifest.sampling = { ...p.manifest.sampling, bots: 3, humans: 2 };
    }, 'silent', 'stock'],
  ],
};

/**
 * The room as it ships, loaded the way the editor loads it. A teacher who
 * changes nothing must see "0 to fix": every false alarm here is one more
 * reason to stop reading the panel, and then the real ones go unread too.
 */
function stockRoom(room, manifest) {
  const content = {};
  const langs = manifest.languages ?? [];
  const load = (rel) => {
    const p = path.join(ROOT, `vendor/engines/${room}/template/${rel}`);
    return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
  };
  for (const f of files) {
    /* The same test the editor's own loader applies: a path with {lang} in it
       is one file per language, whatever the file's layout says. Reading it
       any other way leaves the dictionary where no rule can find it. */
    if (f.path.includes('{lang}')) {
      const per = {};
      for (const l of langs) { const d = load(pathFor(f, l)); if (d) per[l] = d; }
      if (Object.keys(per).length) content[f.id] = per;
    } else {
      const d = load(f.path);
      if (d) content[f.id] = d;
    }
  }
  return withManifestDefaults({ manifest: structuredClone(manifest), content, media: {}, config: defaultConfig() });
}

const problems = [];
for (const [room, cases] of Object.entries(CASES)) {
  const schemaPath = `vendor/engines/${room}/content-schema.json`;
  if (!existsSync(path.join(ROOT, schemaPath))) {
    console.log(`  ${room}: no schema vendored — skipped (run \`npm run vendor\`)`);
    continue;
  }
  setActiveSchema(room, applyCopy(room, read(schemaPath)));
  const template = read(`vendor/engines/${room}/template/room.json`);
  const fresh = () => ({ manifest: structuredClone(template), content: {}, media: {} });

  /* Nothing changed, nothing to fix. */
  const stock = validate(stockRoom(room, template), stockRoom(room, template)).filter((i) => i.severity !== 'warning');
  if (stock.length) {
    problems.push(`${room} · the room as it ships reports ${stock.length} error(s), first: ${stock[0].where}: ${stock[0].message}`);
  } else {
    console.log(`  ${room} · the room as it ships\n      → 0 to fix`);
  }

  /* The template's content files are loaded separately by the editor, so the
     untouched project reports things this test is not about. Only what an
     edit ADDS counts. */
  const key = (i) => `${i.severity}|${i.where}|${i.message}`;
  const baseline = new Set(validate(fresh()).map(key));

  for (const [name, edit, expect, base] of cases) {
    /* Most cases only need a manifest; the ones about answers need the room's
       actual content, or they trip over puzzles this test is not about. */
    const project = base === 'stock' ? stockRoom(room, template) : fresh();
    const before = base === 'stock' ? new Set(validate(project).map(key)) : baseline;
    edit(project);
    /* The original room, so a placeholder can be judged by whether the
       teacher added it. The editor passes the same thing. */
    const added = validate(project, base === 'stock' ? stockRoom(room, template) : fresh())
      .filter((i) => !before.has(key(i)));
    if (expect === 'caught' || expect === 'warned') {
      /* 'caught' must block the export; 'warned' only has to be said — some
         things are a teacher's call, like a caption that no longer matches a
         photograph nobody can repaint. */
      const first = expect === 'warned'
        ? added[0]
        : added.find((i) => i.severity !== 'warning');
      if (!first) problems.push(`${room} · ${name} — Validate says nothing`);
      else console.log(`  ${room} · ${name}\n      → [${first.severity}] ${first.where}: ${first.message}`);
    } else if (expect === 'silent') {
      const errors = added.filter((i) => i.severity !== 'warning');
      if (errors.length) problems.push(`${room} · ${name} — reports "${errors[0].message.slice(0, 70)}"`);
      else console.log(`  ${room} · ${name}\n      → nothing to fix`);
    } else {
      /* 31: the only complaint allowed here is the real one (too few bots),
         never that an untouched box is "empty". */
      const spurious = added.filter((i) => /is empty/.test(i.message) && /bot/i.test(i.message));
      if (spurious.length) problems.push(`${room} · ${name} — blocked by "${spurious[0].message}"`);
      else console.log(`  ${room} · ${name}\n      → not treated as unanswered`);
    }
  }
}

/* ---- pictures a teacher uploads ----
   An upload is recorded in the content and written into the bundle, and the
   two have to agree: the engine resolves "media/x.webp" against the bundle
   and anything else against the page, where the file is not. A classroom pass
   found logos and avatars broken in the game but fine in the editor. */
{
  const ref = mediaRef('logo.webp');
  if (ref !== 'media/logo.webp') problems.push(`an upload is recorded as "${ref}", which the game resolves against the page`);
  if (mediaKey('media/logo.webp') !== 'logo.webp' || mediaKey('logo.webp') !== 'logo.webp') {
    problems.push('the media store no longer finds a file by both spellings');
  }
  /* Two teachers' photo.png are two pictures. */
  const taken = { 'photo.webp': 1 };
  const second = freeMediaName('photo.webp', taken);
  if (second === 'photo.webp') problems.push('a second upload with the same file name still overwrites the first');
  else console.log(`  uploads · a second photo.webp\n      → kept as ${second}`);

  /* A room saved before this was fixed heals when it is opened. */
  const old = { manifest: { branding: { logo: 'logo.webp' } }, content: {}, media: { 'logo.webp': 'blob' } };
  const healed = withMediaRefs(old);
  if (healed.manifest.branding.logo !== 'media/logo.webp') {
    problems.push(`an old project still points at "${healed.manifest.branding.logo}" after opening`);
  } else {
    console.log('  uploads · a project saved with the old reference\n      → repointed at media/logo.webp on open');
  }
}

if (problems.length) {
  console.error(`\n✗ ${problems.length} case(s) Validate no longer handles:\n`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log('\n✅ Validate catches every room a teacher could break this way, and holds its tongue otherwise.');
