import sharp from 'sharp';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_SIDE = 1600;
const THUMB_SIDE = 480;

export type ImageFormat = { mime: 'image/jpeg'; ext: 'jpg' } | { mime: 'image/png'; ext: 'png' };

/** Identifies a file by its first bytes, never by its name (MED-02). */
export function sniffImage(bytes: Buffer): ImageFormat | null {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: 'image/png', ext: 'png' };
  return null;
}

/**
 * Re-encodes an image for sending: metadata stripped, sRGB, longest side capped,
 * compressed (MED-03). Re-encoding also drops anything hidden in the original file.
 */
export async function optimiseImage(original: Buffer, format: ImageFormat) {
  const base = sharp(original, { failOn: 'error' }).rotate().toColourspace('srgb');
  const resized = base.clone().resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true });
  const optimised =
    format.ext === 'jpg'
      ? await resized.jpeg({ quality: 82, mozjpeg: true }).toBuffer({ resolveWithObject: true })
      : await resized.png({ compressionLevel: 9, palette: true }).toBuffer({ resolveWithObject: true });
  const thumbnail = await base
    .clone()
    .resize({ width: THUMB_SIDE, height: THUMB_SIDE, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 76 })
    .toBuffer();
  return { data: optimised.data, width: optimised.info.width, height: optimised.info.height, thumbnail };
}
