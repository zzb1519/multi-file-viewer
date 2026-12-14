export interface MhtmlImage {
  keys: string[];
  mimeType: string;
  bytes: Uint8Array;
}

export interface MhtmlDocument {
  html: string;
  images: MhtmlImage[];
}

interface MimePart {
  headers: Map<string, string>;
  body: string;
}

/** Decode the HTML and inline images from a browser-safe MHTML/Confluence export. */
export function parseMhtml(buffer: ArrayBuffer): MhtmlDocument | undefined {
  const source = bytesToBinaryString(new Uint8Array(buffer));
  const headerEnd = findHeaderEnd(source);
  if (headerEnd < 0) return undefined;

  const headers = parseHeaders(source.slice(0, headerEnd));
  const contentType = headers.get('content-type') ?? '';
  if (!/^multipart\/related\b/i.test(contentType)) return undefined;
  const boundary = /(?:^|;)\s*boundary\s*=\s*(?:"([^"]+)"|'([^']+)'|([^;\s]+))/i.exec(contentType);
  const marker = boundary?.[1] ?? boundary?.[2] ?? boundary?.[3];
  if (!marker) throw new Error('MHTML preview failed: the MIME boundary is missing.');

  const parts = source.slice(headerEnd + headerSeparatorLength(source, headerEnd))
    .split(`--${marker}`)
    .slice(1)
    .filter(part => !/^--\s*$/.test(part.trim()))
    .map(parsePart)
    .filter((part): part is MimePart => Boolean(part));

  const htmlPart = parts.find(part => /^text\/html\b/i.test(part.headers.get('content-type') ?? ''));
  if (!htmlPart) throw new Error('MHTML preview failed: the archive does not contain an HTML document.');
  const htmlType = htmlPart.headers.get('content-type') ?? '';
  const charset = /(?:^|;)\s*charset\s*=\s*(?:"([^"]+)"|'([^']+)'|([^;\s]+))/i.exec(htmlType);
  const htmlBytes = decodeTransferEncoding(htmlPart.body, htmlPart.headers.get('content-transfer-encoding'));
  const html = decodeText(htmlBytes, charset?.[1] ?? charset?.[2] ?? charset?.[3] ?? 'utf-8');

  const images = parts.flatMap(part => {
    const mimeType = part.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase() ?? '';
    if (!mimeType.startsWith('image/')) return [];
    const keys = [
      part.headers.get('content-id')?.replace(/^\s*<|>\s*$/g, ''),
      part.headers.get('content-location')
    ].filter((key): key is string => Boolean(key));
    return keys.length ? [{ keys, mimeType, bytes: decodeTransferEncoding(part.body, part.headers.get('content-transfer-encoding')) }] : [];
  });

  return { html, images };
}

export function inlineMhtmlImages(html: string, images: MhtmlImage[], sanitize: (html: string) => string): string {
  const resources = new Map<string, string>();
  images.forEach(image => {
    const dataUrl = `data:${image.mimeType};base64,${bytesToBase64(image.bytes)}`;
    image.keys.forEach(key => {
      resourceKeys(key).forEach(normalized => resources.set(normalized, dataUrl));
    });
  });

  // DOMPurify correctly removes cid: URLs as unsafe schemes. Resolve archive-local
  // image references first, replace them with inert data attributes, then sanitize.
  const source = document.createElement('template');
  source.innerHTML = html;
  const htmlLocation = source.content.querySelector<HTMLBaseElement>('base[href]')?.href;
  const imageUrls: string[] = [];
  source.content.querySelectorAll<HTMLImageElement>('img[src]').forEach(image => {
    const source = image.getAttribute('src');
    if (!source || /^(?:data:|https?:|blob:)/i.test(source)) return;
    const match = lookupResource(resources, source, htmlLocation);
    if (!match) {
      image.removeAttribute('src');
      return;
    }
    const index = imageUrls.push(match) - 1;
    image.setAttribute('data-mfv-resource', String(index));
    image.removeAttribute('src');
  });

  const template = document.createElement('template');
  template.innerHTML = sanitize(source.innerHTML);
  template.content.querySelectorAll<HTMLImageElement>('img[data-mfv-resource]').forEach(image => {
    const index = Number(image.getAttribute('data-mfv-resource'));
    const dataUrl = imageUrls[index];
    image.removeAttribute('data-mfv-resource');
    if (dataUrl) image.src = dataUrl;
    else image.removeAttribute('src');
  });
  template.content.querySelectorAll('base').forEach(base => base.remove());
  return template.innerHTML;
}

function lookupResource(resources: Map<string, string>, source: string, base?: string): string | undefined {
  const candidates = resourceKeys(source);
  if (base) {
    try { candidates.push(...resourceKeys(new URL(source, base).href)); } catch { /* relative path without a valid base */ }
  }
  for (const key of candidates) {
    const match = resources.get(key);
    if (match) return match;
  }
  return undefined;
}

function resourceKeys(value: string): string[] {
  const raw = value.trim().replace(/^cid:/i, '').replace(/^<|>$/g, '');
  const keys = new Set([raw.toLowerCase()]);
  try {
    const url = new URL(raw);
    keys.add(url.href.toLowerCase());
    keys.add(decodeURIComponent(url.href).toLowerCase());
    keys.add(decodeURIComponent(url.pathname.split('/').pop() ?? '').toLowerCase());
    keys.add((url.pathname.split('/').pop() ?? '').toLowerCase());
  } catch {
    const path = raw.split(/[?#]/, 1)[0].replace(/\\/g, '/');
    keys.add(path.split('/').pop()?.toLowerCase() ?? '');
    try { keys.add(decodeURIComponent(path).split('/').pop()?.toLowerCase() ?? ''); } catch { /* malformed escape in archive path */ }
  }
  return Array.from(keys).filter(Boolean);
}

function parsePart(part: string): MimePart | undefined {
  const trimmed = part.replace(/^\r?\n/, '').replace(/\r?\n$/, '');
  const headerEnd = findHeaderEnd(trimmed);
  if (headerEnd < 0) return undefined;
  return {
    headers: parseHeaders(trimmed.slice(0, headerEnd)),
    body: trimmed.slice(headerEnd + headerSeparatorLength(trimmed, headerEnd))
  };
}

function parseHeaders(source: string): Map<string, string> {
  const headers = new Map<string, string>();
  const unfolded = source.replace(/\r?\n[\t ]+/g, ' ');
  unfolded.split(/\r?\n/).forEach(line => {
    const colon = line.indexOf(':');
    if (colon <= 0) return;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    headers.set(key, headers.has(key) ? `${headers.get(key)} ${value}` : value);
  });
  return headers;
}

function decodeTransferEncoding(body: string, encoding = ''): Uint8Array {
  if (/^base64$/i.test(encoding.trim())) {
    const binary = atob(body.replace(/\s/g, ''));
    return Uint8Array.from(binary, character => character.charCodeAt(0));
  }
  if (/^quoted-printable$/i.test(encoding.trim())) {
    const bytes: number[] = [];
    for (let index = 0; index < body.length; index += 1) {
      const character = body[index];
      if (character === '=' && body[index + 1] === '\r' && body[index + 2] === '\n') {
        index += 2;
      } else if (character === '=' && body[index + 1] === '\n') {
        index += 1;
      } else if (character === '=' && /^[\da-f]{2}$/i.test(body.slice(index + 1, index + 3))) {
        bytes.push(Number.parseInt(body.slice(index + 1, index + 3), 16));
        index += 2;
      } else {
        bytes.push(body.charCodeAt(index) & 0xff);
      }
    }
    return Uint8Array.from(bytes);
  }
  return Uint8Array.from(body, character => character.charCodeAt(0) & 0xff);
}

function decodeText(bytes: Uint8Array, charset: string): string {
  try { return new TextDecoder(charset).decode(bytes); }
  catch { return new TextDecoder('utf-8').decode(bytes); }
}

function bytesToBinaryString(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let result = '';
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    result += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return result;
}

function bytesToBase64(bytes: Uint8Array): string {
  return btoa(bytesToBinaryString(bytes));
}

function findHeaderEnd(source: string): number {
  const crlf = source.indexOf('\r\n\r\n');
  const lf = source.indexOf('\n\n');
  if (crlf < 0) return lf;
  if (lf < 0) return crlf;
  return Math.min(crlf, lf);
}

function headerSeparatorLength(source: string, index: number): number {
  return source.startsWith('\r\n\r\n', index) ? 4 : 2;
}
