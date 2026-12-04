import React, { useMemo, useState } from 'react';
import { schema, files, fileById, isParallel, get, set, visibleFields, setActiveSchema, activeRoomId } from './lib/schema.js';
import { emptyProject, saveProject, loadProject, download } from './lib/project.js';
import { loadTemplate, loadLocaleScaffold, hasTemplate } from './lib/template.js';
import { loadSchema, roomById } from './lib/rooms.js';
import { seedLanguages, languagesNeedingSeed } from './lib/languages.js';
import RoomPicker from './components/RoomPicker.jsx';
import { exportRoom } from './lib/exportRoom.js';
import { validate } from './lib/validate.js';
import Field from './components/Field.jsx';
import ValidationPanel from './components/ValidationPanel.jsx';
import BusyOverlay from './components/BusyOverlay.jsx';
import { EndgameLogo, EuCofunded, LiveRoomLink } from './components/Brand.jsx';
import EscappPanel from './components/EscappPanel.jsx';
import PlatformGuide from './components/PlatformGuide.jsx';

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
    get: (name) => project?.media?.[name],
    put: (name, blob) => setProject((p) => ({ ...p, media: { ...p.media, [name]: blob } })),
  }), [project]);

  const open = (p) => { setProject(p); setLang(p.manifest.languages?.[0] ?? 'en'); setSelected('panel:manifest'); };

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
    if (project && !window.confirm(
      'Go back to the room list?\n\nThis room is only open in your browser — anything you have not saved as a project file will be lost.'
    )) return;
    setProject(null);
    setIssues(null);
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
            setActiveSchema(r.id, await loadSchema(r.id));
            setRoom(r);
          } catch (e) {
            alert(e.message);
          } finally { setBusy(null); }
        }}
      />
      </>
    );
  }

  const NAV = schema.navigation ?? [];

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
            open(p);
          } finally { setBusy(null); }
        }}
        room={room}
        onBack={leaveRoom}
        onTemplate={async () => {
          setBusy(`Loading ${room.name}…`);
          try { open(await loadTemplate()); }
          catch (e) { alert(e.message); }
          finally { setBusy(null); }
        }}
        onOpen={async (file) => {
          setBusy('Opening…');
          try { open(await loadProject(file)); }
          catch (e) { alert(e.message); }
          finally { setBusy(null); }
        }}
      />
      </>
    );
  }

  const item = NAV.flatMap((g) => g.items).find((i) => keyOf(i) === selected);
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
          <h1>{room.name}</h1>
          <p className="sidebar-sub">{room.subtitle}</p>
        </div>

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
                      {count && <small title={count.title}>{count.text}</small>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}

        <footer>
          <LiveRoomLink url={room.published} />
          <EuCofunded theme={theme} />
          <span>schema v{schema.schemaVersion}</span>
        </footer>
      </nav>

      <main>
        <header className="toolbar">
          {showLangPicker && (
            <select value={lang} onChange={(e) => setLang(e.target.value)}>
              {langs.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          )}
          <span className="spacer" />
          <button className="theme-toggle" title="Switch theme" onClick={toggleTheme}>
            {theme === 'dark' ? '◑' : '◐'}
          </button>
          <button onClick={() => setIssues(validate(project))}>Validate</button>
          <button disabled={!!busy} onClick={async () => {
            setBusy('Saving the project…');
            download(await saveProject(project), `${project.manifest.id || 'room'}.room.zip`);
            setBusy(null);
          }}>Save project</button>
          <button className="primary" disabled={!!busy} onClick={async () => {
            const found = validate(project);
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

          {item?.panel === 'manifest' && <ObjectEditor
            fields={schema.manifest.fields}
            value={project.manifest}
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
              These settings are written to <code>config.json</code> beside the room, never
              into its content — so sharing the room never shares them.
            </p>
            <PlatformGuide platform={project.config.platform} room={room} />
            {project.config.platform !== 'escapp' && <p className="note">
              Anything below is readable by anyone who opens the room, so use a write-only
              LRS key — never an administrative one.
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

function Start({ onNew, onTemplate, onOpen, busy, theme, onToggleTheme, room, onBack }) {
  const [langs, setLangs] = useState('en, es');
  return (
    <div className="start">
      <button className="theme-toggle start-theme" title="Switch theme" onClick={onToggleTheme}>
        {theme === 'dark' ? '◑' : '◐'}
      </button>
      <EndgameLogo theme={theme} className="start-logo" />
      <h1>{room.name}</h1>
      <p>{room.description}</p>
      <p>
        <LiveRoomLink url={room.published} />
        {'  '}
        <button className="link-button" onClick={onBack}>change room</button>
      </p>

      <div className="start-actions">
        <div>
          <h2>Start from {room.name}</h2>
          <p>
            The complete original room in {room.languages.join(', ')} — every piece of its
            content, ready to rewrite for your own topic.
          </p>
          <button className="primary" disabled={!hasTemplate() || !!busy} onClick={onTemplate}>
            {hasTemplate() ? `Open the ${room.name} room` : 'Template not built'}
          </button>
          {!hasTemplate() &&
            <p className="help">Run <code>npm run build-template -- --room {room.id}</code>.</p>}
        </div>
        <div>
          <h2>Start blank</h2>
          <p>
            No accounts, posts or cases — but the interface text comes along, since the
            engine needs every string to render.
          </p>
          <label>Languages <input value={langs} onChange={(e) => setLangs(e.target.value)} /></label>
          <button disabled={!!busy} onClick={() => onNew(langs.split(',').map((s) => s.trim()).filter(Boolean))}>
            Create empty room
          </button>
        </div>
        <div>
          <h2>Open</h2>
          <p>A saved <code>.room.zip</code> project, or a previously exported room.</p>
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

function ObjectEditor({ fields, value, langs, media, onChange }) {
  // Conditional fields: the platform choice swaps the xAPI block for the Escapp one.
  return (
    <div className="rows">
      {visibleFields(fields, value).map((f) => (
        <Field
          key={f.name}
          field={expandPerLanguage(f, langs)}
          row={value}
          langs={langs}
          media={media}
          ctx={{ langs }}
          onChange={onChange}
        />
      ))}
    </div>
  );
}

/** `perLanguage: true` in the schema means one value per language (video URLs). */
const expandPerLanguage = (f, langs) => (f.perLanguage ? { ...f, localized: true } : f);

function FileEditor({ file, item, project, lang, langs, media, updateContent }) {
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
      return <TreeEditor file={file} subtree={item.subtree} project={project} langs={langs} updateContent={updateContent} />;
  }

  const grouped = file.shape === 'groupedArray';
  const parallel = grouped || isParallel(file);
  const rows = grouped
    ? project.content[file.id]?.[item.group] ?? []
    : parallel
      ? project.content[file.id] ?? []
      : project.content[file.id]?.[lang] ?? [];

  const writeRows = (next) => {
    updateContent((content) => {
      if (grouped) content[file.id] = { ...content[file.id], [item.group]: next };
      else if (parallel) content[file.id] = next;
      else content[file.id] = { ...content[file.id], [lang]: next };
      return content;
    });
  };

  return (
    <div className="rows">
      <p className="note">
        {parallel
          ? 'Shared across languages — translate each entry in place.'
          : `Independent per language. You are editing ${lang}; other languages can have a different number of entries.`}
        {file.help ? ` ${file.help}` : ''}
      </p>
      {rows.map((row, i) => (
        <article key={i} className="row">
          <header>
            <strong>#{i + 1} {rowLabel(row, file)}</strong>
            <button className="danger" onClick={() => writeRows(rows.filter((_, n) => n !== i))}>delete</button>
          </header>
          {(file.fields ?? []).map((f) => (
            <Field
              key={f.name}
              field={f}
              row={row}
              langs={langs}
              lang={lang}
              media={media}
              ctx={makeCtx(i)}
              onChange={(next) => writeRows(rows.map((r, n) => (n === i ? next : r)))}
            />
          ))}
        </article>
      ))}
      <button onClick={() => writeRows([...rows, blankRow(file)])}>Add entry</button>
    </div>
  );
}

function rowLabel(row, file) {
  const v = file.idField ? get(row, file.idField) : null;
  if (typeof v === 'string' && v) return v;
  const first = (file.fields ?? [])[0];
  const fv = first ? get(row, first.name) : null;
  const text = typeof fv === 'object' ? Object.values(fv ?? {})[0] : fv;
  return typeof text === 'string' && text ? text.slice(0, 48) : '(untitled)';
}

function TreeEditor({ file, subtree, project, langs, updateContent }) {
  const trees = project.content[file.id] ?? {};
  const keys = useMemo(() => {
    const all = new Set();
    for (const l of langs) flatten(trees[l], '', all);
    const list = [...all].sort();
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

  if (!keys.length) {
    return <p className="note">
      {subtree
        ? `Nothing under "${subtree}" yet. Briefings live in the interface text, so they arrive with the ECHO room or an imported spreadsheet.`
        : 'Empty. Interface text normally comes in from the ECHO room or an imported spreadsheet rather than being typed key by key.'}
    </p>;
  }

  return (
    <table className="tree">
      <thead><tr><th>key</th>{langs.map((l) => <th key={l}>{l}</th>)}</tr></thead>
      <tbody>
        {keys.map((k) => (
          <tr key={k}>
            <td><code>{subtree ? k.slice(subtree.length + 1) || k.split('.').pop() : k}</code></td>
            {langs.map((l) => (
              <td key={l}>
                <textarea
                  rows={subtree ? 4 : 1}
                  value={get(trees[l] ?? {}, k) ?? ''}
                  className={get(trees[l] ?? {}, k) ? '' : 'missing'}
                  onChange={(e) => write(l, k, e.target.value)}
                />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function flatten(obj, prefix, out) {
  for (const [k, v] of Object.entries(obj ?? {})) {
    if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v, `${prefix}${k}.`, out);
    else out.add(`${prefix}${k}`);
  }
}

function blankRow(file) {
  const row = {};
  for (const f of file.fields ?? []) {
    if (f.default !== undefined) set(row, f.name, structuredClone(f.default));
    else if (f.type === 'list' || f.type === 'stringList') set(row, f.name, []);
  }
  return row;
}
