import React from 'react';
import { hasEngine } from '../lib/rooms.js';

/**
 * What the two export modes actually mean.
 *
 * The choice decides how a class plays the room and what you get back about
 * how they did, and neither "standalone" nor "Escapp" says that on its own —
 * so the panel explains both and marks the one in effect.
 */
export default function PlatformGuide({ platform, room }) {
  const escappReady = hasEngine(room.id, 'escapp');

  return (
    <div className="platform-guide">
      <div className={`mode ${platform !== 'escapp' ? 'on' : ''}`}>
        <header>
          <strong>Self-hosted</strong>
          {platform !== 'escapp' && <span className="mode-tag">in use</span>}
        </header>
        <p>
          You get a folder of files. Put it on any web space that can serve a page —
          a school server, a university web host, Moodle, GitHub Pages — and share
          the link. Nothing else to install.
        </p>
        <p className="help">
          It has to be served, not opened from a disk: a browser refuses to read the
          room's own files from a <code>file://</code> page, so double-clicking the
          start file leaves it loading forever. A USB stick works if the computer
          serves the folder (for example <code>python3 -m http.server</code> inside
          it), not by opening it directly.
        </p>
        <dl>
          <dt>Who can play</dt>
          <dd>Anyone with the link. No sign-in, no accounts, no class lists.</dd>
          <dt>The clock</dt>
          <dd>
            Runs in the player's own browser. Closing the tab loses the run, and each
            player is on their own — there are no teams.
          </dd>
          <dt>Marking</dt>
          <dd>The room checks the answers itself, inside the page.</dd>
          <dt>What you learn afterwards</dt>
          <dd>
            Nothing, unless you connect an <abbr title="Learning Record Store">LRS</abbr>{' '}
            (below). Reporting is off by default and the room plays perfectly well
            without it.
          </dd>
        </dl>
        <p className="mode-note">
          <strong>Learning analytics are optional.</strong> An LRS is a server that
          collects <a href="https://xapi.com/overview/" target="_blank" rel="noreferrer">xAPI</a>{' '}
          statements — short records like “started the room”, “completed challenge 2”,
          “asked for a hint”. Fill in an address and key below and the room sends them
          as people play; leave them empty and it sends nothing. Learning Locker and
          Veracity are common LRS choices.
        </p>
      </div>

      <div className={`mode ${platform === 'escapp' ? 'on' : ''}`}>
        <header>
          <strong>Escapp</strong>
          {platform === 'escapp' && <span className="mode-tag">in use</span>}
        </header>
        <p>
          <a href="https://escapp.es" target="_blank" rel="noreferrer">Escapp</a> is a free,
          open-source platform for running educational escape rooms with a class, built
          at the Universidad Politécnica de Madrid. Use the public instance at escapp.es
          or <a href="https://github.com/IGLUE-project/escapp" target="_blank" rel="noreferrer">run
          your own</a>. You import the exported file and the room appears with its
          puzzles and answers already set up. Hints stay inside the room, where
          the game has its own Hints panel — Escapp's hint lists are left empty
          on purpose, so players are not offered the same help twice.
        </p>
        <dl>
          <dt>Who can play</dt>
          <dd>Students you enrol, in <strong>teams</strong>, through Escapp's own sign-in.</dd>
          <dt>The clock</dt>
          <dd>
            Escapp's, on its server. A refresh, a closed laptop or a team-mate taking
            over on another machine all pick up where the team left off.
          </dd>
          <dt>Marking</dt>
          <dd>
            Escapp checks each answer on the server, so the solutions are not sitting
            in the page where a curious student could read them.
          </dd>
          <dt>What you learn afterwards</dt>
          <dd>
            Escapp records it all: who solved what and when, time taken, with a
            live view while the class plays and reports afterwards. Hints asked
            for are not among it, because the hints are the game's own.
            No LRS to set up — and this build sends no xAPI at all.
          </dd>
        </dl>
        {!escappReady && (
          <p className="mode-note warn">
            Not available for {room.name} yet — no Escapp build of this room has been
            vendored. Export will fall back to the self-hosted engine.
          </p>
        )}
      </div>
    </div>
  );
}
