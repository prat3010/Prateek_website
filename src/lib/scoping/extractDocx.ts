import pako from 'pako';

const MAX_EXTRACTED_XML_BYTES = 5 * 1024 * 1024; // 5 MB safety guard per entry & cumulatively
const MAX_TOTAL_EXTRACTED_BYTES = 8 * 1024 * 1024; // 8 MB cumulative budget across all extracted XML parts
const MAX_CENTRAL_DIR_ENTRIES = 512;
const MAX_XML_PARTS = 20;
const INFLATE_LIMIT_SENTINEL = Symbol('INFLATE_LIMIT_EXCEEDED');

function decodeXmlEntities(xml: string): string {
  return xml.replace(/&(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);/g, (entity) => {
    switch (entity) {
      case '&amp;': return '&';
      case '&lt;': return '<';
      case '&gt;': return '>';
      case '&quot;': return '"';
      case '&apos;': return "'";
      default: {
        const isHex = entity[2] === 'x' || entity[2] === 'X';
        const code = Number.parseInt(entity.slice(isHex ? 3 : 2, -1), isHex ? 16 : 10);
        if (
          !Number.isFinite(code) ||
          code <= 0 ||
          code > 0x10ffff ||
          (code >= 0xd800 && code <= 0xdfff) ||
          (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d)
        ) {
          return '';
        }
        return String.fromCodePoint(code);
      }
    }
  });
}

function stripDeletedRuns(xml: string): string {
  const lower = xml.toLowerCase();
  const out: string[] = [];
  let cursor = 0;

  while (cursor < xml.length) {
    const start = lower.indexOf('<w:del', cursor);
    if (start === -1) {
      out.push(xml.slice(cursor));
      break;
    }

    const nextChar = lower[start + 6];
    if (nextChar !== '>' && nextChar !== ' ' && nextChar !== '\t' && nextChar !== '\n' && nextChar !== '\r' && nextChar !== '/') {
      out.push(xml.slice(cursor, start + 6));
      cursor = start + 6;
      continue;
    }

    const tagClose = xml.indexOf('>', start + 6);
    if (tagClose === -1) {
      out.push(xml.slice(cursor));
      break;
    }

    // Self-closing <w:del .../> does not consume following content
    if (xml[tagClose - 1] === '/') {
      out.push(xml.slice(cursor, start));
      cursor = tagClose + 1;
      continue;
    }

    const endTag = lower.indexOf('</w:del>', tagClose + 1);
    if (endTag === -1) {
      out.push(xml.slice(cursor, start));
      break;
    }

    out.push(xml.slice(cursor, start));
    cursor = endTag + 8;
  }

  return out.join('');
}

function stripXmlTagsLinear(xml: string): string {
  const out: string[] = [];
  let cursor = 0;
  while (cursor < xml.length) {
    const open = xml.indexOf('<', cursor);
    if (open === -1) {
      out.push(xml.slice(cursor));
      break;
    }
    const close = xml.indexOf('>', open + 1);
    if (close === -1) {
      out.push(xml.slice(cursor, open));
      break;
    }
    out.push(xml.slice(cursor, open));
    cursor = close + 1;
  }
  return out.join('');
}

function xmlToPlainText(xml: string): string {
  const withoutDeletions = stripDeletedRuns(xml);
  const withBreaks = withoutDeletions
    .replace(/<\/w:p>/gi, '\n')
    .replace(/<w:br\b[^>]*\/?>/gi, '\n')
    .replace(/<w:tab\b[^>]*\/?>/gi, ' ')
    .replace(/<\/w:tc>/gi, ' | ');

  return decodeXmlEntities(stripXmlTagsLinear(withBreaks))
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\uFFFD]/g, ' ')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export interface InflateResult {
  data: Uint8Array | null;
  exceeded: boolean;
}

export function inflateWithLimit(
  rawSlice: Uint8Array,
  maxBytes: number,
  options?: { raw?: boolean }
): InflateResult {
  const inflator = new pako.Inflate(options?.raw ? { raw: true } : undefined);
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  inflator.onData = (chunk: Uint8Array) => {
    totalBytes += chunk.byteLength;
    if (totalBytes > maxBytes) {
      throw INFLATE_LIMIT_SENTINEL;
    }
    chunks.push(chunk);
  };

  try {
    inflator.push(rawSlice, true);
  } catch (err) {
    if (err === INFLATE_LIMIT_SENTINEL) return { data: null, exceeded: true };
    return { data: null, exceeded: false };
  }

  if (inflator.err) return { data: null, exceeded: false };

  const out = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { data: out, exceeded: false };
}

/**
 * Extracts text from a `.docx` ZIP archive by locating `word/document.xml`
 * via the ZIP Central Directory (zero external dependencies; reuses installed `pako`).
 *
 * Returns `null` if the buffer is not a valid ZIP archive or lacks readable document XML.
 */
export function extractTextFromDocxBuffer(buffer: Buffer): string | null {
  if (!buffer || buffer.length < 22) return null;

  // Verify ZIP local file header signature (PK\x03\x04)
  if (buffer[0] !== 0x50 || buffer[1] !== 0x4b || buffer[2] !== 0x03 || buffer[3] !== 0x04) {
    return null;
  }

  // Locate End of Central Directory (EOCD) record scanning backwards (max comment size 65,535)
  const minEocdOffset = Math.max(0, buffer.length - 65557);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= minEocdOffset; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      const commentLen = buffer.readUInt16LE(i + 20);
      if (i + 22 + commentLen === buffer.length) {
        eocdOffset = i;
        break;
      }
    }
  }
  if (eocdOffset === -1) return null;

  const diskNo = buffer.readUInt16LE(eocdOffset + 4);
  const centralDirEntryCount = buffer.readUInt16LE(eocdOffset + 10);
  const centralDirSize = buffer.readUInt32LE(eocdOffset + 12);
  const centralDirOffset = buffer.readUInt32LE(eocdOffset + 16);
  if (diskNo !== 0) return null;
  if (centralDirEntryCount === 0 || centralDirEntryCount > MAX_CENTRAL_DIR_ENTRIES) return null;
  if (centralDirOffset === 0xffffffff || centralDirSize === 0xffffffff) return null;
  if (centralDirOffset + centralDirSize > eocdOffset) return null;

  let cursor = centralDirOffset;
  let totalExtractedBytes = 0;
  let mainDocText: string | null = null;
  const headerFooterParts: Array<{ kind: number; index: number; text: string }> = [];
  const seenOffsets = new Set<number>();

  for (let i = 0; i < centralDirEntryCount; i++) {
    if (cursor + 46 > eocdOffset) break;
    if (buffer.readUInt32LE(cursor) !== 0x02014b50) break;

    const flags = buffer.readUInt16LE(cursor + 8);
    const compressionMethod = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const fileNameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42);

    const fileNameStart = cursor + 46;
    const fileNameEnd = fileNameStart + fileNameLen;
    if (fileNameEnd > eocdOffset) break;

    const entryNameRaw = buffer.toString('utf-8', fileNameStart, fileNameEnd);
    const entryName = entryNameRaw.toLowerCase();
    cursor = fileNameEnd + extraLen + commentLen;

    const isMainDoc = entryName === 'word/document.xml';
    const hfMatch = /^word\/(header|footer)(\d*)\.xml$/.exec(entryName);
    if (!isMainDoc && !hfMatch) continue;
    if (isMainDoc && mainDocText !== null) continue;
    if (!isMainDoc && headerFooterParts.length >= MAX_XML_PARTS - 1) continue;

    // Skip encrypted or ZIP64-sentinel entries
    if ((flags & 0x01) !== 0) continue;
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localHeaderOffset === 0xffffffff) {
      continue;
    }

    const remainingBudget = MAX_TOTAL_EXTRACTED_BYTES - totalExtractedBytes;
    const entryMaxBytes = Math.min(MAX_EXTRACTED_XML_BYTES, remainingBudget);
    if (entryMaxBytes <= 0) break;
    if (uncompressedSize > entryMaxBytes || compressedSize > MAX_EXTRACTED_XML_BYTES) {
      continue;
    }

    if (seenOffsets.has(localHeaderOffset)) continue;
    if (localHeaderOffset + 30 > centralDirOffset) continue;
    if (buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue;

    const localMethod = buffer.readUInt16LE(localHeaderOffset + 8);
    const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    if (localMethod !== compressionMethod || localNameLen !== fileNameLen) continue;

    const localNameStart = localHeaderOffset + 30;
    const localNameEnd = localNameStart + localNameLen;
    if (localNameEnd > centralDirOffset) continue;
    if (buffer.toString('utf-8', localNameStart, localNameEnd).toLowerCase() !== entryName) continue;

    const dataStart = localNameEnd + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > centralDirOffset) continue;

    seenOffsets.add(localHeaderOffset);
    const rawSlice = buffer.subarray(dataStart, dataEnd);
    let xmlBytes: Uint8Array | null = null;

    try {
      if (compressionMethod === 0) {
        if (rawSlice.byteLength > entryMaxBytes) continue;
        xmlBytes = rawSlice;
      } else if (compressionMethod === 8) {
        const res = inflateWithLimit(rawSlice, entryMaxBytes, { raw: true });
        if (res.exceeded || !res.data) continue;
        xmlBytes = res.data;
      } else {
        continue;
      }
    } catch {
      continue;
    }

    if (!xmlBytes || xmlBytes.byteLength > entryMaxBytes) continue;
    totalExtractedBytes += xmlBytes.byteLength;
    const xmlStr = Buffer.from(xmlBytes.buffer, xmlBytes.byteOffset, xmlBytes.byteLength).toString('utf-8');
    const plainText = xmlToPlainText(xmlStr);
    if (!plainText) continue;

    if (isMainDoc) {
      mainDocText = plainText;
    } else if (hfMatch) {
      headerFooterParts.push({
        kind: hfMatch[1] === 'header' ? 0 : 1,
        index: hfMatch[2] ? Number.parseInt(hfMatch[2], 10) : 0,
        text: plainText,
      });
    }
  }

  if (mainDocText === null) return null;
  headerFooterParts.sort((a, b) => a.kind - b.kind || a.index - b.index);
  const parts = [mainDocText, ...headerFooterParts.map((p) => p.text)];
  const combined = parts.filter(Boolean).join('\n\n').trim();
  return combined.length > 0 ? combined : null;
}
