import React from 'react';
import { get, set, isRequired, activeRoomId } from '../lib/schema.js';
import { roomById } from '../lib/rooms.js';
import { languageName } from '../lib/languages.js';
import { processImage, formatBytes, mediaKey, mediaRef } from '../lib/images.js';
import LanguagePicker from './LanguagePicker.jsx';

/**
 * One form control, chosen by the schema's field type. Adding a type in ER2's
 * schema means adding a case here — that is the only place the editor needs to
 * know anything concrete about content.
 */
/**
 * Dotted schema names read badly when shouted in small caps
 * ("ESCAPP.ESCAPEROOMID"), so each segment is humanised and joined with a
 * separator: escapp.escapeRoomId -> "Escapp · Escape room id".
 */
const humanise = (seg) =>
  seg.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase()).toLowerCase();

const labelOf = (field) => {
  if (field.label) return field.label;
  const name = field.name.split('.').map(humanise).join(' · ').replace(/^./, (c) => c.toUpperCase());
  // Durations are stored in ms but edited in minutes (see Control).
  return field.type === 'duration' ? `${name.replace(/ ms$/, '')} (minutes)` : name;
};

/** The developer's name for a field, in brackets after the plain one: "Kind of web space (router)". */
const techName = (field) => field.techName && <span className="tech-name"> ({field.techName})</span>;

export default function Field({ field, row, langs, lang, media, onChange, ctx, original }) {
  const value = get(row, field.name);
  const required = isRequired(field, row);

  const write = (v) => {
    const next = structuredClone(row);
    set(next, field.name, v);
    onChange(next);
  };

  // `original` is the same entry in the room the project started from, when
  // it can be matched. Offer to put the field back only when it differs.
  const originalValue = original ? get(original, field.name) : undefined;
  const canReset = originalValue !== undefined
    && JSON.stringify(originalValue) !== JSON.stringify(value ?? null);
  const reset = canReset && (
    <button
      type="button"
      className="link-button reset"
      onClick={() => write(structuredClone(originalValue))}
    >
      ↺ Reset to original{field.localized ? ' (all languages)' : ''}
    </button>
  );

  // A localized field stores { en: …, es: … } and is edited for every language
  // at once, side by side. Only "parallel" files have these.
  if (field.localized) {
    return (
      <div className="field">
        <label>{labelOf(field)}{techName(field)}{required && <span className="req">*</span>}</label>
        <div className="localized">
          {langs.map((l) => (
            <div key={l} className="localized-row">
              <span className="lang-tag">{l}</span>
              <Control
                field={field}
                value={value?.[l] ?? ''}
                media={media}
                onChange={(v) => write({ ...(value ?? {}), [l]: v })}
              />
            </div>
          ))}
        </div>
        {field.help && <p className="help">{field.help}</p>}
        {reset}
      </div>
    );
  }

  return (
    <div className="field">
      <label>{labelOf(field)}{techName(field)}{required && <span className="req">*</span>}</label>
      <Control field={field} value={value} media={media} onChange={write} ctx={ctx} row={row} />
      {field.help && <p className="help">{field.help}</p>}
      {reset}
    </div>
  );
}

function Control({ field, value, media, onChange, ctx, row }) {
  switch (field.type) {
    case 'longtext':
      return <LongText value={value} onChange={onChange} />;

    case 'duration':
      // Stored in milliseconds, which is what the engine reads; edited in
      // minutes, which is what a teacher thinks in.
      return (
        <input
          type="number"
          min={1}
          step={1}
          value={value == null ? '' : Math.round((value / 60000) * 100) / 100}
          onChange={(e) => onChange(e.target.value === '' ? null : Math.round(Number(e.target.value) * 60000))}
        />
      );

    case 'number':
      return (
        <input
          type="number"
          min={field.min}
          max={field.max}
          step={field.max === 1 ? 0.01 : 1}
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
        />
      );

    case 'boolean':
      return (
        <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} />
      );

    case 'enum':
      return (
        <select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
          {/* Blank is a real choice for most of these: the export writes a
              setting only when it has a value, so clearing one leaves it out.
              A field says `noEmpty` when that is not true of it. */}
          {!field.noEmpty && <option value="">—</option>}
          {field.options.map((o) => (
            <option key={o} value={o}>{field.optionLabels?.[o] ?? o}</option>
          ))}
        </select>
      );

    /* A labelled set of checkboxes: for a field that is a subset of a fixed
       list, where each option needs a word of explanation (which districts a
       room keeps, and what each one hands over). */
    case 'checkboxes': {
      const chosen = Array.isArray(value) ? value : [];
      return (
        <div className="checkboxes">
          {field.options.map((option) => (
            <label key={option} className="checkbox-row">
              <input
                type="checkbox"
                checked={chosen.includes(option)}
                onChange={(e) => onChange(e.target.checked
                  /* Keep the schema's order, not the clicking order: it is the
                     order the room is played in. */
                  ? field.options.filter((o) => o === option || chosen.includes(o))
                  : chosen.filter((o) => o !== option))}
              />
              <span className="checkbox-label">
                {field.optionLabels?.[option] ?? option}
                {field.optionNotes?.[option] && <em className="checkbox-note">{field.optionNotes[option]}</em>}
              </span>
            </label>
          ))}
        </div>
      );
    }

    case 'indicator':
      return <Indicator value={value} onChange={onChange} />;

    case 'list':
      return <ListField field={field} value={value} media={media} onChange={onChange} />;

    case 'keyMap':
      return <KeyMapField field={field} value={value} onChange={onChange} />;

    case 'optionsFrom':
      return <OptionsFromField field={field} value={value} onChange={onChange} ctx={ctx} />;

    case 'image':
      return <ImageField field={field} value={value} media={media} onChange={onChange} />;

    case 'imageRef':
      return <ImageRefField field={field} value={value} media={media} onChange={onChange} />;

    case 'videoUrl':
      return (
        <input
          type="url"
          placeholder="https://… (mp4, YouTube or Vimeo)"
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value)}
        />
      );

    case 'stringList':
      return <StringList value={value} onChange={onChange} />;

    case 'languageRef':
      return (
        <select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">{field.emptyLabel ?? '— follow Escapp —'}</option>
          {(ctx?.langs ?? []).map((l) => <option key={l} value={l}>{languageName(l)}</option>)}
        </select>
      );

    case 'languageList':
      return (
        <LanguagePicker
          value={value}
          offered={roomById(activeRoomId)?.languages}
          locked={row?.defaultLanguage}
          onChange={onChange}
        />
      );

    case 'datetime':
      return (
        <input
          type="datetime-local"
          value={toLocalInput(value)}
          onChange={(e) => onChange(e.target.value ? new Date(e.target.value).toISOString() : null)}
        />
      );

    case 'secret':
      return <input type="password" value={value ?? ''} onChange={(e) => onChange(e.target.value)} />;

    default:
      return <input type="text" value={value ?? ''} onChange={(e) => onChange(e.target.value)} />;
  }
}

/**
 * An indicator is either a plain boolean or { value, mandatory }. "Mandatory"
 * means the player must select it in the bot quiz, so every bot needs at least
 * one — validation enforces that.
 */
function Indicator({ value, onChange }) {
  const present = value === true || value?.value === true;
  const mandatory = value?.mandatory === true;
  return (
    <div className="indicator">
      <label className="inline">
        <input
          type="checkbox"
          checked={present}
          onChange={(e) => onChange(e.target.checked ? (mandatory ? { value: true, mandatory: true } : true) : false)}
        />
        This account shows it
      </label>
      <label className="inline">
        <input
          type="checkbox"
          disabled={!present}
          checked={mandatory}
          onChange={(e) => onChange(e.target.checked ? { value: true, mandatory: true } : true)}
        />
        Players must spot it
      </label>
    </div>
  );
}

/**
 * Some long texts are stored as HTML paragraphs ("<p>…</p><p>…</p>"). Showing
 * the tags makes the text hard to edit without breaking it, so such a value is
 * shown as plain paragraphs separated by an empty line and turned back into
 * <p> blocks on every change. Any other value is edited exactly as stored.
 */
const PARAGRAPHS = /^\s*(<p>[\s\S]*?<\/p>\s*)+$/;
const isParagraphHtml = (v) => typeof v === 'string' && PARAGRAPHS.test(v)
  && !/<(?!\/?p>)/.test(v);

const fromParagraphs = (html) => [...html.matchAll(/<p>([\s\S]*?)<\/p>/g)].map((m) => m[1]).join('\n\n');
const toParagraphs = (text) => text
  .split(/\n\s*\n/)
  .map((p) => p.trim())
  .filter(Boolean)
  .map((p) => `<p>${p}</p>`)
  .join('\n\n');

function LongText({ value, onChange }) {
  // Decided once per value shape, so typing an empty line mid-edit never
  // switches the mode under the cursor.
  const [html] = React.useState(() => isParagraphHtml(value));
  const [text, setText] = React.useState(() => (html ? fromParagraphs(value) : value ?? ''));

  // Follow outside changes (another row loaded, a language seeded).
  const shown = html ? toParagraphs(text) : text;
  React.useEffect(() => {
    if ((value ?? '') !== shown) setText(html && isParagraphHtml(value) ? fromParagraphs(value) : value ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <textarea
      rows={4}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onChange(html ? toParagraphs(e.target.value) : e.target.value);
      }}
    />
  );
}

/**
 * A choice whose options live somewhere else — the pre/post-test answer key,
 * whose wording sits in the dictionary under story.rounds.
 *
 * Showing only a letter made it impossible to tell what was being marked
 * correct, and the dictionary carries its own `correct` boolean per option per
 * language, so the two could silently disagree. This renders the real wording
 * and, on change, writes both: the key here and the booleans in every language.
 */
function OptionsFromField({ field, value, onChange, ctx }) {
  const src = field.source ?? {};
  if (!ctx) return <em className="help">Options unavailable.</em>;

  const path = String(src.path ?? '').replace('{index}', String(ctx.index));
  const optionsFor = (lang) => ctx.readContent(src.file, lang, path) ?? [];
  const options = optionsFor(ctx.defaultLang);

  if (!options.length) {
    return <p className="help warn">No options found at <code>{path}</code>.</p>;
  }

  // Which option each language flags as correct — they should all agree.
  const flagged = Object.fromEntries(ctx.langs.map((l) => [
    l, optionsFor(l).find((o) => o?.[src.correctField] === true)?.[src.valueField] ?? null,
  ]));
  const disagree = ctx.langs.filter((l) => flagged[l] && flagged[l] !== value);

  const pick = (k) => {
    onChange(k);
    // Keep the dictionary's booleans in step, in every language.
    if (src.correctField) {
      ctx.patchContent(src.file, path, src.valueField, src.correctField, k);
    }
  };

  return (
    <div className="options-from">
      {options.map((o, i) => {
        const k = o?.[src.valueField];
        return (
          <label key={k ?? i} className={`option-row ${k === value ? 'on' : ''}`}>
            <input type="radio" checked={k === value} onChange={() => pick(k)} />
            <span className="option-key">{k}</span>
            <span className="option-text">{o?.[src.labelField] ?? <em>(no text)</em>}</span>
          </label>
        );
      })}
      {disagree.length > 0 && (
        <p className="help warn">
          The dictionary marks a different option correct in {disagree.join(', ')} (
          {disagree.map((l) => `${l}: ${flagged[l]}`).join(', ')}). Choosing an option here fixes
          every language.
        </p>
      )}
    </div>
  );
}

/** A fixed set of named slots, such as the Escapp puzzle id per challenge. */
function KeyMapField({ field, value, onChange }) {
  const map = value && typeof value === 'object' ? value : {};
  return (
    <div className="keymap">
      {field.keys.map((k) => (
        <label key={k} className="keymap-row">
          <span className="keymap-key">{k}</span>
          <input
            type="text"
            value={map[k] ?? ''}
            onChange={(e) => onChange({ ...map, [k]: e.target.value })}
          />
        </label>
      ))}
    </div>
  );
}

/**
 * A repeatable group: challenge-2 words, challenge-3 options. Item shape comes
 * from the schema's itemFields, so it stays generic.
 */
function ListField({ field, value, media, onChange }) {
  const items = Array.isArray(value) ? value : [];
  const writeItem = (i, next) => onChange(items.map((it, n) => (n === i ? next : it)));
  const blank = () => {
    const o = {};
    for (const f of field.itemFields ?? []) {
      if (f.default !== undefined) o[f.name] = f.default;
      else if (f.type === 'boolean') o[f.name] = false;
      else if (f.type === 'stringList') o[f.name] = [];
    }
    return o;
  };

  return (
    <div className="list-field">
      {items.map((item, i) => (
        <div key={i} className="list-item">
          <span className="list-index">{i + 1}</span>
          <div className="list-body">
            {(field.itemFields ?? []).map((f) => (
              <Field
                key={f.name}
                field={f}
                row={item}
                langs={[]}
                media={media}
                onChange={(next) => writeItem(i, next)}
              />
            ))}
          </div>
          <button onClick={() => onChange(items.filter((_, n) => n !== i))}>×</button>
        </div>
      ))}
      <button onClick={() => onChange([...items, blank()])}>{field.addLabel ?? `Add ${field.name.replace(/s$/, '')}`}</button>
    </div>
  );
}

/**
 * The preview itself. Resolves either a bundled WebP held as a blob in the
 * project or the original ECHO artwork still at its published URL, and shows a
 * broken reference as broken rather than as nothing.
 */
function Thumb({ value, media, profile, onBroken }) {
  const [broken, setBroken] = React.useState(false);
  const isUrl = typeof value === 'string' && /^https?:\/\//.test(value);
  const blob = value && !isUrl ? media?.get(mediaKey(value)) : null;

  const objectUrl = React.useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);
  React.useEffect(() => () => objectUrl && URL.revokeObjectURL(objectUrl), [objectUrl]);
  React.useEffect(() => { setBroken(false); }, [value]);
  React.useEffect(() => { onBroken?.(broken); }, [broken, onBroken]);

  const src = objectUrl ?? (isUrl ? value : null);
  const missing = !!value && !src;

  return (
    <div className={`thumb ${profile === 'avatar' ? 'thumb-avatar' : ''} ${broken || missing ? 'thumb-broken' : ''}`}>
      {src && !broken
        ? <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} />
        : <span className="thumb-empty">{broken ? 'broken' : missing ? 'missing' : 'none'}</span>}
    </div>
  );
}

/** Where an image currently comes from: the project, or the published room. */
function Origin({ value, media }) {
  const isUrl = typeof value === 'string' && /^https?:\/\//.test(value);
  const blob = value && !isUrl ? media?.get(mediaKey(value)) : null;
  if (!value) return null;
  return (
    <p className="image-origin">
      {blob
        ? <><span className="tag tag-bundled">bundled</span> <code>{value}</code> · {formatBytes(blob.size)}</>
        : isUrl
          ? <><span className="tag tag-inherited">original</span> <a href={value} target="_blank" rel="noreferrer">{value.replace(/^https?:\/\//, '')}</a></>
          : <><span className="tag tag-missing">missing</span> <code>{value}</code></>}
    </p>
  );
}

/** An image the teacher can replace by uploading a new one. */
/**
 * A comma-separated list, typed by a human.
 *
 * The value is an array, and the field used to re-derive its text from that
 * array on every keystroke: type "cat," and the comma was parsed away before
 * the next letter arrived, so "cat, dog" came out as "catdog" and the two
 * wrong options Validate asks for could not be typed at all. The text being
 * edited now belongs to the input, and the array follows it.
 */
function StringList({ value, onChange }) {
  const parse = (text) => text.split(',').map((s) => s.trim()).filter(Boolean);
  const fromValue = Array.isArray(value) ? value.join(', ') : '';
  const [text, setText] = React.useState(fromValue);
  const [typing, setTyping] = React.useState(false);

  /* While nobody is typing here, the field shows whatever the project holds —
     an undo, a reset or a language switch all land that way. */
  React.useEffect(() => { if (!typing) setText(fromValue); }, [fromValue, typing]);

  return (
    <input
      type="text"
      placeholder="comma separated"
      value={typing ? text : fromValue}
      onFocus={() => { setText(fromValue); setTyping(true); }}
      onBlur={() => { setTyping(false); onChange(parse(text)); }}
      onChange={(e) => { setText(e.target.value); onChange(parse(e.target.value)); }}
    />
  );
}

function ImageField({ field, value, media, onChange }) {
  const [busy, setBusy] = React.useState(false);
  const [note, setNote] = React.useState(null);
  const [problem, setProblem] = React.useState(null);
  const [broken, setBroken] = React.useState(false);

  const onPick = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setProblem(null);
    try {
      const out = await processImage(file, field.profile ?? 'post');
      /* Two different files called photo.png are two pictures, not one. */
      const name = media.free ? media.free(out.name) : out.name;
      media.put(name, out.blob);
      setNote(`${formatBytes(out.originalBytes)} → ${formatBytes(out.bytes)} · ${out.width}×${out.height} webp`
        + (name === out.name ? '' : ` · saved as ${name}`)
        /* A GIF arrives as its first frame: the room shows a still. */
        + (/\.gif$/i.test(file.name) ? ' · the animation is not kept, the first frame is' : ''));
      onChange(mediaRef(name));
    } catch (err) {
      /* An SVG, a file that is not really an image, a damaged one: the
         browser refuses to decode it and this used to end in silence — the
         old picture stayed and nothing said why. */
      setNote(null);
      setProblem(/\.svg$/i.test(file.name)
        ? 'This editor cannot use SVG pictures. Save it as PNG or JPG and choose it again.'
        : `This file could not be read as a picture, so nothing was changed. (${err?.message || 'unknown reason'})`);
    } finally {
      e.target.value = '';
      setBusy(false);
    }
  };

  return (
    <div className="image-field">
      <Thumb value={value} media={media} profile={field.profile} onBroken={setBroken} />
      <div className="image-meta">
        <input type="file" accept="image/*" disabled={busy} onChange={onPick} />
        <Origin value={value} media={media} />
        {broken && <p className="help warn">This image did not load. Check the URL, or upload a replacement.</p>}
        {problem && <p className="help warn">{problem}</p>}
        {note && <p className="help">{note}</p>}
        {value && (
          <button type="button" className="danger link-button" onClick={() => { onChange(''); setNote(null); setProblem(null); }}>
            Remove
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * A reference to an image that lives elsewhere in the room — the credits list
 * points at assets used by accounts, posts and cases. Previewed, and editable
 * as text, but not uploadable: replacing artwork happens where it is used.
 */
function ImageRefField({ field, value, media, onChange }) {
  const [broken, setBroken] = React.useState(false);
  return (
    <div className="image-field">
      <Thumb value={value} media={media} profile={field.profile} onBroken={setBroken} />
      <div className="image-meta">
        <input
          type="text"
          value={value ?? ''}
          placeholder="media/… or https://…"
          onChange={(e) => onChange(e.target.value)}
        />
        <Origin value={value} media={media} />
        {broken && <p className="help warn">This image did not load.</p>}
      </div>
    </div>
  );
}

const toLocalInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(+d)) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
