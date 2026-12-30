/**
 * Export a distributable room.
 *
 * Two targets, one content bundle:
 *   standalone — engine + content/, drop it on any static host
 *   escapp     — the same plus the Escapp client and its config
 *
 * The engine is never built here. It is a pre-built artifact vendored from the
 * ER2 repo (`npm run sync-engine`), which is why this tool needs no backend and
 * no Node at export time.
 */
import JSZip from 'jszip';
import { schema, files, pathFor, visibleFields, get, activeRoomId } from './schema.js';
import { engineUrl, roomById } from './rooms.js';
import { escappSolutions } from './escappSolutions.js';
import { escapeRoomJson, webappZipPrefix, attachmentZipPath, importTxt, makeFileId } from './escappRoom.js';

/**
 * Load the vendored engine build lazily — it is several MB, so it is fetched
 * only when someone actually exports.
 */
/**
 * Each platform ships its own engine around the same content bundle. For ECHO
 * the Escapp build is a different application entirely: Escapp owns identity,
 * the timer and puzzle verification there, and it carries no xAPI at all.
 */
async function loadEngineZip(target) {
  const url = engineUrl(activeRoomId, target);
  if (!url) {
    throw new Error(
      `No ${target} engine vendored for "${activeRoomId}". Run \`npm run sync-engine -- --room ${activeRoomId}\`.`
    );
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not read the ${target} engine build.`);
  return JSZip.loadAsync(await res.arrayBuffer());
}

export async function exportRoom(project, { target = 'standalone', onProgress = () => {} } = {}) {
  const zip = new JSZip();
  const langs = project.manifest.languages ?? ['en'];

  // 0. Where the app lives in the archive.
  //    standalone: at the root, so the ZIP is the site.
  //    escapp:     inside the web app asset folder of a full escape room,
  //                because the ZIP is an escape room, not a site.
  const escapp = target === 'escapp';
  const appFileId = escapp ? makeFileId() : null;
  const appRoot = escapp ? zip.folder(webappZipPrefix(appFileId)) : zip;

  /* Exporting takes a few seconds — several megabytes of app to read, unpack
     and compress again — so it says where it has got to rather than leaving
     the page looking stuck. */
  onProgress({ stage: 'Reading the app…' });
  const engine = await loadEngineZip(target);
  await Promise.all(
    Object.values(engine.files)
      .filter((e) => !e.dir)
      .map(async (e) => appRoot.file(e.name, await e.async('uint8array')))
  );

  onProgress({ stage: 'Adding your content…' });

  // 1. Content bundle, under content/ so the engine can fetch it at runtime.
  for (const [path, data] of contentFiles(project)) appRoot.file(path, data);

  // 2. Deployment config — standalone only. An Escapp room is configured by
  //    Escapp: the server injects window.ESCAPP_APP_SETTINGS (endpoint and
  //    locale) when it serves the app, the app declares its own linked puzzle
  //    ids, and Escapp records all progress, so there is nothing to write.
  if (target !== 'escapp') {
    zip.file('config.json', JSON.stringify(configFor(project, target), null, 2));
    zip.file('config.example.json', JSON.stringify(exampleConfig(), null, 2));

    // SPA host rules, so the zip works on Netlify and GitHub Pages unchanged.
    zip.file('_redirects', '/*  /index.html  200\n');
  }

  // 3. For Escapp, the room definition itself: puzzles, their solutions and
  //    their hints, so an import needs no manual setup.
  if (escapp) {
    const solutions = escappSolutions(project);
    const appName = String(project.manifest.id || 'ECHO');

    // Room thumbnail for Escapp's listing.
    const thumb = await loadThumbnail();
    const thumbnailName = thumb ? `${appFileId}.png` : null;
    if (thumb) zip.file(attachmentZipPath(thumbnailName), thumb);

    zip.file('escape-room.json',
      JSON.stringify(escapeRoomJson(project, solutions, { fileId: appFileId, appName, thumbnailName }), null, 2));
    zip.file('README.txt', importTxt(project, solutions, appFileId));
  } else {
    zip.file('README.txt', readmeTxt(project, target));
  }

  // 4. Credits page from the provenance recorded per asset.
  appRoot.file('credits.html', creditsHtml(project));

  onProgress({ stage: 'Compressing…', percent: 0 });
  return zip.generateAsync(
    { type: 'blob', compression: 'DEFLATE' },
    /* JSZip reports as it goes, which is most of the wait. */
    (meta) => onProgress({ stage: 'Compressing…', percent: meta.percent }),
  );
}

/**
 * The room's content as the engine reads it: [path, data] pairs under
 * content/. Shared by the export and the preview, so what a teacher previews
 * is exactly what they would ship.
 */
export function contentFiles(project) {
  const langs = project.manifest.languages ?? ['en'];
  const out = [['content/room.json', JSON.stringify(project.manifest, null, 2)]];
  for (const file of files) {
    const data = correctFirst(file, project.content[file.id]);
    if (data == null) continue;
    if (file.path.includes('{lang}')) {
      for (const lang of langs) {
        out.push([`content/${pathFor(file, lang)}`, JSON.stringify(data[lang] ?? [], null, 2)]);
      }
    } else {
      out.push([`content/${file.path}`, JSON.stringify(data, null, 2)]);
    }
  }
  for (const [name, blob] of Object.entries(project.media ?? {})) {
    out.push([`content/media/${name}`, blob]);
  }
  return out;
}

/** config.json for a self-hosted room: the deployment settings that apply. */
export function configFor(project, target = 'standalone') {
  const chosen = { ...project.config, platform: target };
  const config = { platform: target, engineVersion: schema.engine.minEngineVersion };
  for (const f of visibleFields(schema.deploymentConfig.fields, chosen)) {
    const v = get(chosen, f.name);
    if (v != null && v !== '') setDotted(config, f.name, v);
  }
  if (!config.xapi?.endpoint || !config.xapi?.auth) delete config.xapi;
  return config;
}

/**
 * The room's thumbnail in Escapp's listing. A room can vendor its own — ECHO
 * uses the one from its published Escapp room — otherwise the project mark
 * stands in. Vendored rather than fetched from the live instance, so an export
 * does not depend on that server being up.
 */
async function loadThumbnail() {
  const room = roomById(activeRoomId);
  const candidates = [room?.escappThumbnail, 'brand/endgame-dark.png'].filter(Boolean);
  for (const path of candidates) {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}${path}`);
      if (res.ok) return await res.arrayBuffer();
    } catch { /* try the next one */ }
  }
  return null;
}

function setDotted(obj, dotted, value) {
  const keys = dotted.split('.');
  const last = keys.pop();
  let cur = obj;
  for (const k of keys) cur = (cur[k] ??= {});
  cur[last] = value;
}

function exampleConfig() {
  const out = {};
  for (const f of schema.deploymentConfig.fields) {
    const keys = f.name.split('.');
    let cur = out;
    while (keys.length > 1) cur = (cur[keys.shift()] ??= {});
    cur[keys[0]] = f.default ?? (f.type === 'url' ? '' : f.type === 'secret' ? '' : null);
  }
  return out;
}

function creditsHtml(project) {
  const rows = (project.content.credits ?? [])
    .map((c) => `<tr><td>${esc(c.asset)}</td><td>${esc(c.source)}</td><td>${esc(c.licence)}</td><td>${esc(c.attribution)}</td></tr>`)
    .join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Media credits</title>
<style>body{font:16px/1.5 system-ui;margin:2rem auto;max-width:60rem;padding:0 1rem}
table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #ddd;padding:.5rem;text-align:left;vertical-align:top}
@media(prefers-color-scheme:dark){body{background:#111;color:#eee}td,th{border-color:#333}}</style></head>
<body><h1>Media credits</h1>
<p>Room: ${esc(localised(project.manifest.title, project.manifest.defaultLanguage))}</p>
<table><thead><tr><th>Asset</th><th>Source</th><th>Licence</th><th>Attribution</th></tr></thead>
<tbody>${rows || '<tr><td colspan="4">No credits recorded.</td></tr>'}</tbody></table>
<p><small>All accounts, posts and events in this escape room are fictional.</small></p>
</body></html>`;
}

/* The rooms differ in ways a teacher reading this file would be misled by, so
   the paragraphs that do not apply are left out rather than generalised: only
   ECHO has a router setting and video URLs, only Last Chance loads its media
   from somewhere else. */
function roomFacts(project) {
  /* What this room has, not what the whole route has: a room with three
     districts arrives at Escapp with five puzzles, and the README it ships
     should say five. */
  const puzzles = escappSolutions(project).length;
  const hasRouter = (schema.deploymentConfig?.fields ?? []).some((f) => f.name === 'router');
  const hasVideo = (schema.manifest?.fields ?? []).some((f) => f.name.startsWith('video.'));
  const mediaBase = project.manifest.media?.baseUrl ?? '';
  const room = roomById(activeRoomId);
  return { puzzles, hasRouter, hasVideo, mediaBase, published: room?.published ?? 'https://endgameproject.github.io/' };
}

function readmeTxt(project, target) {
  const { puzzles, hasRouter, hasVideo, mediaBase, published } = roomFacts(project);
  const mediaPara = mediaBase ? `
MEDIA
  The pictures, sounds and clips are NOT in this ZIP — they are hundreds of
  megabytes, so the room loads them from
    ${mediaBase}
  which is why this file is small enough to email. The room therefore needs
  internet access. To run it offline, copy that site's media folders next to
  index.html and clear "media.baseUrl" in content/room.json.
` : '';
  const videoPara = hasVideo ? `
VIDEO
  Referenced by URL, not bundled, so the room needs internet access.
  URLs are in content/room.json under "video".
` : '';
  const about = `
ABOUT
  Built with the ECHO Escape Room Editor, part of the ENDGAME project.
  Project:         https://endgameproject.github.io/
  Original room:   ${published}
  Co-funded by the European Union.
`;

  if (target === 'escapp') {
    return `${localised(project.manifest.title, project.manifest.defaultLanguage)}
Generated by the ECHO Escape Room Editor.

HOW TO USE
  Import this ZIP in Escapp as an escape room. It carries the room, its
  ${puzzles} puzzles and the app, so there is nothing to wire up by hand.

  Escapp injects the endpoint and locale when it serves the app, so there
  is nothing to configure in this bundle either.

PUZZLE SOLUTIONS
  Already set, and derived from this room's content — so if you edit the
  content afterwards, re-export rather than editing the solutions by hand.
  The editor's Deployment panel shows what each one is and where it
  comes from.

LEARNING ANALYTICS
  Handled by Escapp. There is no LRS to configure and no xAPI in this build.
${mediaPara}${videoPara}
EDITING
  Re-open this ZIP in the room editor to keep working on it.
${about}`;
  }

  const routerPara = hasRouter ? `
  If your host cannot rewrite unknown paths to index.html, set
  "router": "hash" in config.json (needed for Moodle).

  These files have to be SERVED, not opened from a disk. A browser will not
  let a page at file://... read the room's own content, so double-clicking
  index.html leaves it loading for ever. To play from a USB stick, serve the
  folder from the computer — for example, inside it:
      python3 -m http.server 8000
  then open http://localhost:8000` : '';

  return `${localised(project.manifest.title, project.manifest.defaultLanguage)}
A self-hosted escape room — PUT THESE FILES ON A WEB SERVER.
Not for Escapp: importing this file there fails, because an Escapp room
needs an escape-room.json that only the Escapp export produces.

HOW TO HOST
  Unzip onto a static web server and open it through its web address.
  The files need a web server; opening index.html directly from a disk will not work.
  Paths are relative, so a subdirectory works without reconfiguration.${routerPara}

LEARNING ANALYTICS
  Optional. Reporting is OFF unless you fill in both xapi.endpoint and
  xapi.auth in config.json. See config.example.json.
  Note: anything in config.json is visible to players. Use a write-only
  LRS key, never an administrative one.
${mediaPara}${videoPara}
EDITING
  Re-open this zip in the room editor to keep working on it.
${about}
TARGET: ${target}
`;
}

/**
 * Put each item's correct option first.
 *
 * The room shows a random sample of these cases, and Escapp holds ONE solution
 * for the puzzle — so the answer can only be constant if the correct option is
 * at the same index in every case. The app shuffles the options on screen and
 * reports the index they have in the content, so reordering here is invisible
 * to players and is what makes "0;0;0" true rather than merely assumed.
 *
 * Without it, marking a different option correct in the editor produced a room
 * that submitted "2;0;0" against a solution of "0;0;0" and could not be
 * finished. Only applied to the file a puzzle declares it derives this way.
 */
function correctFirst(file, data) {
  if (data == null) return data;
  const wants = (schema.escappPuzzles?.puzzles ?? []).some(
    (p) => p.derivedFrom === file.id && p.derivation === 'correctFirst');
  if (!wants) return data;

  const reorder = (rows) => (Array.isArray(rows) ? rows.map((row) => {
    const options = row?.options;
    if (!Array.isArray(options) || options.length < 2) return row;
    const at = options.findIndex((o) => o?.isCorrect);
    if (at <= 0) return row;
    const moved = [options[at], ...options.filter((_, i) => i !== at)];
    return { ...row, options: moved };
  }) : rows);

  if (Array.isArray(data)) return reorder(data);
  return Object.fromEntries(Object.entries(data).map(([lang, rows]) => [lang, reorder(rows)]));
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const localised = (v, lang) => (v && typeof v === 'object' ? v[lang] ?? Object.values(v)[0] : v) ?? 'Untitled room';

export { loadEngineZip };
