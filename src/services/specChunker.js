const SECTION_HEADING = /^\s*(?:section\s+)?(\d{2}\s\d{2}\s\d{2})\s*(?:[—–:-]\s*|\s+)(.+?)\s*$/i;
const MEASUREMENT_UNIT_PREFIX = /^(?:mm|cm|m|km|in|inch|inches|ft|feet|yd|psi|ksi|kpa|mpa|gpa|kn|kg|lb|lbs)\b/i;
const CLAUSE_HEADING = /^\s*(?:clause\s+)?(\d+(?:\.\d+){1,3})\s*(?:[—–:-]\s*|\s+)([A-Z][^\r\n]+?)\s*$/;

function collectText(node, lines) {
  if (!node || typeof node !== 'object') {
    return;
  }

  if (node.type === 'text' && typeof node.text === 'string') {
    lines[lines.length - 1] = `${lines[lines.length - 1] ?? ''}${node.text}`;
    return;
  }

  if (Array.isArray(node.content)) {
    for (const child of node.content) {
      collectText(child, lines);
      if (['paragraph', 'heading', 'listItem'].includes(child?.type)) {
        lines.push('');
      }
    }
  }
}

function toPlainText(body) {
  if (typeof body === 'string') {
    const trimmed = body.trim();
    if (trimmed.startsWith('{')) {
      let parsed;
      try {
        parsed = JSON.parse(trimmed);
      } catch (error) {
        if (error instanceof SyntaxError) {
          throw new Error('The Confluence ADF body is not valid JSON.');
        }
        throw error;
      }
      return toPlainText(parsed);
    }
    return body;
  }

  const lines = [''];
  collectText(body, lines);
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function parseAdfBody(body) {
  if (typeof body === 'string') {
    const trimmed = body.trim();
    if (trimmed.startsWith('{')) {
      try {
        return JSON.parse(trimmed);
      } catch (error) {
        if (error instanceof SyntaxError) {
          throw new Error('The Confluence ADF body is not valid JSON.');
        }
        throw error;
      }
    }
  }
  return body;
}

function extractAdfHeadingSections(doc) {
  if (!doc || typeof doc !== 'object' || !Array.isArray(doc.content)) {
    return [];
  }
  const sections = [];
  let current = null;
  let headingIdx = 0;

  for (const node of doc.content) {
    if (node?.type === 'heading') {
      const lines = [''];
      collectText(node, lines);
      const headingText = lines.join('\n').trim();
      if (headingText) {
        if (current) {
          sections.push(current);
        }
        headingIdx += 1;
        current = {
          sectionNumber: `Section ${headingIdx}`,
          title: headingText,
          text: [headingText],
        };
      }
    } else {
      const lines = [''];
      collectText(node, lines);
      const blockText = lines.join('\n').trim();
      if (blockText) {
        if (!current) {
          headingIdx += 1;
          current = {
            sectionNumber: `Section ${headingIdx}`,
            title: 'General',
            text: [],
          };
        }
        current.text.push(blockText);
      }
    }
  }
  if (current) {
    sections.push(current);
  }
  return sections;
}

function chunkParagraphFallback(plainText) {
  const paragraphs = plainText.split(/\r?\n\s*\r?\n|\r?\n/).map((p) => p.trim()).filter(Boolean);
  if (paragraphs.length === 0) {
    return [];
  }
  const chunks = [];
  let buf = [];
  let bufLen = 0;
  let idx = 1;
  for (const p of paragraphs) {
    if (buf.length > 0 && bufLen + p.length + 1 > 800) {
      chunks.push({
        sectionNumber: `Section ${idx}`,
        title: `Section ${idx}`,
        text: buf,
      });
      idx += 1;
      buf = [];
      bufLen = 0;
    }
    buf.push(p);
    bufLen += p.length + 1;
  }
  if (buf.length > 0) {
    chunks.push({
      sectionNumber: `Section ${idx}`,
      title: `Section ${idx}`,
      text: buf,
    });
  }
  return chunks;
}

export function chunkSpecPage({ pageId, pageTitle, versionNumber, body }) {
  if (!pageId || !pageTitle || !Number.isInteger(versionNumber) || versionNumber < 1) {
    throw new Error('A page ID, page title, and positive page version are required.');
  }

  const parsedBody = parseAdfBody(body);
  const plainText = toPlainText(parsedBody);
  const lines = plainText.split(/\r?\n/);
  const sections = [];
  let current = null;

  for (const line of lines) {
    const clauseMatch = line.match(CLAUSE_HEADING);
    const validClause = clauseMatch && !MEASUREMENT_UNIT_PREFIX.test(clauseMatch[2]) ? clauseMatch : null;
    const match = line.match(SECTION_HEADING) ?? validClause;
    if (match) {
      if (current) {
        sections.push(current);
      }
      current = {
        sectionNumber: match[1],
        title: match[2],
        text: [line.trim()],
      };
    } else if (current && line.trim()) {
      current.text.push(line.trim());
    }
  }

  if (current) {
    sections.push(current);
  }

  const finalSections = sections.length > 0
    ? sections
    : (() => {
        const headingSections = extractAdfHeadingSections(parsedBody);
        if (headingSections.length > 1 || (headingSections.length === 1 && headingSections[0].title !== 'General')) {
          return headingSections;
        }
        return chunkParagraphFallback(plainText);
      })();

  return finalSections.map((section) => ({
    ...section,
    text: Array.isArray(section.text) ? section.text.join('\n') : String(section.text ?? ''),
    pageId,
    pageTitle,
    versionNumber,
  }));
}
