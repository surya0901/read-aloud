// Plays a list of chunks through the Web Speech API, one utterance per chunk.
//
// Why not hand the browser the whole text in one go:
//   - Chrome stops speaking part way through a long utterance with some voices.
//   - One utterance gives no reliable way to know which sentence is being
//     read. The "boundary" event is not fired by every voice.
//   - Changing speed or voice mid-text would mean starting again from the top.
// With one utterance per sentence, "end" tells us exactly where we are.
//
// The speech engine and the utterance class are passed in, so tests can drive
// this with a fake and no audio.

export class Reader {
  constructor({ synth, Utterance, onChange = () => {} }) {
    this.synth = synth;
    this.Utterance = Utterance;
    this.onChange = onChange;
    this.chunks = [];
    this.index = 0;
    this.state = 'idle'; // idle | playing | paused
    this.settings = { voice: null, rate: 1, pitch: 1 };
    // Every call to speak a chunk gets a new ticket number. cancel() makes the
    // browser fire "end" or "error" on the utterance it cut off, and that
    // event arrives after we have already moved on. Events carrying an old
    // ticket are ignored, otherwise a skip would advance twice.
    this.ticket = 0;
  }

  load(chunks) {
    this.stop();
    this.chunks = chunks;
    this.index = 0;
  }

  play(from = this.index) {
    if (this.chunks.length === 0) return;
    this.index = Math.min(Math.max(from, 0), this.chunks.length - 1);
    this.state = 'playing';
    this.#speak();
  }

  pause() {
    if (this.state !== 'playing') return;
    // synth.pause() exists, but on Android it does nothing and on some
    // desktop voices resume() never comes back. Stopping and remembering the
    // sentence works everywhere, at the cost of restarting that sentence.
    this.ticket += 1;
    this.synth.cancel();
    this.state = 'paused';
    this.onChange(this);
  }

  resume() {
    if (this.state === 'paused') this.play(this.index);
  }

  stop() {
    this.ticket += 1;
    this.synth.cancel();
    this.state = 'idle';
    this.index = 0;
    this.onChange(this);
  }

  skip(by) {
    const target = this.index + by;
    if (target < 0 || target >= this.chunks.length) return;
    if (this.state === 'playing') this.play(target);
    else {
      this.index = target;
      this.onChange(this);
    }
  }

  /** New voice, rate or pitch. Takes effect now, by restarting the current sentence. */
  set(settings) {
    Object.assign(this.settings, settings);
    if (this.state === 'playing') this.play(this.index);
  }

  #speak() {
    const ticket = (this.ticket += 1);
    this.synth.cancel();
    const utterance = new this.Utterance(this.chunks[this.index].text.trim());
    const { voice, rate, pitch } = this.settings;
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    }
    utterance.rate = rate;
    utterance.pitch = pitch;
    utterance.onend = () => {
      if (ticket !== this.ticket) return;
      if (this.index + 1 < this.chunks.length) {
        this.index += 1;
        this.#speak();
      } else {
        this.state = 'idle';
        this.index = 0;
        this.onChange(this, { finished: true });
      }
    };
    utterance.onerror = (event) => {
      if (ticket !== this.ticket) return;
      this.state = 'idle';
      this.onChange(this, { error: event.error ?? 'unknown' });
    };
    // Kept on the instance on purpose: Chrome can garbage collect an
    // utterance that nothing refers to, and then "end" never fires.
    this.current = utterance;
    this.synth.speak(utterance);
    this.onChange(this);
  }
}
