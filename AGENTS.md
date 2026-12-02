# Agent handoff

Practical notes for an AI agent (or new dev) picking up this repo. Read `README.md`
first for what the tool does; this file is about **how to work here without breaking
things**.

## What this is

A browser-only authoring tool for the ENDGAME escape rooms (ECHO / ER2 and
Last Chance / ER3). Teachers edit a room's content and export it either as a
self-hostable ZIP or as an Escapp escape room to import. No backend, no accounts,
nothing uploaded.

## Standing constraints (do NOT violate)

These are hard rules from the repo owner, the same ones that govern the room
repositories. Breaking them is worse than not finishing a task.

1. **Commits use the owner's name ONLY.** Author is `Sonsoles López Pernas`.
   **Never** add a `Co-Authored-By:` trailer or any other attribution, in commit
   messages or pull request descriptions.
2. **Only commit/push when explicitly asked.** Then keep commits scoped and
   messages factual.
3. **No new npm dependencies and no system-level installs.** `npm install` into
   this project's `./node_modules` is fine. The runtime set is deliberately tiny:
   react, react-dom, jszip, exceljs.
4. **Stay inside the project directory**, except for *reading* the room repos the
   build scripts point at.

## Commands

```bash
npm run dev                             # dev server
npm run build                           # production build — run after any change
npm run sync-engine    -- --room er2    # schema + engine builds from the room's repo
npm run build-template -- --room er2    # that room's default content
npm run check-engine   -- --room er2    # drift against the room's repo
```

`npm run build` is the only check there is; there are no tests. Run it before
saying a change works.

## Architecture in 30 seconds

- **Nothing here hardcodes a room's content shapes.** Every form, validation rule
  and export path is generated from the selected room's `content-schema.json`.
  Adding a field to a room means re-syncing, not editing this repo.
- `vendor/engines/index.json` lists the rooms; `vendor/engines/<id>/` holds that
  room's schema, base template and one engine build per platform.
- `src/lib/schema.js` exports `schema` and `files` as **live `let` bindings** set by
  `setActiveSchema()` when a room is picked. Nothing may read them at module scope.
- `src/lib/rooms.js` is the registry and the only place that globs vendored files.
- `src/lib/validate.js` interprets rule kinds; *which* rules apply lives in the schema.
- `src/components/Field.jsx` is the only file that knows concrete field types — adding
  a new **type** is the one change a new schema can force here.
- `src/lib/escappRoom.js` builds a full Escapp escape room (`escape-room.json` plus the
  app as a `webapp` asset). Field shapes there were taken from a real Escapp export,
  not inferred — do not "tidy" them without checking one.

## Gotchas

- **Vendored artifacts are gitignored.** A fresh clone has no engines or templates
  until `sync-engine` and `build-template` run; both need network access.
- **The schema is owned by the room repo**, not by this one. `vendor/engines/*/content-schema.json`
  is a vendored copy; the drafts are marked as such and are replaced the moment a room
  publishes `content/schema.json`.
- **Escapp instruction fields are JSON, not HTML.** `teamInstructions` and its siblings
  are arrays of typed blocks stored as a string.
- **Image fields may hold a URL**, not just a bundled filename: a template references
  the published room's artwork until a teacher replaces it.
