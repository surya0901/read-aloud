import { Reader } from './reader.js';
import { countWords, estimateSeconds, formatDuration, pickVoice, toChunks } from './text.js';

const $ = (id) => document.getElementById(id);
const KEY = 'read-aloud.v1';

const SAMPLE = `Your browser already knows how to talk. Nothing here is sent to a server, and no account is needed: the voices are the ones built into this device.

Dr. Okafor arrived at 9 a.m. on Jan. 3, paid $3.50 for a coffee, and asked a question nobody could answer. Why does a sentence end where it does?

Tap any sentence while it is reading to jump there. Change the speed and the voice follows straight away.`;

function loadSaved() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? {};
  } catch {
    return {};
  }
}

const saved = loadSaved();
function save(patch) {
  Object.assign(saved, patch);
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    // Storage blocked: settings just will not be remembered.
  }
}

const synth = window.speechSynthesis;
const supported = Boolean(synth && window.SpeechSynthesisUtterance);

let chunks = [];
let voices = [];
let spans = [];

const reader = supported ? new Reader({ synth, Utterance: window.SpeechSynthesisUtterance, onChange: render }) : null;

// ---------- text ----------

$('input').value = saved.text ?? SAMPLE;

function summarise() {
  const text = $('input').value;
  const words = countWords(text);
  $('summary').textContent = words === 0 ? '' : `${words.toLocaleString()} ${words === 1 ? 'word' : 'words'}, about ${formatDuration(estimateSeconds(text, Number($('rate').value)))}`;
  $('play').disabled = !supported || words === 0;
}

$('input').addEventListener('input', () => {
  save({ text: $('input').value });
  summarise();
});

// Build the tappable view. textContent, never innerHTML: the text is whatever
// the user pasted.
function showReading() {
  const text = $('input').value;
  chunks = toChunks(text);
  const view = $('reading');
  view.textContent = '';
  spans = chunks.map((chunk, i) => {
    // Only the words go in the span. The spaces and blank lines around them
    // stay outside as plain text, or the highlight would spill onto empty lines.
    const [, lead, words, trail] = chunk.text.match(/^(\s*)([\s\S]*?)(\s*)$/);
    const span = document.createElement('span');
    span.textContent = words;
    span.dataset.index = i;
    view.append(lead, span, trail);
    return span;
  });
  view.hidden = false;
  $('input').hidden = true;
  $('edit').hidden = false;
  reader.load(chunks);
}

function showEditor() {
  reader.stop();
  $('reading').hidden = true;
  $('input').hidden = false;
  $('edit').hidden = true;
  $('input').focus();
}

$('reading').addEventListener('click', (event) => {
  const span = event.target.closest('span[data-index]');
  if (span) reader.play(Number(span.dataset.index));
});
$('edit').addEventListener('click', showEditor);

// ---------- transport ----------

$('play').addEventListener('click', () => {
  if (reader.state === 'playing') return reader.pause();
  if (reader.state === 'paused') return reader.resume();
  if ($('reading').hidden) showReading();
  reader.play(reader.index);
});
$('back').addEventListener('click', () => reader.skip(-1));
$('next').addEventListener('click', () => reader.skip(1));

document.addEventListener('keydown', (event) => {
  if (event.target.closest('textarea, select, input, button')) return;
  if (event.key === ' ') {
    event.preventDefault();
    $('play').click();
  }
  if (event.key === 'ArrowLeft') reader?.skip(-1);
  if (event.key === 'ArrowRight') reader?.skip(1);
});

function render(r, extra = {}) {
  const playing = r.state === 'playing';
  $('icon-play').toggleAttribute('hidden', playing);
  $('icon-pause').toggleAttribute('hidden', !playing);
  $('play').setAttribute('aria-label', playing ? 'Pause' : r.state === 'paused' ? 'Resume' : 'Play');
  const active = r.state !== 'idle';
  spans.forEach((span, i) => {
    span.classList.toggle('now', active && i === r.index);
    span.classList.toggle('done', active && i < r.index);
  });
  if (playing) spans[r.index]?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  $('progress').value = active && chunks.length ? (r.index + 1) / chunks.length : 0;
  $('back').disabled = $('next').disabled = chunks.length === 0 || $('reading').hidden;
  if (extra.error) $('notice').textContent = `The voice stopped (${extra.error}). Try another voice.`;
  else if (playing) $('notice').textContent = '';
}

// ---------- voices ----------

// Voices load late in Chrome: the list is empty at first and a
// "voiceschanged" event says when it is ready. Safari never fires that event
// and has the list straight away. So: read now, and read again on the event.
function fillVoices() {
  voices = synth.getVoices();
  if (voices.length === 0) return;
  const select = $('voice');
  select.textContent = '';
  const names = new Intl.DisplayNames([navigator.language], { type: 'language' });
  const byLang = new Map();
  for (const voice of voices) byLang.set(voice.lang, [...(byLang.get(voice.lang) ?? []), voice]);
  // The page language first, then the rest in alphabetical order.
  const mine = navigator.language.slice(0, 2).toLowerCase();
  const order = [...byLang.keys()].sort((a, b) => Number(b.toLowerCase().startsWith(mine)) - Number(a.toLowerCase().startsWith(mine)) || a.localeCompare(b));
  for (const lang of order) {
    const group = document.createElement('optgroup');
    try {
      group.label = names.of(lang.replace('_', '-')) ?? lang;
    } catch {
      group.label = lang; // some Android voices report tags Intl does not accept
    }
    for (const voice of byLang.get(lang)) group.append(new Option(voice.name, voice.name));
    select.append(group);
  }
  const chosen = pickVoice(voices, saved.voice, mine);
  select.value = chosen.name;
  reader.set({ voice: chosen });
}

$('voice').addEventListener('change', () => {
  const voice = voices.find((v) => v.name === $('voice').value);
  save({ voice: voice.name });
  reader.set({ voice });
});

function bindSlider(id, format) {
  const input = $(id);
  if (saved[id]) input.value = saved[id];
  const show = () => ($(`${id}-out`).textContent = format(Number(input.value)));
  show();
  input.addEventListener('input', () => {
    show();
    summarise();
  });
  // "change" fires once when the thumb is let go. Using "input" here would
  // restart the sentence dozens of times during one drag.
  input.addEventListener('change', () => {
    save({ [id]: input.value });
    reader?.set({ [id]: Number(input.value) });
  });
  reader?.set({ [id]: Number(input.value) });
}

bindSlider('rate', (v) => `${v}×`);
bindSlider('pitch', (v) => String(v));
summarise();

if (supported) {
  fillVoices();
  synth.addEventListener?.('voiceschanged', fillVoices);
  // A reload does not stop speech that is already going, so the old page's
  // voice would carry on talking over this one.
  window.addEventListener('pagehide', () => synth.cancel());
  render(reader);
} else {
  $('notice').textContent = 'This browser cannot read text aloud. Recent Chrome, Safari, Edge and Firefox all can.';
  for (const id of ['back', 'next', 'voice', 'rate', 'pitch']) $(id).disabled = true;
}

if (new URLSearchParams(location.search).has('debug')) window.__reader = reader;
