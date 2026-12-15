import fs from 'node:fs';
import path from 'node:path';

const PROJECT_DIR = '/Users/k20250381/Documents/leap game';
const RAW_PATH = path.join(PROJECT_DIR, 'scripts/leap_raw.json');
const OUT_PATH = path.join(PROJECT_DIR, 'public/data/leap-words.json');

/**
 * Join PDF line breaks cleanly:
 * - No extra space between Japanese characters or fullwidth punctuation
 * - Preserve space when joining ASCII/English tokens across wrapped lines
 */
function joinPdfLines(raw) {
  const lines = raw
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return '';

  let acc = lines[0];
  for (let i = 1; i < lines.length; i++) {
    const next = lines[i];
    const prevChar = acc[acc.length - 1];
    const nextChar = next[0];
    const isAsciiWord = (ch) => /[A-Za-z0-9]/.test(ch);
    const needsSpace =
      (isAsciiWord(prevChar) && isAsciiWord(nextChar)) ||
      (prevChar === ',' && isAsciiWord(nextChar)) ||
      (isAsciiWord(prevChar) && nextChar === '(') ||
      (prevChar === ')' && isAsciiWord(nextChar)) ||
      (prevChar === ']' && /^[①②③④⑤⑥⑦⑧⑨]/.test(nextChar));
    acc += (needsSpace ? ' ' : '') + next;
  }
  return acc.replace(/\s{2,}/g, ' ').trim();
}

function mapPos(tag) {
  switch (tag) {
    case '自':
    case '他':
    case '動':
    case '助':
      return { pos: 'v', posLabel: tag };
    case '名':
      return { pos: 'n', posLabel: '名' };
    case '形':
      return { pos: 'adj', posLabel: '形' };
    case '副':
      return { pos: 'adv', posLabel: '副' };
    case '前':
    case '接':
    case '代':
    case '熟':
      return { pos: 'other', posLabel: tag };
    default:
      return { pos: 'other', posLabel: tag || '他' };
  }
}

function replaceInlineCircledNums(text) {
  const map = { '①': '1', '②': '2', '③': '3', '④': '4', '⑤': '5', '⑥': '6', '⑦': '7', '⑧': '8', '⑨': '9' };
  return text.replace(/[①②③④⑤⑥⑦⑧⑨]/g, (ch) => map[ch] ?? ch);
}

function shortenSense(text) {
  let s = replaceInlineCircledNums(text.trim());
  s = s.replace(/〈[^〉]*〉|<[^>]*>/g, '').trim();
  s = s.replace(/（(?:いずれも|通例|主に|しばしば|形式|比較|最上)[^）]*）/g, '').trim();
  const parts = s
    .split(/[，、]/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length > 2 && s.length > 22) {
    s = parts.slice(0, 2).join('，');
  }
  if (s.length > 28) {
    const stripped = s.replace(/（[^）]{6,}）/g, '').trim();
    if (stripped.length >= 2) {
      s = stripped;
    }
  }
  return s || text.trim();
}

const CIRCLED_NUMS = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨'];

/**
 * Split a chunk into sequentially numbered senses (①, ②, ③...) without splitting on
 * circled numbers used as numerals inside text like "第①の" or "（ ①つ①つの）".
 */
function splitSequentialSenses(chunk, startIndex) {
  const results = [];
  let expectedIdx = startIndex;
  let pos = 0;

  // Find first expected marker if present
  const firstMarker = CIRCLED_NUMS[expectedIdx];
  const firstAt = chunk.indexOf(firstMarker);
  if (firstAt === -1) {
    return { items: [{ body: chunk.trim() }], nextIndex: expectedIdx };
  }

  // Advance marker-by-marker sequentially
  let cursor = firstAt;
  while (cursor < chunk.length && expectedIdx < CIRCLED_NUMS.length) {
    const marker = CIRCLED_NUMS[expectedIdx];
    const nextMarker = CIRCLED_NUMS[expectedIdx + 1];
    let end = chunk.length;
    if (nextMarker) {
      const nextAt = chunk.indexOf(nextMarker, cursor + 1);
      if (nextAt !== -1) {
        end = nextAt;
      }
    }
    const segment = chunk.slice(cursor + 1, end).trim();
    if (segment) {
      results.push({ body: segment });
    }
    expectedIdx++;
    cursor = end;
    pos = end;
  }

  if (pos < chunk.length && results.length === 0) {
    results.push({ body: chunk.trim() });
  }
  return { items: results, nextIndex: expectedIdx };
}

function parseMeanings(fullText) {
  const posRegex = /(\[(?:自|他|動|名|形|副|前|接|助|代|感|疑|関|熟)\])/g;
  const tokens = fullText.split(posRegex).filter(Boolean);

  const senses = [];
  let currentPosTag = '';
  let senseCursor = 0;

  for (const token of tokens) {
    const posMatch = token.match(/^\[([^\]]+)\]$/);
    if (posMatch) {
      currentPosTag = posMatch[1];
      continue;
    }

    const chunk = token.trim();
    if (!chunk) continue;

    const { items, nextIndex } = splitSequentialSenses(chunk, senseCursor);
    senseCursor = nextIndex;
    const { posLabel } = mapPos(currentPosTag);
    for (const item of items) {
      if (!item.body) continue;
      senses.push({
        posLabel,
        short: shortenSense(item.body),
        full: item.body,
      });
    }
  }

  if (senses.length === 0) {
    senses.push({
      posLabel: '他',
      short: shortenSense(fullText),
      full: fullText,
    });
  }

  const firstTagMatch = fullText.match(/\[(自|他|動|名|形|副|前|接|助|代|感|疑|関|熟)\]/);
  const { pos, posLabel } = mapPos(firstTagMatch ? firstTagMatch[1] : '');

  return {
    pos,
    posLabel,
    primary: senses[0].short,
    meanings: senses,
  };
}

function getPart(id) {
  if (id <= 400) return 1;
  if (id <= 1000) return 2;
  if (id <= 1400) return 3;
  if (id <= 1935) return 4;
  return 5;
}

function main() {
  if (!fs.existsSync(RAW_PATH)) {
    throw new Error(`Missing raw file: ${RAW_PATH}`);
  }
  const raw = JSON.parse(fs.readFileSync(RAW_PATH, 'utf8'));
  if (!Array.isArray(raw) || raw.length !== 2300) {
    throw new Error(`Expected 2300 entries, got ${Array.isArray(raw) ? raw.length : 'non-array'}`);
  }

  const dataset = raw.map((entry, idx) => {
    const expectedId = idx + 1;
    if (entry.id !== expectedId) {
      throw new Error(`ID mismatch at index ${idx}: expected ${expectedId}, got ${entry.id}`);
    }
    const word = joinPdfLines(entry.word);
    const full = joinPdfLines(entry.full);

    if (!word || !/[A-Za-z]/.test(word)) {
      throw new Error(`Invalid word at #${entry.id}: "${word}"`);
    }
    if (!full) {
      throw new Error(`Empty meaning at #${entry.id}`);
    }

    const parsed = parseMeanings(full);
    if (!parsed.primary) {
      throw new Error(`Empty primary meaning at #${entry.id}`);
    }

    return {
      id: entry.id,
      word,
      pos: parsed.pos,
      posLabel: parsed.posLabel,
      primary: parsed.primary,
      meanings: parsed.meanings,
      full,
      part: getPart(entry.id),
      stage: Math.ceil(entry.id / 20),
    };
  });

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(dataset), 'utf8');

  const sizeKb = (fs.statSync(OUT_PATH).size / 1024).toFixed(1);
  console.log(`Built ${dataset.length} LEAP entries -> ${OUT_PATH} (${sizeKb} KB)`);

  for (const id of [1, 4, 10, 129, 273, 280, 299, 345, 588, 1400, 1935, 2299, 2300]) {
    const w = dataset[id - 1];
    console.log(`#${w.id} [${w.posLabel}] ${w.word} -> "${w.primary}" (${w.meanings.length} senses) | ${w.full}`);
  }
}

main();
