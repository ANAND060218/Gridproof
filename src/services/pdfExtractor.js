import { inflateSync } from 'zlib';

const MAX_PDF_TEXT_CHARS = 12000;

function decodePdfLiteral(raw) {
  return raw
    .replace(/\\([()\\])/g, '$1')
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, ' ')
    .replace(/\\t/g, ' ')
    .replace(/\\([0-7]{1,3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)));
}

function decodePdfHex(hex) {
  const clean = hex.replace(/\s+/g, '');
  if (!clean || clean.length % 2 !== 0) {
    return '';
  }
  const bytes = Buffer.from(clean, 'hex');
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let out = '';
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      out += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    }
    return out;
  }
  return bytes.toString('utf8');
}

function extractTextFromContentStream(streamText) {
  const chunks = [];
  const btBlocks = streamText.match(/BT[\s\S]*?ET/g) ?? [streamText];

  for (const block of btBlocks) {
    const opRegex = /\(((?:\\.|[^\\()])*)\)\s*(?:Tj|'|")|\[((?:\\.|[^\]])*)\]\s*TJ|<([0-9A-Fa-f\s]+)>\s*Tj/g;
    let match;
    while ((match = opRegex.exec(block)) !== null) {
      if (match[1] !== undefined) {
        chunks.push(decodePdfLiteral(match[1]));
      } else if (match[2] !== undefined) {
        const inner = [];
        const innerRegex = /\(((?:\\.|[^\\()])*)\)|<([0-9A-Fa-f\s]+)>/g;
        let innerMatch;
        while ((innerMatch = innerRegex.exec(match[2])) !== null) {
          if (innerMatch[1] !== undefined) {
            inner.push(decodePdfLiteral(innerMatch[1]));
          } else if (innerMatch[2] !== undefined) {
            inner.push(decodePdfHex(innerMatch[2]));
          }
        }
        if (inner.length > 0) {
          chunks.push(inner.join(''));
        }
      } else if (match[3] !== undefined) {
        chunks.push(decodePdfHex(match[3]));
      }
    }
  }

  // Keep ASCII printable plus valid metric/engineering Unicode symbols (″, °, ±, —, –)
  return chunks
    .join(' ')
    .replace(/[^\x20-\x7E\n\u00B0\u00B1\u2013\u2014\u2033]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractPdfText(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8) {
    return { text: '', hasText: false, isScannedLikely: false, unsupportedReason: null };
  }

  const header = buffer.subarray(0, 8).toString('latin1');
  if (!header.includes('%PDF-')) {
    return { text: '', hasText: false, isScannedLikely: false, unsupportedReason: 'Not a valid PDF header.' };
  }

  const rawLatin1 = buffer.toString('latin1');
  if (/\/Encrypt\b/.test(rawLatin1)) {
    return { text: '', hasText: false, isScannedLikely: false, unsupportedReason: 'Encrypted PDF cannot be parsed.' };
  }

  const extractedParts = [];
  let streamErrors = 0;
  let hasImageStreams = false;
  const streamRegex = /<<([\s\S]*?)>>\s*stream\r?\n([\s\S]*?)\r?\n?endstream/g;
  let match;

  while ((match = streamRegex.exec(rawLatin1)) !== null) {
    const dict = match[1];
    const bodyLatin1 = match[2];
    const streamBytes = Buffer.from(bodyLatin1, 'latin1');

    let decoded = null;
    if (/\/FlateDecode\b/.test(dict)) {
      try {
        decoded = inflateSync(streamBytes).toString('latin1');
      } catch {
        streamErrors += 1;
        decoded = null;
      }
    } else if (/\/DCTDecode\b|\/JPXDecode\b|\/CCITTFaxDecode\b/.test(dict)) {
      hasImageStreams = true;
    } else {
      decoded = bodyLatin1;
    }

    if (decoded && /Tj|TJ/.test(decoded)) {
      const part = extractTextFromContentStream(decoded);
      if (part) {
        extractedParts.push(part);
      }
    }
  }

  const text = extractedParts.join('\n').replace(/\s+/g, ' ').trim().slice(0, MAX_PDF_TEXT_CHARS);
  const hasText = text.length > 0;
  const isScannedLikely = !hasText && (hasImageStreams || streamErrors === 0);
  const unsupportedReason = !hasText && streamErrors > 0 && !hasImageStreams
    ? 'Unsupported PDF stream encoding (object stream or CID font).'
    : null;

  return {
    text,
    hasText,
    isScannedLikely,
    unsupportedReason,
  };
}
