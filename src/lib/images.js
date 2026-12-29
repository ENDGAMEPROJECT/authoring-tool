/**
 * In-browser image pipeline. Mandatory, not optional.
 *
 * The ER2 originals are 136 MB across 137 files — avatars shipped as 2-3 MB
 * PNGs. Since images are bundled into the room zip, every upload gets resized
 * and re-encoded to WebP here. Canvas re-encoding also drops EXIF, which
 * matters when teachers upload photos from a phone.
 */
import { mediaProfiles } from './schema.js';

export async function processImage(file, profileName = 'post') {
  const profiles = mediaProfiles();
  const profile = profiles[profileName] ?? profiles.post ?? { maxEdge: 1200, quality: 0.8 };
  const bitmap = await createImageBitmap(file);

  const scale = Math.min(1, profile.maxEdge / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();

  const blob = await new Promise((res) => canvas.toBlob(res, 'image/webp', profile.quality));
  if (!blob) throw new Error('Could not convert this picture.');
  return {
    blob,
    width: w,
    height: h,
    originalBytes: file.size,
    bytes: blob.size,
    name: safeName(file.name, 'webp'),
    wasGif: file.type === 'image/gif' || /\.gif$/i.test(file.name),
  };
}

/**
 * ER2 already has two filename hazards in public/assets: a non-ASCII name
 * created on macOS (`aarniometsä.png`, almost certainly NFD, which breaks on
 * NFC-serving Linux hosts) and four extensionless files that depend on MIME
 * sniffing. Neither is allowed through here.
 */
export function safeName(name, forceExt) {
  const base = name.replace(/\.[^.]*$/, '');
  const slug = base
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'asset';
  return `${slug}.${forceExt}`;
}

/** Strip the leading `media/` folder when looking up a bundled image in `project.media`. */
export const mediaKey = (value) =>
  typeof value === 'string' && value.startsWith('media/') ? value.slice('media/'.length) : value;

/**
 * Pick a filename not already taken by a different picture in `existing`.
 * Appends `-2`, `-3`, … before the extension on collision.
 */
export async function uniqueMediaName(name, blob, existing) {
  if (!existing || !Object.hasOwn(existing, name)) return name;
  if (await sameBlob(existing[name], blob)) return name;
  const dot = name.lastIndexOf('.');
  const stem = dot === -1 ? name : name.slice(0, dot);
  const ext = dot === -1 ? '' : name.slice(dot);
  for (let n = 2; ; n += 1) {
    const candidate = `${stem}-${n}${ext}`;
    if (!Object.hasOwn(existing, candidate)) return candidate;
    if (await sameBlob(existing[candidate], blob)) return candidate;
  }
}

async function sameBlob(a, b) {
  if (a === b) return true;
  if (!a || !b || a.size !== b.size) return false;
  const [ab, bb] = await Promise.all([a.arrayBuffer(), b.arrayBuffer()]);
  const ua = new Uint8Array(ab);
  const ub = new Uint8Array(bb);
  for (let i = 0; i < ua.length; i += 1) {
    if (ua[i] !== ub[i]) return false;
  }
  return true;
}

export const formatBytes = (n) =>
  n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`;
