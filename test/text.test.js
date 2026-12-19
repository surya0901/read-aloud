import test from 'node:test';
import assert from 'node:assert/strict';
import { countWords, estimateSeconds, formatDuration, pickVoice, splitLong, splitSentences, toChunks } from '../src/text.js';

const texts = (pieces) => pieces.map((p) => p.text.trim());

test('plain sentences split on . ? and !', () => {
  assert.deepEqual(texts(splitSentences('It rained. Did you see? What a storm!')), ['It rained.', 'Did you see?', 'What a storm!']);
});

test('titles, months and "e.g." do not end a sentence', () => {
  assert.deepEqual(texts(splitSentences('Dr. Smith paid $3.50 on Jan. 3. Was it worth it?')), ['Dr. Smith paid $3.50 on Jan. 3.', 'Was it worth it?']);
  assert.deepEqual(texts(splitSentences('Bring fruit, e.g. Apples. Thanks.')), ['Bring fruit, e.g. Apples.', 'Thanks.']);
  assert.deepEqual(texts(splitSentences('Mrs. Lee met Prof. Rao on St. Marks.')), ['Mrs. Lee met Prof. Rao on St. Marks.']);
});

test('a word that merely ends like an abbreviation still ends its sentence', () => {
  assert.deepEqual(texts(splitSentences('He hit the car. Then he left.')), ['He hit the car.', 'Then he left.']); // "car" ends in "ar", not "mar"
  assert.deepEqual(texts(splitSentences('I said no. She agreed.')), ['I said no.', 'She agreed.']);
});

test('joining the sentences gives the original text back, whatever is in it', () => {
  const samples = [
    'One. Two.\n\nThree!   Four?',
    '  leading space. And trailing.  ',
    'No full stop at the end',
    '\n\n\nStarts with blank lines. Ends with them.\n\n\n',
    'Wait... what? "Yes!" she said.',
    '',
  ];
  for (const sample of samples) {
    const pieces = splitSentences(sample);
    assert.equal(pieces.map((p) => p.text).join(''), sample);
    for (const piece of pieces) assert.equal(sample.slice(piece.start, piece.start + piece.text.length), piece.text);
  }
});

test('chunk positions point back into the original text', () => {
  const sample = 'First one. ' + 'A very long sentence, with clauses, '.repeat(12) + 'the end. Last one.';
  const chunks = toChunks(sample, 80);
  assert.ok(chunks.length > 5);
  for (const chunk of chunks) assert.equal(sample.slice(chunk.start, chunk.start + chunk.text.length), chunk.text);
  assert.equal(chunks.map((c) => c.text).join(''), sample);
});

test('a long sentence breaks at a comma where it can, and never over the limit', () => {
  const sentence = 'When the rain finally stopped, the whole street came outside, and nobody said much, because there was not much to say.';
  const parts = splitLong(sentence, 60);
  assert.equal(parts.join(''), sentence);
  for (const part of parts) assert.ok(part.length <= 61, `${part.length}: ${part}`);
  assert.ok(parts[0].endsWith(', '));
});

test('with no comma it breaks at a space, and a giant word stays whole', () => {
  assert.deepEqual(splitLong('aaaa bbbb cccc dddd', 10), ['aaaa bbbb ', 'cccc dddd']);
  const url = 'x'.repeat(50);
  assert.deepEqual(splitLong(`see ${url} now`, 10), ['see ', `${url} `, 'now']);
});

test('blank text gives nothing to speak', () => {
  assert.deepEqual(toChunks(''), []);
  assert.deepEqual(toChunks('  \n\n  '), []);
});

test('word count and listening time', () => {
  assert.equal(countWords('  one two\nthree  '), 3);
  assert.equal(countWords(''), 0);
  const words = Array(330).fill('word').join(' ');
  assert.equal(estimateSeconds(words, 1), 120);
  assert.equal(estimateSeconds(words, 2), 60);
  assert.deepEqual([0, 45, 89, 200].map(formatDuration), ['1 sec', '45 sec', '1 min', '3 min']);
});

test('voice choice: saved one first, then the default in the right language', () => {
  const voices = [
    { name: 'Anna', lang: 'de-DE', default: true },
    { name: 'Daniel', lang: 'en-GB', default: false },
    { name: 'Samantha', lang: 'en-US', default: false },
  ];
  assert.equal(pickVoice(voices, 'Samantha').name, 'Samantha');
  assert.equal(pickVoice(voices, 'Gone from this device').name, 'Daniel'); // default is German, so first English voice
  assert.equal(pickVoice(voices, null, 'de').name, 'Anna');
  assert.equal(pickVoice(voices, null, 'ja').name, 'Anna'); // nothing matches: take the first
  assert.equal(pickVoice([], 'Samantha'), null);
});
