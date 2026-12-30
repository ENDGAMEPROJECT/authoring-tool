import React, { useMemo, useState } from 'react';
import { schema, files, fileById, isParallel, get, set, visibleFields, setActiveSchema, activeRoomId } from './lib/schema.js';
import { mediaKey, freeMediaName } from './lib/images.js';
import { copyFor } from './lib/teacherCopy.js';
import { withMediaRefs, emptyProject, saveProject, loadProject, download, withManifestDefaults } from './lib/project.js';
import { loadTemplate, loadLocaleScaffold, withFixedRows, hasTemplate } from './lib/template.js';
import { loadSchema, roomById } from './lib/rooms.js';
import { seedLanguages, languagesNeedingSeed, languageName } from './lib/languages.js';
import LanguagePicker from './components/LanguagePicker.jsx';
import RoomPicker from './components/RoomPicker.jsx';
import { exportRoom } from './lib/exportRoom.js';
import { validate } from './lib/validate.js';
import Field from './components/Field.jsx';
import ValidationPanel from './components/ValidationPanel.jsx';
import BusyOverlay from './components/BusyOverlay.jsx';
import { EndgameLogo, EuCofunded, LiveRoomLink, BetaTag } from './components/Brand.jsx';
import EscappPanel from './components/EscappPanel.jsx';
import PlatformGuide from './components/PlatformGuide.jsx';
import { applyCopy } from './lib/teacherCopy.js';
import { isChanged, originalRowFinder, originalText } from './lib/original.js';
import { saveDraft, loadDraft, discardDraft, whenSaved } from './lib/drafts.js';
import { openPreview, updatePreviewContent, previewProblem } from './lib/preview.js';
import { spelledWordsFor } from './lib/escappSolutions.js';

/** The "how this works" box at the top of a sidebar page, when the room has one. */
function Intro({ itemKey }) {
  const text = schema.teacherCopy?.intros?.[itemKey];
  if (!text) return null;
  return (
    <div className="intro">
      {text.split('\n\n').map((para, i) => <p key={i}>{para}</p>)}
    </div>
  );
}

/**
 * The two exports are different things for different places — one is a site you
 * host, the other a room Escapp imports — and only the second contains
 * escape-room.json. Identical filenames made uploading the wrong one easy, and
 * Escapp's complaint ("escape-room.json not found at ZIP root") does not say
 * which mistake was made.
 */
const exportFilename = (project) => {
  const id = project.manifest.id || 'room';
  return project.config.platform === 'escapp' ? `${id}-escapp.zip` : `${id}-selfhosted.zip`;
};

/** Dark by default, like endgameproject.github.io; the choice is remembered. */
function useTheme() {
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem('er2-editor-theme') ?? 'dark'; } catch { return 'dark'; }
  });
  React.useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem('er2-editor-theme', theme); } catch { /* private window */ }
  }, [theme]);
  return [theme, () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))];
}

/** Sidebar entries come from the schema's navigation, grouped by puzzle. */
const keyOf = (item) =>
  item.panel ? `panel:${item.panel}` : `${item.file}${item.subtree ? `@${item.subtree}` : ''}${item.group ? `#${item.group}` : ''}`;

export default function App() {
  const [theme, toggleTheme] = useTheme();
  const [room, setRoom] = useState(null);
  const [project, setProject] = useState(null);
  const [selected, setSelected] = useState('panel:manifest');
  const [lang, setLang] = useState('en');
  const [issues, setIssues] = useState(null);
  const [busy, setBusy] = useState(null);
  /* 0–100 while the zip is being compressed; null when there is nothing to show. */
  const [progress, setProgress] = useState(null);
  const [seeded, setSeeded] = useState(null);
  const [blockedExport, setBlockedExport] = useState(false);

  const langs = project?.manifest?.languages ?? ['en'];

  const media = useMemo(() => ({
    /* Content may refer to a file either way round: "media/logo.webp" as it
       should, or a bare "logo.webp" from a project saved before that was
       fixed. Both name the same stored blob. */
    get: (ref) => project?.media?.[mediaKey(ref)],
    put: (name, blob) => setProject((p) => ({ ...p, media: { ...p.media, [name]: blob } })),
    /** A name that will not overwrite a picture already in this room. */
    free: (name) => freeMediaName(name, project?.media ?? {}),
  }), [project]);

  /* The room this project started from, for the "changed" dots and the
     reset buttons. Only a project that began as the original room has one:
     against a blank room, everything would count as changed. */
  const [original, setOriginal] = useState(null);
  const templateCache = React.useRef({});
  const resolveOriginal = async () => {
    if (original) return original;
    if (!room || !hasTemplate()) return null;
    if (!templateCache.current[room.id]) {
      templateCache.current[room.id] = await loadTemplate();
    }
    return templateCache.current[room.id];
  };
  /* A row to scroll to after a click in the validation list. */
  const [jump, setJump] = useState(null);

  /* Autosave. The project as it was opened is not saved again — only a real
     edit replaces the stored draft, so opening a room by mistake never
     overwrites yesterday's work. */
  const openedAs = React.useRef(null);
  const [saveState, setSaveState] = useState(null); // null | 'saving' | 'saved' | 'off'
  const [previewing, setPreviewing] = useState(false);

  React.useEffect(() => {
    if (!project || !room || project === openedAs.current) return;
    setSaveState('saving');
    const id = setTimeout(async () => {
      try { await saveDraft(room.id, project); setSaveState('saved'); }
      catch { setSaveState('off'); }
      // A preview tab that is already open shows these edits on its next reload.
      if (previewing) updatePreviewContent(project).catch(() => {});
    }, 700);
    return () => clearTimeout(id);
  }, [project, room, previewing]);

  const startPreview = async () => {
    const problem = previewProblem();
    if (problem) { alert(problem); return; }
    // Opened now, during the click, or the browser blocks it as a pop-up.
    const win = window.open('', '_blank');
    if (!win) { alert('Your browser blocked the preview tab. Allow pop-ups for this page and try again.'); return; }
    win.document.title = 'Preparing the preview…';
    win.document.body.style.cssText = 'font:16px system-ui;background:#1a112d;color:#e8e3f5;display:grid;place-items:center;height:100vh;margin:0';
    win.document.body.textContent = 'Preparing the preview…';
    try {
      await openPreview(project, win, (stage) => { win.document.body.textContent = stage; });
      setPreviewing(true);
    } catch (e) {
      win.close();
      alert(`The preview could not start. This copy of the editor may not have the game files, or this browser may not allow it. You can still export the room and open that instead.\n\n(${e.message})`);
    }
  };

  const open = (raw, startedFrom = null) => {
    /* Old projects carry bare image names, which the game cannot find. */
    const p = withMediaRefs(raw);
    openedAs.current = p;
    setSaveState(null);
    setSeeded(null);
    setProject(p);
    setOriginal(startedFrom);
    setLang(p.manifest.languages?.[0] ?? 'en');
    setSelected(schema.teacherCopy?.startHere ? 'panel:start' : 'panel:manifest');
    /* A new project starts with nothing said about the last one. */
    setSeeded(null);
    setIssues(null);
  };

  /** Open the page a validation issue points at, then scroll to its entry. */
  const goTo = (target) => {
    if (!target) return;
    if (target.panel) { setSelected(`panel:${target.panel}`); setJump({ row: null, n: Date.now() }); return; }
    const all = (schema.navigation ?? []).flatMap((g) => g.items);
    const it = all.find((i) => i.file === target.file
      && (target.subtree ? i.subtree === target.subtree : !i.subtree)
      && (target.group == null || String(i.group) === String(target.group)));
    if (!it) return;
    setSelected(keyOf(it));
    if (target.lang) setLang(target.lang);
    setJump({ row: target.row, n: Date.now() });
  };

  React.useEffect(() => {
    if (!jump) return;
    // After the page has rendered: the entry, or the top of the page.
    const id = setTimeout(() => {
      const el = jump.row != null ? document.getElementById(`entry-${jump.row}`) : document.querySelector('.panel');
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (jump.row != null) {
        el.classList.remove('flash');
        void el.offsetWidth;
        el.classList.add('flash');
      }
    }, 60);
    return () => clearTimeout(id);
  }, [jump]);

  const doExport = async () => {
    setIssues(null);
    setBlockedExport(false);
    setBusy('Building the room…');
    setProgress(null);
    try {
      download(await exportRoom(project, {
        target: project.config.platform,
        onProgress: ({ stage, percent }) => { setBusy(stage); setProgress(percent ?? null); },
      }), exportFilename(project));
    } catch (e) { alert(e.message); } finally { setBusy(null); setProgress(null); }
  };

  /** Back to the room picker. The project is only in memory, so confirm first. */
  const leaveRoom = () => {
    if (project && saveState === 'off' && !window.confirm(
      'Go back to the room list?\n\nThis browser is not saving your work automatically, so anything you have not saved with Save project will be lost.'
    )) return;
    setProject(null);
    setOriginal(null);
    setIssues(null);
    /* Everything said about the room being left: a note about copying its
       languages, read in the next room, is about work the teacher never did
       there. */
    setSeeded(null);
    setJump(null);
    setBlockedExport(false);
    setRoom(null);
  };

  if (!room) {
    return (
      <>
      <BusyOverlay label={busy} percent={progress} />
      <RoomPicker
        theme={theme}
        onToggleTheme={toggleTheme}
        busy={busy}
        onPick={async (r) => {
          setBusy(`Loading ${r.name}…`);
          try {
            setActiveSchema(r.id, applyCopy(r.id, await loadSchema(r.id)));
            setRoom(r);
          } catch (e) {
            alert(e.message);
          } finally { setBusy(null); }
        }}
      />
      </>
    );
  }

  /* A room may keep only some districts (manifest `puzzles`), and the text of
     one it left out is not worth editing — so those groups are hidden, by the
     district each declares in the schema (`whenPuzzle`). Nothing is deleted:
     tick the district again and its text is where it was. */
  const keptPuzzles = project?.manifest?.puzzles;
  const NAV = (schema.navigation ?? []).filter((group) => !group.whenPuzzle
    || !Array.isArray(keptPuzzles) || keptPuzzles.includes(group.whenPuzzle));

  /* Start here links straight into those groups, so it has to lose the same
     ones: a button for a district the room no longer has opened a page that
     was not there to open. */
  const navKeys = new Set(NAV.flatMap((group) => (group.items ?? []).map(keyOf)));

  if (!project) {
    return (
      <>
      <BusyOverlay label={busy} percent={progress} />
      <Start
        theme={theme}
        onToggleTheme={toggleTheme}
        busy={busy}
        setBusy={setBusy}
        onNew={async (ls) => {
          setBusy('Preparing…');
          try {
            const p = emptyProject(ls);
            // Blank means no *content* — the interface still needs its strings.
            if (hasTemplate()) p.content.locales = await loadLocaleScaffold(ls);
            open(await withFixedRows(p));
          } finally { setBusy(null); }
        }}
        room={room}
        onBack={leaveRoom}
        onContinue={async (draft) => {
          setBusy('Opening your draft…');
          try {
            const p = await withFixedRows(withMediaRefs(draft.project));
            open(p, p._meta?.from === 'template' && hasTemplate() ? await loadTemplate() : null);
          } catch (e) { alert(e.message); }
          finally { setBusy(null); }
        }}
        onTemplate={async () => {
          setBusy(`Loading ${room.name}…`);
          /* A template may predate a setting (the districts a room keeps, the
             reading waits): fill those in from the schema so it opens with the
             room it describes, not with a blank field. Defaulted BEFORE the
             original is taken, so the two match and a freshly opened room shows
             no "changed" dots for settings the teacher never touched. */
          try {
            const t = withManifestDefaults(await loadTemplate());
            open(t, structuredClone(t));
          }
          catch (e) { alert(e.message); }
          finally { setBusy(null); }
        }}
        onOpen={async (file) => {
          setBusy('Opening…');
          try {
            const p = await withFixedRows(withManifestDefaults(await loadProject(file)));
            open(p, p._meta?.from === 'template' && hasTemplate() ? await loadTemplate() : null);
          }
          catch (e) { alert(e.message); }
          finally { setBusy(null); }
        }}
      />
      </>
    );
  }

  const changed = new Set(original
    ? NAV.flatMap((g) => g.items).filter((it) => isChanged(project, original, it, langs)).map(keyOf)
    : []);

  const item = selected === 'panel:start'
    ? { panel: 'start', title: schema.teacherCopy?.startHere?.title }
    : NAV.flatMap((g) => g.items).find((i) => keyOf(i) === selected);
  const file = item?.file ? fileById(item.file) : null;
  const showLangPicker = file && !isParallel(file) && file.shape !== 'tree';

  return (
    <>
    <BusyOverlay label={busy} percent={progress} />
    <div className="app">
      <nav className="sidebar">
        <EndgameLogo theme={theme} />
        <button className="back-to-rooms" onClick={leaveRoom} title="Choose a different escape room">
          ← All rooms
        </button>
        <div className="sidebar-head">
          <h1>{room.name} <BetaTag /></h1>
          <p className="sidebar-sub">{room.subtitle}</p>
        </div>

        {schema.teacherCopy?.startHere && (
          <section className="nav-group">
            <ul>
              <li>
                <button className={selected === 'panel:start' ? 'on' : ''} onClick={() => setSelected('panel:start')}>
                  {schema.teacherCopy.startHere.title}
                </button>
              </li>
            </ul>
          </section>
        )}

        {NAV.map((group) => (
          <section key={group.title} className="nav-group">
            <h2>{group.title}</h2>
            <ul>
              {group.items.map((it) => {
                const k = keyOf(it);
                const count = countLabel(project, it, langs);
                return (
                  <li key={k}>
                    <button className={selected === k ? 'on' : ''} onClick={() => setSelected(k)}>
                      {it.title}
                      {changed.has(k) && <span className="changed-dot" title="You have changed this section" aria-label="changed" />}
                      {count && <small title={count.title}>{count.text}</small>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}

        <footer>
          {original && (
            <p className="changed-legend">
              <span className="changed-dot" aria-hidden="true" /> changed from the original {room.name} room
            </p>
          )}
          <LiveRoomLink url={room.published} />
          <EuCofunded theme={theme} />
          <span>schema v{schema.schemaVersion}</span>
        </footer>
      </nav>

      <main>
        <header className="toolbar">
          {showLangPicker && (
            <label className="lang-picker">
              Editing
              <select value={lang} onChange={(e) => setLang(e.target.value)}>
                {langs.map((l) => <option key={l} value={l}>{languageName(l)}</option>)}
              </select>
            </label>
          )}
          <span className="spacer" />
          {saveState && (
            <span className={`save-state ${saveState}`} role="status">
              {saveState === 'saving' && 'Saving…'}
              {saveState === 'saved' && '✓ Saved in this browser'}
              {saveState === 'off' && 'Not saved automatically — use Save project'}
            </span>
          )}
          <button className="theme-toggle" title="Switch theme" onClick={toggleTheme}>
            {theme === 'dark' ? '◑' : '◐'}
          </button>
          <button
            onClick={startPreview}
            title="Play the room as it is now, in a new tab. After more changes, reload that tab to see them."
          >▶ Preview</button>
          <button onClick={async () => setIssues(validate(project, await resolveOriginal()))}>Validate</button>
          <button disabled={!!busy} onClick={async () => {
            setBusy('Saving the project…');
            download(await saveProject(project), `${project.manifest.id || 'room'}.room.zip`);
            setBusy(null);
          }}>Save project</button>
          <button className="primary" disabled={!!busy} onClick={async () => {
            const found = validate(project, await resolveOriginal());
            if (found.some((i) => i.severity === 'error')) { setIssues(found); setBlockedExport(true); return; }
            setBusy('Building the room…');
            setProgress(null);
            try {
              download(await exportRoom(project, {
                target: project.config.platform,
                onProgress: ({ stage, percent }) => { setBusy(stage); setProgress(percent ?? null); },
              }), exportFilename(project));
            } catch (e) { alert(e.message); } finally { setBusy(null); setProgress(null); }
          }}>
            {project.config.platform === 'escapp' ? 'Export for Escapp' : 'Export to self-host'}
          </button>
        </header>

        {seeded && (
          <p className="seeded-note">
            Copied the <strong>{seeded.from}</strong> content into{' '}
            <strong>{seeded.langs.join(', ')}</strong> so there is something to translate.
            <button className="link-button" onClick={() => setSeeded(null)}>dismiss</button>
          </p>
        )}

        <section className="panel">
          <h2 className="panel-title">{item?.title}</h2>
          {item && item.panel !== 'start' && <Intro itemKey={keyOf(item)} />}

          {item?.panel === 'start' && <StartHere
            guide={schema.teacherCopy.startHere}
            changed={changed}
            keys={navKeys}
            onGo={(k) => setSelected(k)}
          />}

          {item?.panel === 'manifest' && <ObjectEditor
            fields={schema.manifest.fields}
            value={project.manifest}
            original={original?.manifest}
            langs={langs}
            media={media}
            onChange={(manifest) => setProject((p) => {
              // A language added here starts empty, which is nothing to
              // translate. Seed it from the default language instead; a
              // language that already has content is left alone, so removing
              // and re-adding one never overwrites work.
              const next = manifest.languages ?? [];
              const needsSeed = languagesNeedingSeed(p.content, next, p.manifest.languages ?? []);
              if (!needsSeed.length) return { ...p, manifest };
              const from = manifest.defaultLanguage ?? (p.manifest.languages ?? [])[0] ?? next[0];
              setSeeded({ langs: needsSeed, from });
              return { ...p, manifest, content: seedLanguages(p.content, needsSeed, from) };
            })}
          />}

          {item?.panel === 'config' && <>
            <p className="note">
              How this room reaches your students, and what you get back about how they did.
              These settings only decide how this copy is published. They aren't part of the
              room itself, so sharing your room never shares them.
            </p>
            <PlatformGuide platform={project.config.platform} room={room} />
            {project.config.platform !== 'escapp' && <p className="note">
              Anyone who opens the room can read the settings below. If you add a
              learning-analytics key, use one that can only send records, never an admin key.
            </p>}
            <ObjectEditor
              fields={schema.deploymentConfig.fields}
              value={project.config}
              langs={langs}
              media={media}
              onChange={(config) => setProject({ ...project, config })}
            />
            {project.config.platform === 'escapp' && <EscappPanel project={project} />}
          </>}

          {file && <FileEditor
            file={file}
            item={item}
            project={project}
            original={original}
            lang={lang}
            langs={langs}
            media={media}
            updateContent={(mutate) =>
              setProject((p) => ({ ...p, content: mutate(structuredClone(p.content)) }))}
          />}
        </section>
      </main>

      {issues && <ValidationPanel
        issues={issues}
        onClose={() => { setIssues(null); setBlockedExport(false); }}
        onExportAnyway={blockedExport ? doExport : null}
        onJump={goTo}
      />}
    </div>
    </>
  );
}

/**
 * A small count next to each sidebar entry, so gaps are visible without
 * opening anything. Per-language files are listed language by language,
 * labelled, because the ECHO room really does have different numbers of
 * accounts and posts in each language.
 */
function countLabel(project, item, langs) {
  if (item.panel) return null;
  const file = fileById(item.file);
  if (!file) return null;

  if (item.subtree) {
    const filled = langs.filter((l) => hasSubtree(project.content[file.id]?.[l], item.subtree)).length;
    return { text: `${filled}/${langs.length} languages`, title: 'Languages with this text written' };
  }
  if (file.shape === 'tree') {
    const n = langs.filter((l) => Object.keys(project.content[file.id]?.[l] ?? {}).length).length;
    return { text: `${n}/${langs.length} languages`, title: 'Languages with interface text' };
  }
  if (file.shape === 'groupedArray') {
    const n = (project.content[file.id]?.[item.group] ?? []).length;
    return { text: `${n} ${n === 1 ? 'hint' : 'hints'}`, title: 'Hints for this challenge' };
  }
  if (isParallel(file)) {
    const n = (project.content[file.id] ?? []).length;
    return { text: `${n} ${n === 1 ? 'entry' : 'entries'}`, title: 'Shared across all languages' };
  }
  return {
    text: langs.map((l) => `${l} ${(project.content[file.id]?.[l] ?? []).length}`).join(' · '),
    title: 'Entries per language — each language has its own set',
  };
}

const hasSubtree = (tree, root) => {
  const node = root.split('.').reduce((o, k) => (o == null ? undefined : o[k]), tree);
  if (node == null) return false;
  if (typeof node === 'string') return node !== '';
  return Object.values(node).some((v) => v !== '' && v != null);
};

function Start({ onNew, onTemplate, onOpen, onContinue, busy, theme, onToggleTheme, room, onBack }) {
  const [langs, setLangs] = useState(() => room.languages.slice(0, 2));
  const [draft, setDraft] = useState(null);
  React.useEffect(() => { loadDraft(room.id).then(setDraft); }, [room.id]);
  const draftTitle = draft && (() => {
    const t = draft.project?.manifest?.title;
    const text = t && typeof t === 'object' ? t[draft.project.manifest.defaultLanguage] ?? Object.values(t)[0] : t;
    return text || 'Untitled room';
  })();
  return (
    <div className="start">
      <button className="theme-toggle start-theme" title="Switch theme" onClick={onToggleTheme}>
        {theme === 'dark' ? '◑' : '◐'}
      </button>
      <EndgameLogo theme={theme} className="start-logo" />
      <h1>{room.name} <BetaTag /></h1>
      <p>{room.description}</p>
      <p>
        <LiveRoomLink url={room.published} />
        {'  '}
        <button className="link-button" onClick={onBack}>change room</button>
      </p>

      {draft && (
        <div className="draft-card">
          <div>
            <h2>Continue where you left off</h2>
            <p>
              <strong>{draftTitle}</strong>, last changed {whenSaved(draft.savedAt)}. Saved
              automatically in this browser. If you start another {room.name} room and change
              something, it replaces this draft.
            </p>
          </div>
          <div className="draft-actions">
            <button className="primary" disabled={!!busy} onClick={() => onContinue(draft)}>Continue</button>
            <button
              className="link-button"
              onClick={async () => {
                if (!window.confirm('Throw away this draft? It cannot be brought back, unless you saved it with Save project.')) return;
                await discardDraft(room.id);
                setDraft(null);
              }}
            >Throw away this draft</button>
          </div>
        </div>
      )}

      <div className="start-actions">
        <div>
          <h2>Start from {room.name}</h2>
          <p>
            The complete original room in {listOf(room.languages.map(languageName))}. Every post,
            puzzle and hint is there, ready to rewrite for your own topic. The easiest way to begin.
          </p>
          <button className="primary" disabled={!hasTemplate() || !!busy} onClick={onTemplate}>
            {hasTemplate() ? `Open the ${room.name} room` : 'Template not built'}
          </button>
          {!hasTemplate() &&
            <p className="help">Run <code>npm run build-template -- --room {room.id}</code>.</p>}
        </div>
        <div>
          <h2>Start blank</h2>
          <p>{copyFor(room.id).startBlank
            ?? "You write the room's content yourself. The game's buttons and screen text are "
              + "included, because the game can't run without them."}</p>
          <p className="field-name">Languages</p>
          <LanguagePicker value={langs} offered={room.languages} onChange={setLangs} />
          <button disabled={!!busy} onClick={() => onNew(langs)}>
            Create empty room
          </button>
        </div>
        <div>
          <h2>Open</h2>
          <p>Carry on with a room you saved with <strong>Save project</strong> (a file ending in .room.zip), or open a room you exported.</p>
          <input type="file" accept=".zip" onChange={(e) => e.target.files[0] && onOpen(e.target.files[0])} />
        </div>
      </div>

      {busy && <p className="busy">{busy}</p>}
      <footer className="start-footer">
        <EuCofunded theme={theme} />
      </footer>
    </div>
  );
}

function ObjectEditor({ fields, value, original, langs, media, onChange }) {
  // Conditional fields: the platform choice swaps the xAPI block for the Escapp one.
  const visible = visibleFields(fields, value);
  const render = (f) => (
    <Field
      key={f.name}
      field={expandPerLanguage(f, langs)}
      row={value}
      original={original}
      langs={langs}
      media={media}
      ctx={{ langs }}
      onChange={onChange}
    />
  );
  // Fields most teachers never need sit in a closed section at the end, so
  // the page starts with the ones that change what students see.
  const advanced = visible.filter((f) => f.advanced);
  return (
    <div className="rows">
      {visible.filter((f) => !f.advanced).map(render)}
      {advanced.length > 0 && (
        <details className="advanced">
          <summary>Advanced settings</summary>
          <p className="help">Most rooms work without changing these.</p>
          {advanced.map(render)}
        </details>
      )}
    </div>
  );
}

/** `perLanguage: true` in the schema means one value per language (video URLs). */
const expandPerLanguage = (f, langs) => (f.perLanguage ? { ...f, localized: true } : f);

function FileEditor({ file, item, project, original, lang, langs, media, updateContent }) {
  /**
   * Some fields describe a value that lives in another file — the pre/post-test
   * answer key points at the question wording in the dictionary. This gives
   * them a way to read it, and to write the other side back.
   */
  const makeCtx = (index) => ({
    index,
    langs,
    defaultLang: project.manifest.defaultLanguage ?? langs[0],
    readContent: (fileId, l, dotted) => {
      const tree = project.content[fileId]?.[l];
      return dotted.split('.').reduce((o, k) => (o == null ? undefined : o[k]), tree);
    },
    patchContent: (fileId, dotted, valueField, correctField, chosen) => {
      updateContent((content) => {
        for (const l of langs) {
          const list = dotted.split('.').reduce((o, k) => (o == null ? undefined : o[k]), content[fileId]?.[l]);
          if (!Array.isArray(list)) continue;
          for (const opt of list) opt[correctField] = opt[valueField] === chosen;
        }
        return content;
      });
    },
  });

  if (file.shape === 'tree') {
      return <TreeEditor file={file} subtree={item.subtree} project={project} original={original} langs={langs} updateContent={updateContent} />;
  }

  const grouped = file.shape === 'groupedArray';
  const parallel = grouped || isParallel(file);
  const rows = grouped
    ? project.content[file.id]?.[item.group] ?? []
    : parallel
      ? project.content[file.id] ?? []
      : project.content[file.id]?.[lang] ?? [];

  const findOriginal = originalRowFinder(original, file, { lang, group: item.group });

  const linkedLists = (file.fields ?? [])
    .map((f) => f.source)
    .filter((s) => s?.file && typeof s.path === 'string' && s.path.includes('.{index}'))
    .map((s) => ({ file: s.file, listPath: s.path.split('.{index}')[0] }));

  const writeRows = (next) => {
    updateContent((content) => {
      if (grouped) content[file.id] = { ...content[file.id], [item.group]: next };
      else if (parallel) content[file.id] = next;
      else content[file.id] = { ...content[file.id], [lang]: next };
      return content;
    });
  };

  const deleteRow = (i) => {
    const next = rows.filter((_, n) => n !== i);
    updateContent((content) => {
      if (grouped) content[file.id] = { ...content[file.id], [item.group]: next };
      else if (parallel) content[file.id] = next;
      else content[file.id] = { ...content[file.id], [lang]: next };
      for (const { file: srcFile, listPath } of linkedLists) {
        const trees = content[srcFile];
        if (!trees || typeof trees !== 'object') continue;
        for (const l of Object.keys(trees)) {
          const list = get(trees[l], listPath);
          if (Array.isArray(list) && i < list.length) list.splice(i, 1);
        }
      }
      return content;
    });
  };

  const isCodes = file.id === 'codes';

  return (
    <div className="rows">
      <p className="note">
        {parallel
          ? 'One list for all languages: write each entry in every language.'
          : `Each language has its own list, and they can be different lengths. You are editing ${languageName(lang)} — choose another language at the top of the page.`}
        {file.help ? ` ${file.help}` : ''}
      </p>
      {rows.map((row, i) => {
        if (isCodes && row.id === 'final') return null;
        return (
          <article key={i} id={`entry-${i}`} className="row">
            <header>
              <strong>{isCodes ? (row.label || row.id) : `#${i + 1} ${rowLabel(row, file, langs[0])}`}</strong>
              {!isCodes && <button className="danger" onClick={() => deleteRow(i)}>delete</button>}
            </header>
            {isCodes && row.perLanguage ? (() => {
              const words = spelledWordsFor(row.perLanguage, project);
              return (
                <div className="field">
                  <label>Spelled out by poster letters</label>
                  <div className="localized">
                    {langs.map((l) => (
                      <div key={l} className="localized-row">
                        <span className="lang-tag">{l}</span>
                        <code>{words[l] || '—'}</code>
                      </div>
                    ))}
                  </div>
                  <p className="help">
                    Each language spells its own code from the letters on the posters. Edit those letters on the district's Room text page to change this code.
                  </p>
                </div>
              );
            })() : (file.fields ?? [])
              .filter((f) => !(isCodes && f.name !== 'value'))
              .map((f) => (
                <Field
                  key={f.name}
                  field={f}
                  row={row}
                  original={findOriginal(row)}
                  langs={langs}
                  lang={lang}
                  media={media}
                  ctx={makeCtx(i)}
                  onChange={(next) => writeRows(rows.map((r, n) => (n === i ? next : r)))}
                />
              ))}
          </article>
        );
      })}
      {!isCodes && !linkedLists.length && (
        <button onClick={() => writeRows([...rows, blankRow(file)])}>{file.addLabel ?? 'Add entry'}</button>
      )}
    </div>
  );
}

/**
 * The heading of each entry. An id that says something ("FireTruthNow") is
 * used as it is; a bare number or nothing falls back to the start of the
 * entry's text, so statements read "#2 Verified accounts are always…" rather
 * than "#2 (untitled)".
 */
function rowLabel(row, file, lang) {
  const id = file.idField ? get(row, file.idField) : null;
  if (typeof id === 'string' && id && !/^\d+$/.test(id)) return id;

  const textField = (file.fields ?? []).find((f) => f.type === 'longtext' || (f.localized && f.type === 'text'));
  const tv = textField ? get(row, textField.name) : null;
  const text = tv && typeof tv === 'object' ? tv[lang] ?? Object.values(tv)[0] : tv;
  if (typeof text === 'string' && text.trim()) {
    const plain = text.replace(/<[^>]+>/g, '').trim();
    return plain.length > 60 ? `${plain.slice(0, 60)}…` : plain;
  }
  if (id != null && id !== '') return String(id);
  return '(new entry)';
}

function TreeEditor({ file, subtree, project, original, langs, updateContent }) {
  const trees = project.content[file.id] ?? {};
  const keys = useMemo(() => {
    const all = new Set();
    for (const l of langs) flatten(trees[l], '', all);
    // In the game's own order (round 1, 2, 3 …), not alphabetical, which
    // put "justify" before "round1" and "#10" before "#2".
    const list = [...all];
    return subtree ? list.filter((k) => k === subtree || k.startsWith(`${subtree}.`)) : list;
  }, [trees, langs, subtree]);

  const write = (l, key, v) => {
    updateContent((content) => {
      content[file.id] = { ...(content[file.id] ?? {}) };
      content[file.id][l] = content[file.id][l] ?? {};
      set(content[file.id][l], key, v);
      return content;
    });
  };

  const [query, setQuery] = useState('');

  if (!keys.length) {
    return <p className="note">
      {subtree
        ? 'Nothing here yet. This text comes with the original room, so start from it (or open a saved project) to edit it here.'
        : 'Empty. The game text comes with the original room, so start from it (or open a saved project) to edit it here.'}
    </p>;
  }

  const copy = schema.teacherCopy ?? {};
  const valueOf = (l, k) => get(trees[l] ?? {}, k) ?? '';
  const canResetText = (l, k) => {
    const o = originalText(original, file.id, l, k);
    return typeof o === 'string' && o !== valueOf(l, k);
  };

  /** One text, every language side by side, named in words with its key underneath. */
  const renderRow = (k, name) => (
    <div key={k} className="text-row">
      <div className="text-row-name">
        {name}
        <code>{k}</code>
      </div>
      <div className="text-row-langs">
        {langs.map((l) => (
          <label key={l} className="text-row-lang">
            <span className="lang-tag">{l}</span>
            <textarea
              rows={rowsFor(valueOf(l, k), subtree ? 4 : 1)}
              value={valueOf(l, k)}
              className={valueOf(l, k) ? '' : 'missing'}
              onChange={(e) => write(l, k, e.target.value)}
            />
            {canResetText(l, k) && (
              <button
                type="button"
                className="reset-mini"
                title="Reset to original"
                aria-label={`Reset the ${l} text to the original`}
                onClick={() => write(l, k, originalText(original, file.id, l, k))}
              >↺</button>
            )}
          </label>
        ))}
      </div>
    </div>
  );

  // A briefing page holds a couple of texts: no grouping or search needed.
  if (subtree) {
    return (
      <div className="text-rows">
        {keys.map((k) => {
          const rel = k.slice(subtree.length + 1) || k.split('.').pop();
          return renderRow(k, humanKey(rel));
        })}
      </div>
    );
  }

  // The whole interface: one closed section per screen, in the order the
  // player meets them, and a search across the wording in every language.
  const q = query.trim().toLowerCase();
  const matches = (k) => !q || k.toLowerCase().includes(q)
    || langs.some((l) => String(valueOf(l, k)).toLowerCase().includes(q));
  const order = Object.keys(copy.screens ?? {});
  const groups = new Map();
  for (const k of keys.filter(matches)) {
    const top = k.split('.')[0];
    if (!groups.has(top)) groups.set(top, []);
    groups.get(top).push(k);
  }
  const rank = (top) => (order.includes(top) ? order.indexOf(top) : order.length);
  const tops = [...groups.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));

  return (
    <div className="text-rows">
      <input
        type="search"
        className="text-search"
        placeholder="Find text, e.g. a sentence you saw in the game"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {q && !tops.length && <p className="help">No text matches "{query}".</p>}
      {tops.map((top) => (
        <details key={top} className="screen-group" open={!!q}>
          <summary>
            {copy.screens?.[top] ?? humanKey(top)}
            <small>{groups.get(top).length} {groups.get(top).length === 1 ? 'text' : 'texts'}</small>
          </summary>
          {groups.get(top).map((k) => renderRow(k, humanKey(k.split('.').slice(1).join('.') || top)))}
        </details>
      ))}
    </div>
  );
}

/**
 * "hintContent.abnormalRatio" -> "Hint content › Abnormal ratio". A room's
 * wording file can name segments in words (keyLabels), and list positions
 * read as "#1", "#2".
 */
const humanKey = (dotted) => dotted
  .split('.')
  .map((seg) => schema.teacherCopy?.keyLabels?.[seg]
    ?? (/^\d+$/.test(seg) ? `#${Number(seg) + 1}`
      : seg.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase())))
  .join(' › ');

/** Tall enough to show the whole text without scrolling inside the box. */
const rowsFor = (text, min) => Math.max(min, Math.min(12, Math.ceil(String(text).length / 38) + (String(text).match(/\n/g)?.length ?? 0)));

/**
 * Every editable text in a dictionary, as dotted paths. Lists are walked too
 * (story.rounds.0.options.1.text): shown whole, a list of hint questions read
 * as one comma-joined line, and typing in it replaced the list with a string
 * the game could not read.
 */
function flatten(obj, prefix, out) {
  for (const [k, v] of Object.entries(obj ?? {})) {
    if (v && typeof v === 'object') flatten(v, `${prefix}${k}.`, out);
    else if (typeof v === 'string') out.add(`${prefix}${k}`);
  }
}

function blankRow(file) {
  const row = {};
  for (const f of file.fields ?? []) {
    if (f.default !== undefined) set(row, f.name, structuredClone(f.default));
    else if (f.type === 'boolean') set(row, f.name, false);
    else if (f.type === 'list' || f.type === 'stringList') set(row, f.name, []);
  }
  return row;
}

/** "English, Spanish and Finnish" */
const listOf = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

/**
 * The first page of a room: the order to work in, each step a button to its
 * page, with the same "changed" dot the sidebar shows.
 */
function StartHere({ guide, changed, keys, onGo }) {
  /* A panel (Room settings, Deployment) is always there; a content link is
     only there while its district is. */
  const reachable = ([, key]) => !keys || key.startsWith('panel:') || keys.has(key);
  const steps = (guide.steps ?? [])
    .map((step) => ({ ...step, links: (step.links ?? []).filter(reachable) }))
    /* A step that only ever explained something stays; one whose every button
       led into a district the room dropped has nothing left to do. */
    .filter((step, i) => !(guide.steps[i].links ?? []).length || step.links.length);
  return (
    <div className="start-here">
      {guide.intro && <div className="intro"><p>{guide.intro}</p></div>}
      <ol className="steps">
        {steps.map((step, i) => {
          const done = (step.go ?? []).some((k) => changed.has(k));
          return (
            <li key={i} className="step">
              <span className="step-num" aria-hidden="true">{i + 1}</span>
              <div className="step-body">
                <h3>
                  {step.title}
                  {done && <span className="changed-dot" title="You have changed this" aria-label="changed" />}
                </h3>
                <p>{step.text}</p>
                <div className="step-links">
                  {step.links.map(([label, key]) => (
                    <button key={key} onClick={() => onGo(key)}>{label} →</button>
                  ))}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      {guide.tips && (
        <div className="tips">
          {guide.tips.map((t, i) => <p key={i}>{t}</p>)}
        </div>
      )}
    </div>
  );
}
