export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const mime = /^image\/[a-z0-9][a-z0-9.+_-]*(?:;\s*charset=[a-z0-9_-]+)?$/i;
export const isImageMimeType = (value: string): boolean => mime.test(value);

function matchesHeader(type: string, head: string): boolean {
  switch (type) {
    case 'image/png':
    case 'image/apng': return head.startsWith('\x89PNG\r\n\x1a\n');
    case 'image/jpeg':
    case 'image/jpg':
    case 'image/pjpeg': return head.startsWith('\xff\xd8\xff');
    case 'image/gif': return head.startsWith('GIF87a') || head.startsWith('GIF89a');
    case 'image/webp': return head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP';
    case 'image/bmp': return head.startsWith('BM');
    case 'image/svg+xml': {
      // XML declarations, comments and doctypes can precede the root. The browser
      // verifies the full decoded image on insertion; the document check stays bounded.
      return /^(?:\xef\xbb\xbf)?\s*<(?:svg\b|\?xml\b|!--|!DOCTYPE\s+svg\b)/i.test(head)
        || head.startsWith('\xff\xfe') || head.startsWith('\xfe\xff');
    }
    default: return true; // Additional browser-supported image/* formats may be imported.
  }
}

/** FileReader data URLs are self-contained. Count decoded bytes before scanning the payload. */
export function imageSourceError(source: unknown): string | null {
  if (typeof source !== 'string' || !source.startsWith('data:')) return '仅支持嵌入的本地图片数据';
  const end = source.indexOf(',');
  if (end < 0 || !source.slice(0, end).toLowerCase().endsWith(';base64')) return '图片必须使用 base64 数据';
  const mediaType = source.slice(5, end - ';base64'.length);
  if (!isImageMimeType(mediaType)) return '数据类型必须是图片';
  const encoded = source.slice(end + 1);
  const padding = encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0;
  const digits = encoded.length - padding;
  if (Math.floor(digits * 3 / 4) > MAX_IMAGE_BYTES) return '每张图片不能超过 5 MiB';
  if (digits < 2 || digits % 4 === 1 || (padding > 0 && encoded.length % 4 !== 0)
      || /[^A-Za-z0-9+/]/.test(encoded.slice(0, digits))) return '图片的 base64 数据无效';
  const head = atob(encoded.slice(0, 256));
  return matchesHeader(mediaType.split(';')[0].toLowerCase(), head) ? null : '图片内容与文件类型不符';
}
