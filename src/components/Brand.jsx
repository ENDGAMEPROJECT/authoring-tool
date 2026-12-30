import React from 'react';

/**
 * ENDGAME project branding. Logos are the project's own, in the light/dark
 * variants the ENDGAME site publishes, so the editor sits visually inside the
 * project rather than beside it.
 */
const asset = (f) => `${import.meta.env.BASE_URL}brand/${f}`;

export const LIVE_ROOM_URL = 'https://endgameproject.github.io/ECHO/';
export const PROJECT_URL = 'https://endgameproject.github.io/';

export function EndgameLogo({ theme, className = '' }) {
  return (
    <a href={PROJECT_URL} target="_blank" rel="noreferrer" className={`brand-logo ${className}`} title="ENDGAME project">
      <img src={asset(theme === 'light' ? 'endgame-light.png' : 'endgame-dark.png')} alt="ENDGAME" />
    </a>
  );
}

/**
 * Both rooms are works in progress: the editor can build and export them, but
 * the shape of what it exports is still moving. The tag says so wherever a
 * room is named, rather than in a note someone has to find.
 */
export function BetaTag({ className = '' }) {
  return <span className={`beta-tag ${className}`} title="This editor is still in development">beta</span>;
}

export function EuCofunded({ theme, className = '' }) {
  return (
    <img
      className={`eu-logo ${className}`}
      src={asset(theme === 'light' ? 'eu-cofunded-black.png' : 'eu-cofunded-white.png')}
      alt="Co-funded by the European Union"
    />
  );
}

export function LiveRoomLink({ url = LIVE_ROOM_URL, label = 'Play the published room ↗' }) {
  if (!url) return null;
  return (
    <a className="live-link" href={url} target="_blank" rel="noreferrer">
      {label}
    </a>
  );
}
