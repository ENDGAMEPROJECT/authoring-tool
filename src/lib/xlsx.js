/**
 * Spreadsheet import.
 *
 * ER2's content has always been authored in one master workbook and compiled by
 * scripts/download_from_excel.mjs. Translators and colleagues work in Excel, so
 * that path has to survive: this module is the browser-side counterpart.
 *
 * ExcelJS runs unchanged in the browser, including `worksheet.getImages()`,
 * which the ER2 script relies on to pull embedded images out of the sheets.
 *
 * STATUS: sheet discovery and generic row reading work. The per-sheet field
 * mapping below is the port surface — move the transforms over from
 * download_from_excel.mjs one sheet at a time, and keep this table as the only
 * place that knows ER2's sheet names.
 */
import ExcelJS from 'exceljs';

/**
 * How ER2's workbook maps onto schema file ids.
 * `{LANG}` is substituted with the upper-cased language code.
 */
export const SHEET_MAP = [
  { sheet: '__first__',            fileId: 'locales',    shape: 'i18nDotKeys' },
  { sheet: 'Puzzle 1 accounts {LANG}', fileId: 'accounts',   shape: 'rows', perLanguage: true },
  { sheet: 'Puzzle 1 posts {LANG}',    fileId: 'posts',      shape: 'rows', perLanguage: true },
  { sheet: 'Puzzle 2 {LANG}',          fileId: 'challenge2', shape: 'rows', perLanguage: true },
  { sheet: 'Puzzle 3 {LANG}',          fileId: 'challenge3', shape: 'rows', perLanguage: true, images: true },
  { sheet: 'Final {LANG}',             fileId: 'final',      shape: 'rows', perLanguage: true },
  { sheet: 'Feed',                     fileId: 'feed',       shape: 'rows', images: true },
  { sheet: 'ECHO Profile Posts',       fileId: 'postsEcho',  shape: 'rows', images: true },
  { sheet: 'App Hints',                fileId: 'hints',      shape: 'groupedRows' },
];

export async function readWorkbook(file) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  return wb;
}

/** Header row becomes object keys; blank rows are skipped. */
export function readSheet(workbook, name) {
  const sheet = workbook.getWorksheet(name);
  if (!sheet) return null;

  const headers = [];
  sheet.getRow(1).eachCell((cell, col) => { headers[col] = String(cell.value ?? '').trim(); });

  const rows = [];
  sheet.eachRow((row, n) => {
    if (n === 1) return;
    const obj = {};
    let any = false;
    row.eachCell((cell, col) => {
      const key = headers[col];
      if (!key) return;
      const v = cellText(cell);
      if (v !== '') any = true;
      obj[key] = v;
    });
    if (any) rows.push(obj);
  });
  return rows;
}

/** What the workbook actually contains, so the UI can report before importing. */
export function describeWorkbook(workbook, languages) {
  return SHEET_MAP.flatMap((m) => {
    const names = m.perLanguage
      ? languages.map((l) => m.sheet.replace('{LANG}', l.toUpperCase()))
      : [m.sheet === '__first__' ? workbook.worksheets[0]?.name : m.sheet];
    return names.filter(Boolean).map((name) => {
      const sheet = workbook.getWorksheet(name);
      return {
        sheet: name,
        fileId: m.fileId,
        found: !!sheet,
        rows: sheet ? Math.max(0, sheet.rowCount - 1) : 0,
        images: sheet ? sheet.getImages().length : 0,
      };
    });
  });
}

/**
 * Dot-notation i18n sheet (`nav.home`, `header.appName`, …) with one column per
 * language, expanded into the nested tree the engine consumes.
 */
export function readI18nSheet(workbook, languages) {
  const rows = readSheet(workbook, workbook.worksheets[0].name) ?? [];
  const keyCol = Object.keys(rows[0] ?? {})[0];
  const out = Object.fromEntries(languages.map((l) => [l, {}]));
  for (const row of rows) {
    const key = row[keyCol];
    if (!key) continue;
    for (const l of languages) {
      const v = row[l] ?? row[l.toUpperCase()];
      if (v != null && v !== '') setDotted(out[l], key, v);
    }
  }
  return out;
}

function setDotted(obj, dotted, value) {
  const keys = String(dotted).split('.');
  const last = keys.pop();
  let cur = obj;
  for (const k of keys) {
    if (cur[k] == null || typeof cur[k] !== 'object') cur[k] = {};
    cur = cur[k];
  }
  cur[last] = value;
}

/** Cells can hold rich text or formula results; normalise to a plain string. */
function cellText(cell) {
  const v = cell.value;
  if (v == null) return '';
  if (typeof v === 'object') {
    if (Array.isArray(v.richText)) return v.richText.map((r) => r.text).join('');
    if ('result' in v) return String(v.result ?? '');
    if ('text' in v) return String(v.text);
    if (v instanceof Date) return v.toISOString();
  }
  return String(v);
}
