import React from 'react';
import { schema } from '../lib/schema.js';
import { escappSolutions } from '../lib/escappSolutions.js';

/**
 * Escapp grades answers on its server, against solutions a teacher enters in
 * Escapp's own authoring UI. Several of those solutions depend on this room's
 * content, so they are computed here and shown ready to copy.
 *
 * The endpoint, locale and puzzle ids are NOT shown: Escapp injects
 * window.ESCAPP_APP_SETTINGS when it serves the app, and the app declares its
 * own fixed linkedPuzzleIds.
 */
export default function EscappPanel({ project }) {
  const spec = schema.escappPuzzles;
  if (!spec) return null;

  const rows = escappSolutions(project);

  return (
    <div className="escapp-panel">
      <p className="note">
        Nothing to configure here. Escapp injects the endpoint and locale when it serves the
        room, and the app declares its linked puzzle ids ({spec.linkedPuzzleIds.join(', ')})
        itself. Progress and analytics are Escapp's, so there is no LRS either.
        Export produces a <strong>complete escape room</strong> for Escapp's
        <em>Escape rooms &rarr; Import</em>. It arrives as a draft with these five puzzles,
        their solutions and their hints already set, and the app attached as a web app asset.
      </p>
      <p className="note">
        Licence: <strong>{schema.deploymentConfig?.fixed?.['escapp.license'] ?? 'CC BY-NC-SA'}</strong>{' '}
        — fixed for the project's rooms, written into the export. Subject area, level and topics
        are prefilled below and yours to change.
      </p>
      <p className="note">
        These solutions are written into the import file, so there is nothing to copy by hand.
        They come from your content, so they change when you edit it — re-export after editing.
      </p>

      <table className="escapp-table">
        <thead>
          <tr><th>#</th><th>Puzzle</th><th>Solution</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="escapp-id">{r.id}</td>
              <td>
                {r.title}
                <p className="help">{r.format}</p>
              </td>
              <td>
                {r.value
                  ? <code className="escapp-solution">{r.value}</code>
                  : <span className="tag tag-missing">cannot compute</span>}
                {r.warning && <p className="help warn">{r.warning}</p>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
