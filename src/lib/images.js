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

export const formatBytes = (n) =>
  n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`;

/* ---- Where an uploaded file lives -----------------------------------------

   The media store is keyed by bare file name ("logo.webp"), and the bundle
   writes it to content/media/logo.webp. What the content must REFER to is
   "media/logo.webp": the engine resolves that against the bundle, and
   anything else against the page, where the file is not. A bare name is why a
   teacher's logo looked right in the editor and came out broken in the game.
*/
export const MEDIA_PREFIX = 'media/';

/** The store's key for a reference, old-style (bare) or new ("media/x.webp"). */
export const mediaKey = (ref) =>
  typeof ref === 'string' ? ref.replace(/^(content\/)?media\//, '') : ref;

/** What the content should say for a file now in the store under `name`. */
export const mediaRef = (name) => `${MEDIA_PREFIX}${mediaKey(name)}`;

/**
 * A name no other file is using. Two teachers' photo.png are two pictures;
 * keyed by name alone, the second quietly replaced the first everywhere in
 * the room.
 */
export function freeMediaName(name, taken) {
  if (!taken || !Object.prototype.hasOwnProperty.call(taken, name)) return name;
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  for (let n = 2; ; n++) {
    const candidate = `${stem}-${n}${ext}`;
    if (!Object.prototype.hasOwnProperty.call(taken, candidate)) return candidate;
  }
}
