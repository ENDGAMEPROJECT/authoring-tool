/**
 * A full Escapp escape room, ready to import.
 *
 * Escapp imports a whole room from a ZIP (POST /escapeRooms/import):
 *   escape-room.json             at the root
 *   assets/<assetId>/<fileId>/…  a webapp asset's directory
 *   assets/<assetId>/<fileId>    a single-file asset
 *   attachment/<id>/<filename>   the room thumbnail
 *
 * Field shapes below are taken from a real Escapp export (escape-room-783),
 * not inferred: a webapp asset is `application/zip` with `fileExtension: ".zip"`,
 * a `filePath` pointing at the uploaded archive and a `contentPath` under
 * /uploads/webapps/<fileId>/index.html, while the ZIP carries the *extracted*
 * directory at assets/<assetId>/<fileId>/.
 */

import { schema, activeRoomId } from './schema.js';
import { roomById } from './rooms.js';

const localised = (v, lang) => (v && typeof v === 'object' ? v[lang] ?? Object.values(v)[0] : v) ?? '';

const ER_ID = 1;
const ATTACHMENT_ID = 1;
const AUTHOR_ID = 0;
const WEBAPP_ASSET_ID = 1;

/** Escapp names uploads `<epoch>_<hex>`; mirroring that keeps paths familiar. */
export function makeFileId() {
  const hex = Array.from({ length: 20 }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, '0')).join('');
  return `${Date.now()}_${hex}`;
}

export const webappZipPrefix = (fileId) => `assets/${WEBAPP_ASSET_ID}/${fileId}`;
export const attachmentZipPath = (name) => `attachment/${ATTACHMENT_ID}/${name}`;

export function escapeRoomJson(project, solutions, { fileId, appName = 'ECHO', thumbnailName = null } = {}) {
  /* Escapp validates these three against fixed lists (isIn in models/escapeRoom.js),
     so an empty string is rejected outright — the import fails with
     "Validation isIn on license failed" and the room never arrives. They come
     from the deployment settings, with valid defaults behind them. */
  const esc = project.config?.escapp ?? {};
  // Fixed for the project's rooms — not a teacher's choice, so it is not read
  // from the deployment settings at all.
  const license = fixedLicense();
  const level = esc.level || 'secondary';
  const field = esc.field || '06';
  const lang = project.manifest.defaultLanguage ?? 'en';
  const title = localised(project.manifest.title, lang) || 'ECHO';
  const raw = localised(project.manifest.description, lang)
    || 'An educational escape room about artificial intelligence in social media.';
  // Escapp renders the description as HTML.
  const description = /^\s*</.test(raw) ? raw : `<p>${escapeHtml(raw)}</p>`;
  const durationMinutes = Math.max(1, Math.round((project.manifest.timer?.durationMs ?? 1200000) / 60000));
  const now = new Date().toISOString();

  const appUrl = `/assets/${WEBAPP_ASSET_ID}/index.html`;

  const puzzles = solutions.map((s, i) => ({
    id: s.id,
    title: s.title,
    // An uncomputable solution is left blank on purpose: better an obviously
    // empty field in Escapp's editor than a wrong answer that fails silently.
    sol: s.value ?? '',
    // Per puzzle: the pre-test is a permissive regex so it never blocks the
    // room, the rest are exact.
    validator: s.validator ?? 'exact',
    order: i,
    correct: '',
    fail: '',
    expectedDuration: '',
    automatic: true,
    score: s.score ?? 0,
    createdAt: now,
    updatedAt: now,
    escapeRoomId: ER_ID,
    sceneId: null,
    /* No hints here on purpose. The app carries its own Hints panel, so
       Escapp-side hints would duplicate it — which is why a working ECHO room
       on Escapp has none. */
    hints: [],
  }));

  return {
    id: ER_ID,
    title,
    duration: durationMinutes,
    description,
    hintInterval: null,
    teamSize: 1,
    minTeamSize: 1,
    scope: 'public',
    invitation: null,
    teamAppearance: 'pulse',
    classAppearance: 'litera',
    survey: null,
    pretest: null,
    posttest: null,
    numQuestions: 0,
    numRight: 0,
    feedback: false,
    allowCustomHints: false,
    forbiddenLateSubmissions: false,
    classInstructions: textBlocks(''),
    // The app is embedded directly in the team interface, not behind a scene.
    teamInstructions: teamInterface(appUrl, puzzles.length, esc.locale),
    // Already HTML — escaping it put literal <p> on the page.
    indicationsInstructions: textBlocks(description),
    afterInstructions: textBlocks(''),
    supportLink: '',
    scoreParticipation: 50,
    automaticAttendance: 'participant',
    hintLimit: 0,
    hintSuccess: null,
    hintFailed: null,
    automatedHints: 'NO_AUTOMATED_HINTS',
    forceLang: null,
    lang,
    status: 'draft',
    license,
    field,
    level,
    format: 'online',
    publishedOnce: false,
    allowGuests: true,
    instructions: null,
    hybridInstructions: null,
    verified: false,
    verified_at: null,
    isLastVersionVerified: false,
    isAccessibleToAllUsers: false,
    isPubliclyAccessible: false,
    isNetworkAccessible: false,
    allowUserToResetTeamProgress: false,
    createdAt: now,
    updatedAt: now,
    authorId: AUTHOR_ID,

    puzzles,

    // Room thumbnail, archived at attachment/<id>/<public_id>.
    attachment: thumbnailName
      ? {
        id: ATTACHMENT_ID,
        public_id: thumbnailName,
        url: `/uploads/thumbnails/${thumbnailName}`,
        filename: thumbnailName,
        mime: 'image/png',
        createdAt: now,
        updatedAt: now,
        escapeRoomId: ER_ID,
      }
      : null,
    subjects: (esc.subjects ?? 'artificial intelligence, social media, media literacy')
      .split(',').map((x) => x.trim()).filter(Boolean).map((subject) => ({ subject })),
    hintApp: null,
    reusablePuzzleInstances: [],

    // The app itself: an extracted directory in the ZIP, described here the way
    // Escapp describes an uploaded webapp archive.
    assets: [{
      id: WEBAPP_ASSET_ID,
      assetType: 'webapp',
      mimetype: 'application/zip',
      fileId,
      filePath: `/uploads/${fileId}.zip`,
      fileExtension: '.zip',
      filename: appName,
      contentPath: `/uploads/webapps/${fileId}/index.html`,
      url: appUrl,
      config: null,
      createdAt: now,
      updatedAt: now,
      escapeRoomId: ER_ID,
      userId: AUTHOR_ID,
    }],

    scenes: [],

    // Left empty: import only rewrites URLs when this is a non-empty host.
    server: '',
  };
}

/**
 * The team interface is not HTML: it is a JSON array of typed blocks, stored as
 * a string. `webapp` is a first-class block type (public/ckeditor/ckeditor4/
 * editor.js), and `cloneER` runs remapAssetRefs over teamInstructions on
 * import, so an /assets/<id>/ reference survives the id being reassigned.
 */
function teamInterface(appUrl, puzzleCount, locale) {
  // Visible in every puzzle state, plus "all" (after the last puzzle).
  const everywhere = [...Array(puzzleCount).keys()].map(String).concat('all');

  /* The team view frames the app in a normal content column, which leaves a
     full-screen game letterboxed in a strip. The working ECHO room fixes this
     with a style block beside the embed; same idea here, allowing for Escapp's
     own navbar. */
  const fullBleed = {
    type: 'text',
    puzzles: everywhere,
    payload: {
      text: '<style type="text/css">\n'
        + '.webappfull-block, .reusable-puzzle-block { width: 100% !important; height: auto !important; }\n'
        + 'iframe {\n'
        + '  width: 100vw !important;\n'
        + '  max-width: 100vw !important;\n'
        + '  position: fixed !important;\n'
        + '  left: 0 !important;\n'
        + '  right: 0 !important;\n'
        + '  top: 76px !important;\n'
        + '  bottom: 0 !important;\n'
        + '  height: calc(100vh - 76px) !important;\n'
        + '  aspect-ratio: auto !important;\n'
        + '  border: 0 !important;\n'
        + '}\n</style>\n',
    },
  };

  return JSON.stringify([
    {
      type: 'webapp',
      puzzles: everywhere,
      payload: {
        // A pinned locale is passed to the app the same way the published
        // ECHO room does it: on the query string of the embedded URL.
        url: locale ? `${appUrl}?locale=${encodeURIComponent(locale)}` : appUrl,
        width: '100',
        heightIframe: '800',
        align: 'center',
        ratio: '16/9',
      },
    },
    fullBleed,
    {
      type: 'countdown',
      puzzles: everywhere,
      payload: { navbar: true },
    },
  ]);
}

/** The other instruction fields use the same block format. */
const textBlocks = (html) =>
  JSON.stringify(html ? [{ type: 'text', puzzles: ['all'], payload: { text: html } }] : []);

const fixedLicense = () =>
  schema?.deploymentConfig?.fixed?.['escapp.license'] ?? 'CC BY-NC-SA';

const escapeHtml = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function importTxt(project, solutions, fileId) {
  const lang = project.manifest.defaultLanguage ?? 'en';
  const rows = solutions.map((s) => `    ${s.id}. ${s.title.padEnd(38)} ${s.value || '(blank — read it off a playthrough)'}`);
  const blanks = solutions.filter((s) => !s.value);

  /* Written per room, not per app: Last Chance has no video URLs and loads its
     media from elsewhere, ECHO does the opposite, and a README that describes
     the other room's arrangement is worse than one that says nothing. */
  const title = localised(project.manifest.title, lang) || 'the room';
  const room = roomById(activeRoomId);
  const mediaBase = project.manifest.media?.baseUrl ?? '';
  const hasVideo = (schema.manifest?.fields ?? []).some((f) => f.name.startsWith('video.'));

  return `${title}
A complete Escapp escape room — IMPORT THIS FILE INTO ESCAPP.
Not a website: it will not work if you unzip it onto a web server.

HOW TO IMPORT
  In Escapp: Escape rooms -> Import, and choose this ZIP.

  The room arrives as a draft with its ${solutions.length} puzzles and
  their solutions already configured, and the app attached as a web app
  asset. No manual puzzle creation. Hints live inside the game itself
  (in its own Hints panel), so no separate hints are configured in Escapp.

WHAT IS INSIDE
  escape-room.json            the room, its puzzles and assets
  assets/1/${fileId}/
                              the app, index.html at its root

PUZZLE SOLUTIONS
${rows.join('\n')}
${blanks.length ? `
  ${blanks.length} solution(s) could not be derived from the content and are
  imported blank. Fill them in Escapp before publishing, or the puzzle
  cannot be solved.
` : ''}
AFTER IMPORTING
  The app is reachable at /assets/1/index.html and linked from the room's
  indications step. If you prefer it inside a scene, add one in Escapp and
  point it at that URL.

LEARNING ANALYTICS
  Escapp records progress server-side. There is no LRS and no xAPI here.
${mediaBase ? `
MEDIA
  The pictures, sounds and clips are NOT in this ZIP — they are hundreds of
  megabytes, so the room loads them from
    ${mediaBase}
  The room therefore needs internet access.
` : ''}${hasVideo ? `
VIDEO
  Referenced by URL, not bundled, so the room needs internet access.
  URLs are in content/room.json inside the app folder, under "video".
` : ''}
EDITING
  Re-open this ZIP in the ECHO Escape Room Editor to keep working on it.

ABOUT
  Part of the ENDGAME project.
  Project:       https://endgameproject.github.io/
  Original room: ${room?.escappPublished ?? room?.published ?? 'https://endgameproject.github.io/'}
  Co-funded by the European Union.
`;
}
