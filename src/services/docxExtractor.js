import { inflateRawSync } from 'zlib';

const MAX_DOCX_TEXT_CHARS = 15000;
const LOCAL_FILE_HEADER_SIG = 0x04034b50;

function decodeXmlEntities(raw) {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number.parseInt(num, 10)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)));
}

function xmlToParagraphText(xml) {
  const paragraphs = [];
  const pMatches = xml.match(/<w:p\b[\s\S]*?<\/w:p>/g) ?? [xml];
  for (const p of pMatches) {
    const runs = [];
    for (const tMatch of p.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)) {
      runs.push(decodeXmlEntities(tMatch[1]));
    }
    const line = runs.join('').replace(/\s+/g, ' ').trim();
    if (line) {
      paragraphs.push(line);
    }
  }
  return paragraphs.join('\n').trim().slice(0, MAX_DOCX_TEXT_CHARS);
}

export function extractDocxText(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 30 || buffer.readUInt32LE(0) !== LOCAL_FILE_HEADER_SIG) {
    return { text: '', hasText: false, error: 'Not a valid DOCX/ZIP file.' };
  }

  let offset = 0;
  while (offset + 30 <= buffer.length) {
    const sig = buffer.readUInt32LE(offset);
    if (sig !== LOCAL_FILE_HEADER_SIG) {
      break;
    }
    const compressionMethod = buffer.readUInt16LE(offset + 8);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const fileNameLen = buffer.readUInt16LE(offset + 26);
    const extraLen = buffer.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + fileNameLen + extraLen;

    if (dataStart + compressedSize > buffer.length) {
      return { text: '', hasText: false, error: 'Corrupt or data-descriptor DOCX archive.' };
    }
    const fileName = buffer.subarray(nameStart, nameStart + fileNameLen).toString('utf8');
    if (fileName === 'word/document.xml') {
      const payload = buffer.subarray(dataStart, dataStart + compressedSize);
      try {
        const xmlBytes = compressionMethod === 8
          ? inflateRawSync(payload)
          : compressionMethod === 0
            ? payload
            : null;
        if (!xmlBytes) {
          return { text: '', hasText: false, error: `Unsupported ZIP compression method ${compressionMethod}.` };
        }
        const text = xmlToParagraphText(xmlBytes.toString('utf8'));
        return { text, hasText: text.length > 0, error: null };
      } catch (err) {
        return { text: '', hasText: false, error: `DOCX decompression failed: ${err.message}` };
      }
    }
    offset = dataStart + compressedSize;
  }

  return { text: '', hasText: false, error: 'word/document.xml not found in DOCX.' };
}
