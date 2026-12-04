/**
 * What the editor is doing, while it is doing it.
 *
 * Exporting takes a few seconds: several megabytes of app to read, unpack and
 * compress again, in the browser. That used to be a line of small text under
 * the header, which is easy to miss — so the page looked as though the button
 * had done nothing, and the natural response is to press it again.
 *
 * This takes the screen instead, and shows real progress where there is any:
 * JSZip reports as it compresses, which is most of the wait.
 */
export default function BusyOverlay({ label, percent }) {
  if (!label) return null;
  const known = typeof percent === 'number' && percent > 0;
  return (
    <div className="busy-overlay" role="status" aria-live="polite">
      <div className="busy-card">
        <div className="busy-ring" aria-hidden="true" />
        <p className="busy-label">{label}</p>
        <div className={`busy-bar ${known ? '' : 'indeterminate'}`}>
          <span style={known ? { width: `${Math.min(100, Math.round(percent))}%` } : undefined} />
        </div>
        {known && <p className="busy-percent">{Math.round(percent)}%</p>}
        <p className="busy-hint">Keep this tab open — the file is built here, in your browser.</p>
      </div>
    </div>
  );
}
