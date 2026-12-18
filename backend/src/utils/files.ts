export interface DetectedFileType {
  mime: string;
  ext: string;
  kind: 'IMAGE' | 'VIDEO';
  maxBytes: number;
}

const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const VIDEO_MAX_BYTES = 25 * 1024 * 1024;

function startsWith(buffer: Buffer, bytes: number[], offset = 0): boolean {
  if (buffer.length < offset + bytes.length) return false;
  return bytes.every((byte, index) => buffer[offset + index] === byte);
}

function ascii(buffer: Buffer, offset: number, length: number): string {
  if (buffer.length < offset + length) return '';
  return buffer.subarray(offset, offset + length).toString('latin1');
}

/**
 * Detect the real file type from its bytes. Extensions and client MIME types are ignored.
 */
export function detectFileType(buffer: Buffer): DetectedFileType | null {
  if (startsWith(buffer, [0xff, 0xd8, 0xff])) {
    return { mime: 'image/jpeg', ext: 'jpg', kind: 'IMAGE', maxBytes: IMAGE_MAX_BYTES };
  }
  if (startsWith(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { mime: 'image/png', ext: 'png', kind: 'IMAGE', maxBytes: IMAGE_MAX_BYTES };
  }
  if (startsWith(buffer, [0x47, 0x49, 0x46, 0x38])) {
    return { mime: 'image/gif', ext: 'gif', kind: 'IMAGE', maxBytes: IMAGE_MAX_BYTES };
  }
  if (ascii(buffer, 0, 4) === 'RIFF' && ascii(buffer, 8, 4) === 'WEBP') {
    return { mime: 'image/webp', ext: 'webp', kind: 'IMAGE', maxBytes: IMAGE_MAX_BYTES };
  }
  if (ascii(buffer, 4, 4) === 'ftyp') {
    const brand = ascii(buffer, 8, 4);
    if (['isom', 'iso2', 'mp41', 'mp42', 'avc1', 'M4V ', 'qt  ', 'MSNV', 'dash'].includes(brand)) {
      return { mime: 'video/mp4', ext: 'mp4', kind: 'VIDEO', maxBytes: VIDEO_MAX_BYTES };
    }
  }
  if (startsWith(buffer, [0x1a, 0x45, 0xdf, 0xa3])) {
    return { mime: 'video/webm', ext: 'webm', kind: 'VIDEO', maxBytes: VIDEO_MAX_BYTES };
  }
  return null;
}

/** Only plain image types are accepted for book covers and profile avatars. */
export function detectImageType(buffer: Buffer): DetectedFileType | null {
  const type = detectFileType(buffer);
  return type && type.kind === 'IMAGE' ? type : null;
}
