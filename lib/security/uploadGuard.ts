/**
 * Shared server-side upload validation (magic bytes + extension/size allow-list).
 * Blocks spoofed uploads such as `selfie.jpg.php`, `.svg`, `.html`, `.js`, etc.
 */

export const MAX_IMAGE_BYTES = 25 * 1024 * 1024; // 25 MB (covers raw/HEIC before WebP compression)
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB

const ALLOWED_IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'heic', 'heif', 'ico']);
const ALLOWED_VIDEO_EXTS = new Set(['mp4', 'mov', 'webm', 'm4v']);
const FORBIDDEN_EXTS = new Set([
  'php', 'phtml', 'phar', 'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx',
  'html', 'htm', 'xhtml', 'svg', 'xml', 'sh', 'bash', 'exe', 'dll',
  'bat', 'cmd', 'ps1', 'py', 'rb', 'pl', 'cgi', 'asp', 'aspx', 'jsp',
]);

export type DetectedUploadKind = 'image' | 'video' | 'ico';

export interface UploadValidationResult {
  ok: boolean;
  kind?: DetectedUploadKind;
  detectedExt?: string;
  error?: string;
}

/** Detect true file format from leading magic bytes — never trust client MIME or filename alone. */
export function detectMagicFormat(buf: Buffer): { kind: DetectedUploadKind; ext: string } | null {
  if (buf.length < 4) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { kind: 'image', ext: 'jpg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
    buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
  ) {
    return { kind: 'image', ext: 'png' };
  }
  // GIF: GIF87a / GIF89a
  if (buf.length >= 6 && buf.subarray(0, 6).toString('ascii').match(/^GIF8[79]a$/)) {
    return { kind: 'image', ext: 'gif' };
  }
  // WebP: RIFF....WEBP
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { kind: 'image', ext: 'webp' };
  }
  // ICO: 00 00 01 00
  if (buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00) {
    return { kind: 'ico', ext: 'ico' };
  }
  // WebM / Matroska: 1A 45 DF A3
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return { kind: 'video', ext: 'webm' };
  }
  // ISO BMFF (AVIF, HEIC, HEIF, MP4, MOV): ....ftyp<brand>
  if (buf.length >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buf.subarray(8, 12).toString('ascii').toLowerCase();
    if (brand === 'avif' || brand === 'avis') return { kind: 'image', ext: 'avif' };
    if (['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(brand)) {
      return { kind: 'image', ext: 'heic' };
    }
    if (['isom', 'iso2', 'mp41', 'mp42', 'avc1', 'qt  ', 'm4v '].includes(brand)) {
      return { kind: 'video', ext: 'mp4' };
    }
  }

  return null;
}

export function validateUploadedFile(fileName: string, buf: Buffer): UploadValidationResult {
  const cleanName = (fileName || '').trim();
  if (!cleanName || buf.length === 0) {
    return { ok: false, error: 'Empty or invalid file.' };
  }

  // Reject any segment with a dangerous/executable extension (blocks `selfie.jpg.php`, `a.php.jpg`, etc.)
  const parts = cleanName.toLowerCase().split('.').slice(1);
  if (parts.length === 0) {
    return { ok: false, error: 'File must have a valid image or video extension.' };
  }
  for (const seg of parts) {
    if (FORBIDDEN_EXTS.has(seg)) {
      return { ok: false, error: `Blocked file type (.${seg}).` };
    }
  }

  const finalExt = parts[parts.length - 1];
  if (!ALLOWED_IMAGE_EXTS.has(finalExt) && !ALLOWED_VIDEO_EXTS.has(finalExt)) {
    return { ok: false, error: `Unsupported file extension (.${finalExt}).` };
  }

  const detected = detectMagicFormat(buf);
  if (!detected) {
    return { ok: false, error: 'File content does not match a valid image or video format.' };
  }

  const maxBytes = detected.kind === 'video' ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
  if (buf.length > maxBytes) {
    return { ok: false, error: `File exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))}MB).` };
  }

  return { ok: true, kind: detected.kind, detectedExt: detected.ext };
}
