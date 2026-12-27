# Escape Room Editor

A browser-only authoring tool that lets a teacher build their own version of an
ENDGAME escape room and download it as a zip to self-host, or as an Escapp
escape room to import.

Part of the [ENDGAME project](https://endgameproject.github.io/).

## Pick a room first

The editor authors more than one room, and the choice comes first because
everything downstream follows from it — the schema, the navigation, the
validation rules and the engine that gets packaged:

| Room | Repo | Live | State |
|---|---|---|---|
| **ECHO** — ER2, social media | [ENDGAMEPROJECT/ECHO](https://github.com/ENDGAMEPROJECT/ECHO) | [play](https://endgameproject.github.io/ECHO/) | default content, self-host export, Escapp export |
| **Last Chance** — ER3, the physical internet | [ENDGAMEPROJECT/lastchance](https://github.com/ENDGAMEPROJECT/lastchance) | [play](https://endgameproject.github.io/lastchance/) | default content, self-host export |

Each room owns a content schema, a base template and one engine build per
platform, all vendored under `vendor/engines/<id>/` and listed in
`vendor/engines/index.json`. Nothing in the editor knows what is *in* a room:
picking one points it at a different schema.

```bash
npm run sync-engine    -- --room er3    # schema + engine builds
npm run build-template -- --room er3    # that room's default content
npm run check-engine   -- --room er3    # drift against its repo
```

The two rooms are shaped very differently, and the per-room schema absorbs it:

| | ECHO (er2) | Last Chance (er3) |
|---|---|---|
| Display text | `src/constants/langs/*.js` | one dictionary per language, generated from a translation Sheet |
| Structured content | accounts, posts, feed, cases, statements, hints as data files | almost nothing — node titles, item names, character names, hints and room copy are all *in* the dictionary |
| Puzzle answers | derived from the content (correct statements, sampling) | four literal codes in `src/game/gameData.js` (`CODES`) plus `correct` per test item in `src/game/testItems.js` |
| Timer | `StatsProvider` constant | `settings.timerMinutes` |

So Last Chance's schema is **dictionary + three small structural files**: the
puzzle codes, the pre/post-test answer key, and media credits. Everything else
under `src/game` — keypad layouts, character art boxes, the node graph,
roulette geometry — is engine structure, not something a teacher authors.

Its navigation follows the districts the way ECHO's follows the challenges:

```
DISTRICT 1 · LINK DISTRICT      Room text  4/4 languages
                                Hints      4/4 languages
CODES & ENDING                  Puzzle codes   4 entries
                                Win / lose     4/4 languages
```

No backend, no accounts, no uploads. Everything happens in the browser, which
also means nothing a teacher writes or uploads leaves their machine.

## Scope

**Content-only reskin.** The four challenges stay fixed, in order, with the
desktop + social-network framing intact. What a teacher changes is the *topic*:
accounts, posts, feed, cases, statements, briefings, hints, interface text,
branding and video URLs. Someone can build a health-misinformation room or an
elections room; they cannot invent a fifth challenge type.

This is what keeps the engine refactor small — ER2's per-challenge progress
state (`challenge1Completed` … `challengeFinalCompleted`) is left exactly as it
is.

## Decisions baked in

| | |
|---|---|
| **Customisation** | Content only — fixed challenge set and order |
| **Tool** | Browser-only SPA, with Excel import for bulk translation |
| **Images** | Bundled in the zip, always re-encoded to WebP |
| **Video** | Referenced by URL, never bundled |
| **Escapp** | Seam designed now (`platform` in `config.json`), adapter built later |
| **Learning analytics** | Optional. No LRS configured means no reporting |
| **Look and feel** | ENDGAME design tokens, taken from the project site |

### Why video is URL-only

ER2 ships 178 MB of `.mp4` across five slots × four languages. Bundling that
would make every room zip unshippable from a browser. Videos live at a URL
(direct mp4, YouTube or Vimeo — the engine already uses `react-player`), which
costs the room offline capability. That trade was made deliberately.

**Open item:** the base ECHO videos need a stable public home before the first
template is frozen, because every derived room inherits those URLs.

### Why images are always re-encoded

ER2's originals are 136 MB across 137 files, with 2–3 MB PNG avatars. Since
images *are* bundled, `src/lib/images.js` resizes and re-encodes every upload to
WebP per the profile declared in the schema (256 px avatars, 1200 px post
images). Canvas re-encoding also strips EXIF, which matters when a teacher
uploads a photo straight off a phone.

Every image field previews what it points at — a bundled WebP from the project
or the original artwork still at its published URL — tagged `bundled` or
`original`, with a dashed outline and a warning when a reference fails to load.
Avatars preview round, as they appear in the game. Previews are lazy, so a
73-row post list does not fetch 73 images at once.

It also normalises filenames. ER2 currently contains
`public/assets/posts/aarniometsä.png` — a non-ASCII name created on macOS, so
almost certainly NFD-normalised, which breaks on NFC-serving Linux hosts — and
four extensionless files (`assets/feed/Alex_image` and friends) that depend on
MIME sniffing. Neither shape gets through this tool.

### Escapp needs almost no configuration

Verified against the platform's own code rather than assumed:

- **Settings are injected, not authored.** The Escapp server injects
  `window.ESCAPP_APP_SETTINGS` (endpoint + locale) into the page when it serves
  the app. The app declares its own fixed `linkedPuzzleIds: [1,2,3,4,5]`
  (`IGLUE-project/ECHO` `src/constants/escapp.js`). So there is no endpoint,
  escape-room id or puzzle-id mapping for a teacher to fill in — an earlier
  draft of this tool asked for all three.
- **Routing is not a choice.** Escapp puzzle apps build with `base: './'` and
  keep ordinary history routing; the reference `keypad_puzzle` and the ECHO fork
  both do this. The `router` option only applies to self-hosted rooms, where
  `hash` is needed for Moodle or USB delivery, so it is hidden for Escapp.
- **No LRS.** Escapp records all progress server-side; the Escapp build of ECHO
  carries no xAPI at all.
- **The ZIP shape is the contents of `dist/`**, index.html at the root
  (`tasks/package.mjs`). That is what the editor emits for this target.

What a teacher *does* have to transfer is the **puzzle solutions**, which Escapp
grades server-side and which depend on the room's content. The editor computes
them in the Deployment panel:

| # | Puzzle | Solution | Derived from |
|---|---|---|---|
| 1 | Pre-test | `1;3;6;8;9` | statements marked correct |
| 2 | Suspicious accounts | `10010` | sampling; the Escapp build pins positions human/bot/bot/human/bot |
| 3 | AI-generated content | `AICONTENT` | fixed token |
| 4 | Incorrect uses of AI | `0;0;0` | one index per case shown; correct option is always index 0 |
| 5 | Community note | `1;3;6;8;9` | statements marked correct |

All five match the values hardcoded in the Escapp fork, computed independently
from the extracted content — which is the check that the derivation is right.

### The Escapp export is a full escape room you import

Escapp imports an entire room from a ZIP (`POST /escapeRooms/import`,
`escapeRoom_controller.import`):

```
escape-room.json             the room, its puzzles, their hints and its assets
assets/1/echo-app/           the ECHO app, index.html at its root
  index.html, assets/, content/
README.txt
```

`escape-room.json` is the Sequelize JSON of a room loaded with
`queries/escapeRoom.loadExport` — the room's own columns plus `puzzles` (each
with `hints`), `assets`, `attachment`, `subject`, `hintApp`, `scenes` and
`reusablePuzzleInstances`. Import parses it, extracts the files and hands the
object to `cloneER`.

The app travels as an **asset with `assetType: "webapp"`**. Field shapes were
checked against a real Escapp export rather than inferred, which corrected
several guesses: a webapp asset is `application/zip` with
`fileExtension: ".zip"` and a `filePath` pointing at the uploaded archive, while
its `contentPath` is `/uploads/webapps/<fileId>/index.html` — and the ZIP
carries the *extracted directory* at `assets/<assetId>/<fileId>/`.

```
escape-room.json
attachment/1/<fileId>.png                room thumbnail
assets/1/<fileId>/index.html             the app
assets/1/<fileId>/content/               the room content
```

Against that reference export the generated `escape-room.json` has no missing
keys and no type mismatches at the room, puzzle, hint or asset level. Ids are
synthetic (`1`) and rewritten by `cloneER` on import, and `fileId` mirrors
Escapp's own `<epoch>_<hex>` naming.

So a teacher gets one file, chooses *Escape rooms → Import*, and the room
arrives as a draft with everything already configured:

| # | Puzzle | Solution | Hints |
|---|---|---|---|
| 1 | Pre-test | `1;3;6;8;9` | — |
| 2 | Suspicious accounts | `10010` | 4 |
| 3 | AI-generated content | `AICONTENT` | 4 |
| 4 | Incorrect uses of AI | `0;0;0` | 4 |
| 5 | Community note | `1;3;6;8;9` | 4 |

Hints come from the room's own hint groups, so editing a hint here updates the
hint Escapp serves. A solution that cannot be derived is written **blank**
rather than guessed, and `README.txt` says which ones need filling in.

### The app goes straight into the team interface

`teamInstructions` and its siblings are **not HTML**. They are JSON arrays of
typed blocks, stored as a string — `text`, `progress`, `puzzles`, `asset`,
`scene`, `countdown` and `webapp`
(`public/ckeditor/ckeditor4/editor.js`). `webapp` embeds an app directly, with
no scene in between:

```json
[{"type":"webapp","puzzles":["0","1","2","3","4","all"],
  "payload":{"url":"/assets/1/index.html","width":"100",
             "heightIframe":"800","align":"center","ratio":"16/9"}},
 {"type":"countdown","puzzles":["0","1","2","3","4","all"],
  "payload":{"navbar":true}}]
```

`puzzles` lists the puzzle states the block is visible in, so ECHO is present
throughout, with the countdown in the navbar beside it.

This is safe across import because `cloneER` runs `remapAssetRefs` over
`description`, `indicationsInstructions`, `teamInstructions`,
`classInstructions` and `afterInstructions`, so `/assets/1/…` follows the asset
to whatever id it is given. Scenes get a different treatment
(`replaceSceneUrls`), which is why `server` can stay empty here: it is only used
to rewrite absolute URLs, and there are none.

Escapp also has a second, narrower concept — a *reusable puzzle*, a single
widget registered in its catalogue (`scripts/reusable_puzzle.js`, which
auto-detects a `form.ejs` at a bundle's root). That suits a keypad, not a room
spanning five puzzles, so this tool targets room import instead.

### Two engines, one content bundle

The Escapp target is a **different application**, not a flag:

| Target | Engine source |
|---|---|
| standalone | `ENDGAMEPROJECT/ECHO` |
| escapp | `IGLUE-project/ECHO` — the Escapp-integrated fork |

`sync-engine` vendors both (`engine.zip`, `engine-escapp.zip`) and export picks
by target. Override with `--repo` / `--escapp-repo`.

Neither repo cuts releases yet, so both come from `gh-pages`, which is built
with `VITE_BASE_PATH=/ECHO/` — see the base-path caveat below. For Escapp the
right artifact already exists upstream: the output of its `npm run package`.
Publishing that as a release asset would remove the caveat, and this script
already prefers a release asset named `engine-*.zip` when one is present.

### The platform choice drives which endpoint you see

`platform` in the Deployment panel is not just a label. Choosing **standalone**
shows the optional xAPI endpoint and credentials; choosing **escapp** hides them
and asks instead for the Escapp endpoint, escape room id, and the puzzle id each
of the four challenges submits to. Validation follows the same condition, and
export writes only the block that applies — a standalone room ships no Escapp
settings, and an Escapp room ships no LRS of its own.

This is schema-driven (`showIf` / `requiredIf` on the deployment fields), so
changing which fields belong to which platform is a schema edit, not a code
change.

### Why LRS credentials are optional and separate

`config.json` is **deployment** config, not content. It never travels with a
shared room bundle, because anything in it is readable by every player.

Reporting is off unless both `xapi.endpoint` and `xapi.auth` are present — which
is already how the engine behaves (`XAPIProvider.jsx` gates every statement on
`isConfigured`). The only ER2-side change needed is making that config *runtime*
rather than `import.meta.env` baked at build time.

If a teacher does point a room at their own LRS, the key sits in a file players
can read. Use a write-only LRS key.

## How this stays in step with ER2

The content contract belongs to **ER2**, not to this editor. Nothing here
hardcodes ER2's content shapes: every form, every validation rule and every
export path is driven by `vendor/engine/content-schema.json`.

Syncing pulls from the **GitHub repository** (`ENDGAMEPROJECT/ECHO`), not from a
local checkout, so the editor always tracks what is actually published rather
than somebody's half-finished working tree.

```bash
npm run sync-engine                       # pull from ENDGAMEPROJECT/ECHO
npm run check-engine                      # report drift, download nothing
npm run sync-engine -- --ref dev          # a different branch or tag
npm run sync-engine -- --repo owner/fork  # a fork
npm run sync-engine -- --local ../SocialMediaER2   # escape hatch: unpushed work
```

Where each piece comes from:

| Piece | Source | Why |
|---|---|---|
| `content-schema.json` | `main` | The contract |
| `template/` | `main` | The base ECHO room |
| `engine.zip` | release asset, else `gh-pages` | `dist/` is gitignored, so no build ever lands on `main` |

Only metadata is fetched for the shell: the `gh-pages` tarball is **328 MB**
because room media is committed next to the build, so the script lists the tree
through the API and downloads only the 5 shell files — 0.3 MB zipped. The
allowlist is by path, not extension, because `gh-pages` contains media files
with **no extension at all** (`assets/feed/Alex_image` and three siblings) that
an extension blocklist silently waves through.

Drift detection compares **git blob SHAs** straight from the trees API, so
`check-engine` is a single HTTP request that downloads no file contents. Twenty-
three ER2 paths are watched — the content sources plus every place that still
hardcodes something the room manifest should own — and each reports what to
re-check:

```
changed            src/pages/Admin/Admin.jsx
                   ↳ re-check: bot/human sampling -> manifest sampling.*
```

`--local` fingerprints files as git blob objects, so local and remote SHAs are
directly comparable; a clean checkout at the synced commit reports no drift.

The update path when ER2 changes: update `content/schema.json` in ER2, push,
re-run `sync-engine`, and the editor picks up the new fields. Adding a field
needs no code in this repo. A new *field type* is the only case that does — one
case in `src/components/Field.jsx`.

The repo is public, so no credentials are needed. Set `GITHUB_TOKEN` to raise
the API rate limit if you sync often.

### The gh-pages build is not drop-anywhere yet

`gh-pages` is built with `VITE_BASE_PATH=/ECHO/`, so its HTML points at absolute
`/ECHO/assets/...` paths. The sync script rewrites the markup to relative paths,
but that is only half a fix: `assetPath()` reads `import.meta.env.BASE_URL`,
which Vite inlines at build time, so bundled images still resolve under `/ECHO/`
and 404 anywhere else.

ER2 needs to publish an engine artifact built with `base: './'` — ideally a
release asset named `engine-<version>.zip`, which this script already prefers
over `gh-pages` when one exists. Until then, exported rooms only work when
hosted at `/ECHO/`.

## What ER2 needs before this is usable

This editor is ahead of the engine. ER2 must land:

**Phase 0 — content extraction, no behaviour change**
1. `ContentProvider` fetching `content/room.json` at boot, then per-language files
2. `server.jsx` seeding Mirage from fetched content instead of 10 static imports
3. `i18n.jsx` building resources from fetched locales; languages from the manifest
4. The six JSON consumers reading from context instead of importing
5. `users_*.jsx` / `posts_*.jsx` → JSON with **stable ids** (ER2 generates `uuid()` at module load today, so ids change on every reload)
6. The current room extracted to `templates/echo-social-media/`, with `content/schema.json` as the contract
7. Room media moved out of `public/assets` into the content bundle

**Phase 1 — de-hardcode + the Escapp seam**
8. Timer (`StatsProvider.jsx:5`), credentials (`SocialMediaApp.jsx:194`), sampling (`Admin.jsx:115-124`)
9. Video paths from the manifest, replacing the four filename conventions
10. `vite.config.js` → `base: './'`, plus a hash-router variant for Moodle and USB delivery
11. xAPI + Mirage passthrough config from runtime `config.json`. **Boot order matters**: Mirage patches `fetch` globally and `makeServer()` runs at module top level in `main.jsx`, so config must load *before* the server is created or xAPI requests get swallowed
12. `PlatformAdapter` introduced with only `standalone` implemented

## Per-language content is not parallel

Worth knowing before touching the schema. ER2 uses two different patterns, and
the editor treats them differently:

| | en | es | fi | sr | layout |
|---|---|---|---|---|---|
| accounts | 12 | 17 | 13 | 11 | `independent` |
| posts | 73 | 104 | 96 | 53 | `independent` |
| challenge 2 cases | 4 | 5 | 4 | 3 | `independent` |
| challenge 3 cases | 3 | 6 | 6 | 7 | `independent` |
| feed | 7 | 7 | 7 | 7 | `parallel` |
| final statements | 9 | 9 | 9 | 9 | `parallel` |
| hints | 4 | 4 | 4 | 4 | `parallel` |

`parallel` files get side-by-side translation UI and missing-translation
warnings. `independent` files are edited one language at a time and are *allowed*
to differ in length, so no translation pairing is implied.

## Navigation follows the puzzles

The sidebar is grouped by challenge rather than by file, because that is how a
teacher thinks about the room. Each challenge gathers everything that belongs to
it — its briefing, its content, its hints — and every entry carries a live count,
so a gap is visible without opening anything:

```
CHALLENGE 1 · SUSPICIOUS ACCOUNTS
  Briefing          text
  Accounts          12 / 17 / 13 / 11
  Their posts       73 / 104 / 96 / 53
  Hints             4 hints
```

The hierarchy is schema-driven (`navigation` in the content schema), so
reordering it or adding an entry is a schema edit.

Two consequences worth noting:

- **Briefings are not a separate file.** They live in the locale tree under
  `messagesApp.messages.*`, which is where ER2 actually keeps them — an earlier
  draft of this schema invented a `messages/{lang}.json` that does not exist.
  Each challenge's "Briefing" entry is a focused view on that subtree.
- **Hints are one file, shown four times.** `hints.json` is grouped by challenge,
  and each group appears under its own challenge rather than as one long list.

## The default content is the real ECHO room

`npm run build-template` reads the ER2 repository and extracts the live room into
the content bundle — the Phase 0 extraction, performed from the outside:

```
accounts       en:12  es:17  fi:13  sr:11
posts          en:73  es:104  fi:96  sr:53
challenge2     en:4   es:5   fi:4   sr:3
challenge3     en:3   es:6   fi:6   sr:7
feed 7 · hints 4×4 · final 9 · 106 referenced images
→ 315 KB
```

"Start from ECHO" opens that as an editable project, so a teacher begins with a
complete working room in four languages and rewrites it, rather than facing an
empty form. "Start blank" is still there.

Images are referenced at their published URLs on
<https://endgameproject.github.io/ECHO/> rather than downloaded — ER2's assets
are 136 MB and nobody needs a copy to start editing text. Replacing one in the
editor turns it into a bundled WebP, and validation reports how many are still
the original artwork.

The module reader shims `uuid()` and `formatDate()` so ER2's `.jsx` data modules
can be imported as plain data, and assigns **stable ids** derived from usernames
instead of the per-load UUIDs.

## Branding

The editor uses the ENDGAME design system rather than a look of its own: Space
Grotesk for display, DM Sans for body, the project's `--primary` cyan on
near-black surfaces, orange for destructive states, and 2px corners. Dark is the
default with a toggle, matching the project site.

Logos in `public/brand/` are the project's own published assets, in both the
light- and dark-background variants:

| File | Source |
|---|---|
| `endgame-{dark,light}.png` | `logos/endgame/png/logo_ENDGAME_main_*Bg.png` |
| `eu-cofunded-{white,black}.png` | `logos/EN_Co-fundedbytheEU_RGB_{WHITE,BLACK}.png` |

The EU co-funding logo appears in the editor footer and in the `README.txt` of
every exported room.

## Layout

```
vendor/engine/
  content-schema.json   the contract (owned by ER2; DRAFT until Phase 0 lands)
  engine.zip            media-free engine shell, vendored from ER2 dist
  sync-manifest.json    ER2 fingerprints for drift detection
scripts/sync-engine.mjs
scripts/build-template.mjs
src/lib/
  schema.js             schema access; the only import of the contract
  template.js           loads the vendored default ECHO room
  validate.js           declarative rule engine — rules live in the schema
  images.js             resize / WebP / EXIF strip / filename normalisation
  project.js            .room.zip save + load (export is re-importable)
  exportRoom.js         engine shell + content → distributable zip
  xlsx.js               ER2 workbook import (sheet map complete, transforms partial)
src/components/
  Field.jsx             one control per schema field type
  Brand.jsx             ENDGAME + EU logos, live-room link
  ValidationPanel.jsx
public/brand/           project logos (light and dark variants)
```

## Status

Scaffold. `npm run build` passes and `sync-engine` / `check-engine` are working
against the real ER2 checkout. Not yet done:

- **Live preview.** The strongest reason to load content at runtime: run the
  engine in an iframe fed by a service worker serving the in-memory project, so
  a teacher plays their actual room while editing.
- **xlsx transforms.** `SHEET_MAP` and the generic reader are in place; the
  per-sheet field mapping still has to be ported from ER2's
  `scripts/download_from_excel.mjs`, including its embedded-image extraction.
- **Export round-trip not yet exercised in a browser.**
- **Completability smoke run** — a headless playthrough asserting the room can
  actually be finished.

## Develop

```bash
npm install
npm run sync-engine      # schema + engine shell
npm run build-template   # the default ECHO room
npm run dev
```

## Licence

| | Covers | Licence |
|---|---|---|
| **This editor** | `src/`, `scripts/`, `public/`, the build config | [EUPL-1.2](LICENSE) — the European Union Public Licence |
| **The rooms it vendors** | everything under `vendor/engines/` — each room's schema, template content and built engine | that room's own licence: code under EUPL-1.2, content under CC BY-NC-SA 4.0 |
| **A room a teacher exports** | the content they wrote, and the room it started from | as above — the export ships the room's credits, and `README.txt` says so |

**EUPL-1.2** for the editor: it is the EU's own licence, OSI-approved, published
in all 24 official languages with every version equally authentic, and it
carries a compatibility clause so EUPL code can be combined with GPL, AGPL,
MPL, EPL and CC BY-SA work. The same licence the rooms use
([ECHO](https://github.com/ENDGAMEPROJECT/ECHO),
[Last Chance](https://github.com/ENDGAMEPROJECT/lastchance),
[Last Chance for Escapp](https://github.com/ENDGAMEPROJECT/lastchance-escapp)),
so nothing here needs a second answer.

Nothing under `vendor/` is this repository's to relicense: it is fetched or
built from the room repositories by `npm run sync-engine`, and keeps the terms
they publish it under.

> ENDGAME escape room editor, by the ENDGAME project, licensed under EUPL-1.2.
