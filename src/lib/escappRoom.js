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

const localised = (v, lang) => (v && typeof v === 'object' ? v[lang] ?? Object.values(v)[0] : v) ?? '';

/** Escapp puzzle n <- our hint group. Puzzle 1 is the pre-test, which has none. */
const HINT_GROUP_FOR_PUZZLE = { 2: '1', 3: '2', 4: '3', 5: '4' };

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
  const lang = project.manifest.defaultLanguage ?? 'en';
  const title = localised(project.manifest.title, lang) || 'ECHO';
  const description = localised(project.manifest.description, lang)
    || 'An ECHO social-media escape room about disinformation and AI.';
  const durationMinutes = Math.max(1, Math.round((project.manifest.timer?.durationMs ?? 1200000) / 60000));
  const now = new Date().toISOString();

  const appUrl = `/assets/${WEBAPP_ASSET_ID}/index.html`;

  const puzzles = solutions.map((s, i) => {
    const group = HINT_GROUP_FOR_PUZZLE[s.id];
    const hints = group ? (project.content.hints?.[group] ?? []) : [];
    return {
      id: s.id,
      title: s.title,
      // An uncomputable solution is left blank on purpose: better an obviously
      // empty field in Escapp's editor than a wrong answer that fails silently.
      sol: s.value ?? '',
      validator: 'exact',
      order: i,
      correct: '',
      fail: '',
      expectedDuration: '',
      automatic: true,
      score: 0,
      createdAt: now,
      updatedAt: now,
      escapeRoomId: ER_ID,
      sceneId: null,
      hints: hints.map((h, n) => ({
        id: s.id * 100 + n,
        content: localised(h.clue, lang),
        order: n,
        category: localised(h.context, lang).slice(0, 255) || 'General',
        createdAt: now,
        updatedAt: now,
        puzzleId: s.id,
      })),
    };
  });

  return {
    id: ER_ID,
    title,
    duration: durationMinutes,
    description,
    hintInterval: 2,
    teamSize: 5,
    minTeamSize: 1,
    scope: 'private',
    invitation: null,
    teamAppearance: 'solar',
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
    teamInstructions: teamInterface(appUrl, puzzles.length),
    indicationsInstructions: textBlocks(
      `<p>${escapeHtml(description)}</p>`
    ),
    afterInstructions: textBlocks(''),
    supportLink: '',
    scoreParticipation: 100,
    automaticAttendance: 'participant',
    hintLimit: null,
    hintSuccess: 0,
    hintFailed: 0,
    automatedHints: 'NO_AUTOMATED_HINTS',
    forceLang: null,
    lang,
    status: 'draft',
    license: '',
    field: '',
    level: '',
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
    subjects: [],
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
function teamInterface(appUrl, puzzleCount) {
  // Visible in every puzzle state, plus "all" (after the last puzzle).
  const everywhere = [...Array(puzzleCount).keys()].map(String).concat('all');

  return JSON.stringify([
    {
      type: 'webapp',
      puzzles: everywhere,
      payload: {
        url: appUrl,
        width: '100',
        heightIframe: '800',
        align: 'center',
        ratio: '16/9',
      },
    },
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

const escapeHtml = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function importTxt(project, solutions, fileId) {
  const lang = project.manifest.defaultLanguage ?? 'en';
  const rows = solutions.map((s) => `    ${s.id}. ${s.title.padEnd(38)} ${s.value || '(blank — read it off a playthrough)'}`);
  const blanks = solutions.filter((s) => !s.value);

  return `${localised(project.manifest.title, lang) || 'ECHO'}
A complete Escapp escape room, generated by the ECHO Escape Room Editor.

HOW TO IMPORT
  In Escapp: Escape rooms -> Import, and choose this ZIP.

  The room arrives as a draft with its ${solutions.length} puzzles, their
  solutions and their hints already configured, and the ECHO app attached
  as a web app asset. No manual puzzle creation.

WHAT IS INSIDE
  escape-room.json            the room, its puzzles, hints and assets
  assets/1/${fileId}/
                              the ECHO app, index.html at its root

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

VIDEO
  Referenced by URL, not bundled, so the room needs internet access.
  URLs are in content/room.json inside the app folder, under "video".

EDITING
  Re-open this ZIP in the ECHO Escape Room Editor to keep working on it.

ABOUT
  Part of the ENDGAME project.
  Project:       https://endgameproject.github.io/
  Original room: https://endgameproject.github.io/ECHO/
  Co-funded by the European Union.
`;
}
