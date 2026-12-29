import React from 'react';
import { rooms, hasSchema, hasTemplateFor, hasEngine } from '../lib/rooms.js';
import { EndgameLogo, EuCofunded, BetaTag } from './Brand.jsx';

/**
 * Which escape room are we authoring? Everything downstream — the schema, the
 * navigation, the validation rules, the engine that gets packaged — follows
 * from this one choice, so it is asked first and asked plainly.
 */
export default function RoomPicker({ theme, onToggleTheme, onPick, busy }) {
  return (
    <div className="start">
      <button className="theme-toggle start-theme" title="Switch theme" onClick={onToggleTheme}>
        {theme === 'dark' ? '◑' : '◐'}
      </button>
      <EndgameLogo theme={theme} className="start-logo" />
      <h1>Escape Room Editor</h1>
      <p>
        Build a customised ENDGAME escape room. Everything runs in your browser — nothing
        is uploaded. Pick the room you want to author.
      </p>

      <div className="room-grid">
        {rooms.map((room) => {
          const ready = hasSchema(room.id);
          const bits = [
            hasTemplateFor(room.id) ? 'default content' : null,
            hasEngine(room.id) ? 'self-host export' : null,
            hasEngine(room.id, 'escapp') ? 'Escapp export' : null,
          ].filter(Boolean);

          return (
            <button
              key={room.id}
              className="room-card"
              style={{ '--room-accent': room.accent }}
              disabled={!ready || !!busy}
              onClick={() => onPick(room)}
            >
              {room.thumbnail && (
                <span className="room-thumb">
                  <img
                    src={`${import.meta.env.BASE_URL}${room.thumbnail}`}
                    alt={room.thumbnailAlt || room.name}
                    loading="lazy"
                  />
                </span>
              )}
              <span className="room-eyebrow">{room.subtitle}</span>
              <strong className="room-name">{room.name} <BetaTag /></strong>
              <span className="room-desc">{room.description}</span>
              <span className="room-facts">
                {room.languages.join(' · ')} · {room.timerMinutes} min
              </span>
              <span className="room-ready">
                {ready
                  ? bits.length ? bits.join(' · ') : 'schema only'
                  : `No schema vendored — run: npm run sync-engine -- --room ${room.id}`}
              </span>
            </button>
          );
        })}
      </div>

      {busy && <p className="busy">{busy}</p>}
      <footer className="start-footer">
        <EuCofunded theme={theme} />
      </footer>
    </div>
  );
}
