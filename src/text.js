// Turning a block of text into pieces short enough to speak one at a time.
// No DOM and no speech API in here, so it runs under `node --test`.

// The browser's sentence segmenter ends a sentence after any full stop that is
// followed by a space and a capital. That is wrong for titles and dates:
// "Dr. Smith" and "Jan. 3" each come back as two sentences. A piece that ends
// in one of these is glued to the piece after it.
// "No." (number) is left out on purpose: "no." ends real sentences far more
// often than it starts a number.
const ABBREVIATIONS = new Set([
  'mr', 'mrs', 'ms', 'dr', 'prof', 'sr', 'jr', 'st', 'mt', 'vs', 'fig', 'gen', 'col', 'lt', 'sgt', 'rev',
  'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec',
  'e.g', 'i.e', 'etc', 'approx', 'dept', 'est',
]);

function endsWithAbbreviation(piece) {
  const match = piece.trimEnd().match(/([A-Za-z.]+)\.$/);
  return match !== null && ABBREVIATIONS.has(match[1].toLowerCase());
}

/**
 * Splits text into sentences. Every character of the input ends up in exactly
 * one sentence, spaces and line breaks included, so joining the result gives
 * the text back and each sentence knows where it sits in the original.
 * Returns [{ text, start }].
 */
export function splitSentences(text, locale = 'en') {
  const segmenter = new Intl.Segmenter(locale, { granularity: 'sentence' });
  const out = [];
  let carry = '';
  let carryStart = 0;
  for (const { segment, index } of segmenter.segment(text)) {
    if (carry === '') carryStart = index;
    carry += segment;
    // "etc." really can end a sentence, but reading two sentences as one costs
    // nothing, while a pause after every "Dr." is hard to listen to.
    if (endsWithAbbreviation(carry)) continue;
    out.push({ text: carry, start: carryStart });
    carry = '';
  }
  if (carry !== '') out.push({ text: carry, start: carryStart });
  return mergeBlank(out);
}

// Blank pieces (a run of empty lines) have nothing to say. Attach each one to
// the sentence before it so the "joins back to the input" rule still holds.
function mergeBlank(pieces) {
  const out = [];
  for (const piece of pieces) {
    if (piece.text.trim() === '' && out.length > 0) out[out.length - 1].text += piece.text;
    else out.push({ ...piece });
  }
  // A blank piece at the very start has nothing before it: join it forwards.
  if (out.length > 1 && out[0].text.trim() === '') {
    out[1] = { text: out[0].text + out[1].text, start: out[0].start };
    out.shift();
  }
  return out;
}

/**
 * Breaks one long sentence into parts of at most `limit` characters, at the
 * last comma, semicolon or colon that fits, or failing that the last space.
 * A single word longer than the limit is left whole.
 */
export function splitLong(sentence, limit = 220) {
  const parts = [];
  let rest = sentence;
  while (rest.length > limit) {
    const window = rest.slice(0, limit + 1);
    let cut = Math.max(window.lastIndexOf(', '), window.lastIndexOf('; '), window.lastIndexOf(': '));
    cut = cut > limit * 0.4 ? cut + 2 : window.lastIndexOf(' ') + 1; // a clause break very early would leave a stub
    if (cut <= 0) {
      const next = rest.indexOf(' ', limit);
      cut = next === -1 ? rest.length : next + 1;
    }
    parts.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  if (rest !== '') parts.push(rest);
  return parts;
}

/** The pieces to speak, in order: sentences, with long ones broken up. [{ text, start }] */
export function toChunks(text, limit = 220, locale = 'en') {
  const chunks = [];
  for (const sentence of splitSentences(text, locale)) {
    let offset = sentence.start;
    for (const part of splitLong(sentence.text, limit)) {
      chunks.push({ text: part, start: offset });
      offset += part.length;
    }
  }
  return chunks.filter((c) => c.text.trim() !== '');
}

export function countWords(text) {
  return (text.match(/\S+/g) ?? []).length;
}

/** Rough listening time. 165 words a minute is a typical synthetic voice at rate 1. */
export function estimateSeconds(text, rate = 1) {
  return Math.round((countWords(text) / 165 / rate) * 60);
}

export function formatDuration(seconds) {
  if (seconds < 60) return `${Math.max(1, seconds)} sec`;
  return `${Math.round(seconds / 60)} min`;
}

/**
 * Chooses a voice: the one saved last time if this device still has it, then
 * the device default if it speaks the page's language, then any voice in that
 * language, then whatever comes first.
 */
export function pickVoice(voices, savedName, lang = 'en') {
  if (voices.length === 0) return null;
  const speaks = (v) => v.lang.toLowerCase().startsWith(lang.toLowerCase());
  return (
    voices.find((v) => v.name === savedName) ??
    voices.find((v) => v.default && speaks(v)) ??
    voices.find(speaks) ??
    voices[0]
  );
}
