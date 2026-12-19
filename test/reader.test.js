import test from 'node:test';
import assert from 'node:assert/strict';
import { Reader } from '../src/reader.js';
import { FakeSynth, FakeUtterance } from './fake.js';

function setup(texts = ['One.', 'Two.', 'Three.']) {
  const synth = new FakeSynth();
  const events = [];
  const reader = new Reader({ synth, Utterance: FakeUtterance, onChange: (r, extra) => events.push({ state: r.state, index: r.index, ...extra }) });
  reader.load(texts.map((text, i) => ({ text, start: i * 10 })));
  events.length = 0;
  return { synth, reader, events };
}

test('reads every chunk in order, then reports it has finished', () => {
  const { synth, reader, events } = setup();
  reader.play();
  synth.finish();
  synth.finish();
  assert.equal(reader.index, 2);
  synth.finish();
  assert.deepEqual(synth.spoken, ['One.', 'Two.', 'Three.']);
  assert.equal(reader.state, 'idle');
  assert.equal(reader.index, 0);
  assert.equal(events.at(-1).finished, true);
});

test('pause remembers the sentence and resume starts it again', () => {
  const { synth, reader } = setup();
  reader.play();
  synth.finish();
  reader.pause();
  assert.equal(reader.state, 'paused');
  assert.equal(synth.current, null);
  reader.resume();
  assert.deepEqual(synth.spoken, ['One.', 'Two.', 'Two.']);
  assert.equal(reader.state, 'playing');
});

test('the late event from a cancelled utterance does not advance or stop anything', () => {
  const { synth, reader } = setup();
  reader.play();
  reader.skip(1); // cancels "One." and speaks "Two."
  synth.deliverLate(); // the browser now reports "One." as interrupted
  assert.equal(reader.state, 'playing');
  assert.equal(reader.index, 1);
  synth.finish();
  assert.deepEqual(synth.spoken, ['One.', 'Two.', 'Three.']);
});

test('the same holds after pause and after stop', () => {
  const { synth, reader } = setup();
  reader.play();
  reader.pause();
  synth.deliverLate();
  assert.equal(reader.state, 'paused');
  reader.resume();
  reader.stop();
  synth.deliverLate();
  assert.equal(reader.state, 'idle');
  assert.equal(reader.index, 0);
});

test('skip stays inside the text, and works while paused without speaking', () => {
  const { synth, reader } = setup();
  reader.skip(-1);
  assert.equal(reader.index, 0);
  reader.skip(1);
  reader.skip(1);
  reader.skip(1);
  assert.equal(reader.index, 2);
  assert.deepEqual(synth.spoken, []);
});

test('play can start from any sentence, clamped to the text', () => {
  const { synth, reader } = setup();
  reader.play(2);
  reader.play(99);
  reader.play(-5);
  assert.deepEqual(synth.spoken, ['Three.', 'Three.', 'One.']);
});

test('changing speed while playing restarts the current sentence with the new speed', () => {
  const { synth, reader } = setup();
  reader.play();
  synth.finish();
  reader.set({ rate: 1.5 });
  assert.deepEqual(synth.spoken, ['One.', 'Two.', 'Two.']);
  assert.equal(synth.current.rate, 1.5);
});

test('changing speed while idle speaks nothing', () => {
  const { synth, reader } = setup();
  reader.set({ rate: 2, pitch: 0.8 });
  assert.deepEqual(synth.spoken, []);
  reader.play();
  assert.equal(synth.current.rate, 2);
  assert.equal(synth.current.pitch, 0.8);
});

test('a voice sets the utterance language too', () => {
  const { synth, reader } = setup();
  reader.set({ voice: { name: 'Amélie', lang: 'fr-CA' } });
  reader.play();
  assert.equal(synth.current.lang, 'fr-CA');
});

test('a real speech error stops playback and is passed on', () => {
  const { synth, reader, events } = setup();
  reader.play();
  synth.fail('synthesis-failed');
  assert.equal(reader.state, 'idle');
  assert.equal(events.at(-1).error, 'synthesis-failed');
});

test('loading new text stops the old one', () => {
  const { synth, reader } = setup();
  reader.play(1);
  reader.load([{ text: 'New.', start: 0 }]);
  assert.equal(reader.state, 'idle');
  reader.play();
  assert.equal(synth.spoken.at(-1), 'New.');
});

test('playing with nothing loaded does nothing', () => {
  const { synth, reader } = setup([]);
  reader.play();
  assert.equal(reader.state, 'idle');
  assert.deepEqual(synth.spoken, []);
});
