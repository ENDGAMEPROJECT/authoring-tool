import React from 'react';

export default function ValidationPanel({ issues, onClose, onExportAnyway }) {
  const errors = issues.filter((i) => i.severity === 'error');
  const warnings = issues.filter((i) => i.severity === 'warning');
  return (
    <aside className="validation">
      <header>
        <strong>
          {errors.length} error{errors.length === 1 ? '' : 's'}, {warnings.length} warning{warnings.length === 1 ? '' : 's'}
        </strong>
        <button onClick={onClose}>close</button>
      </header>
      {!issues.length && <p className="ok">This room is exportable.</p>}
      {onExportAnyway && (
        <div className="blocked-export">
          <p>
            Export stopped because of the errors below. Some of these are in the room as it
            was published — a Serbian bot with no required indicator, for instance — so they
            may not be yours to fix. You can ship it as it is.
          </p>
          <button className="primary" onClick={onExportAnyway}>Export anyway</button>
        </div>
      )}
      <ul>
        {[...errors, ...warnings].map((i, n) => (
          <li key={n} className={i.severity}>
            <span className="where">{i.where}</span>
            {i.message}
          </li>
        ))}
      </ul>
    </aside>
  );
}
