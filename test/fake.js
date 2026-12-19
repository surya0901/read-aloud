// A stand-in for window.speechSynthesis that speaks nothing. Tests call
// finish() to say "the current utterance has ended".
export class FakeSynth {
  spoken = [];
  current = null;

  speak(utterance) {
    this.spoken.push(utterance.text);
    this.current = utterance;
  }

  // Real browsers tell the interrupted utterance about it, a moment later.
  cancel() {
    const cut = this.current;
    this.current = null;
    if (cut) this.late = () => cut.onerror?.({ error: 'interrupted' });
  }

  /** Deliver the event a real browser would send for the utterance cancel() cut off. */
  deliverLate() {
    const late = this.late;
    this.late = null;
    late?.();
  }

  finish() {
    const done = this.current;
    this.current = null;
    done?.onend?.();
  }

  fail(error) {
    const done = this.current;
    this.current = null;
    done?.onerror?.({ error });
  }
}

export class FakeUtterance {
  constructor(text) {
    this.text = text;
  }
}
