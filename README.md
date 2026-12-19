# Read aloud

**[Live demo](https://surya0901.github.io/read-aloud/)**

Paste text and hear it read back, with the sentence being spoken highlighted. Tap any sentence to jump to it. It uses the voices built into your device through the browser's Web Speech API, so nothing is sent to a server.

![The page before and during reading, with one sentence highlighted](docs/screens.png)

```
npm start     # serves the folder on http://localhost:8080
npm test
```

No build step and no dependencies. Space plays and pauses, the arrow keys move a sentence at a time.

The [Codédex tutorial](https://www.codedex.io/projects/build-a-tts-app-with-web-browsers) passes the whole text to the browser as one utterance, with a voice menu and speed and pitch sliders. This version keeps those and changes how the text is fed to the voice.

## One sentence at a time

The text is split into sentences and each one is spoken as its own utterance. The next starts when the browser reports the last one ended. That one choice is what makes the rest possible:

- **Highlighting.** The browser has a `boundary` event that reports the word being spoken, but not every voice fires it. "This utterance ended" is reported by all of them.
- **Jumping around.** Tapping a sentence, or skipping forward and back, is just "start from utterance n".
- **Changing speed mid-read.** A new speed or voice restarts only the current sentence, not the whole text.
- **Long texts.** Chrome is known to go silent part way through a very long utterance with some voices. Short utterances avoid it.

## Splitting sentences

The browser has a built-in sentence splitter, `Intl.Segmenter`. It is better than a regular expression (it knows `$3.50` and `5 p.m.` are not sentence ends) but it gets titles and dates wrong:

```
"Dr. Smith paid $3.50 on Jan. 3. Was it worth it?"

Intl.Segmenter alone:   "Dr. " | "Smith paid $3.50 on Jan. " | "3. " | "Was it worth it?"
After the fix here:     "Dr. Smith paid $3.50 on Jan. 3. " | "Was it worth it?"
```

[`src/text.js`](src/text.js) glues a piece onto the next one when it ends in a known abbreviation. A sentence over 220 characters is then broken at a comma, or at a space if there is none.

One rule holds through all of it: joining the pieces gives back the original text exactly, spaces and blank lines included. That is what lets the reading view show the same text you typed, and a test checks it on awkward inputs.

## Browser quirks handled

These are in [`src/reader.js`](src/reader.js) and [`src/app.js`](src/app.js), each with a comment.

- **Cancelling fires a late event.** Stopping an utterance makes the browser send it an `end` or `error` event, which arrives after the next sentence has already started. Left alone, every skip would advance twice. Each utterance gets a ticket number and events with an old ticket are ignored.
- **Pause is not `speechSynthesis.pause()`.** That call does nothing on Android. Pause here cancels and remembers the sentence, then resume starts that sentence again.
- **Voices load late.** Chrome returns an empty list at first and fires `voiceschanged` later. Safari has the list at once and never fires the event. The page reads the list both ways.
- **Utterances can be garbage collected.** Chrome may drop an utterance nothing points to, and then its `end` never fires. The reader keeps a reference to the current one.
- **Speed slider.** Dragging fires dozens of events. The label updates on each, but the voice only restarts when the thumb is released.

## Testing something that makes sound

The player takes the speech engine as an argument. In the browser that is `window.speechSynthesis`. In the tests it is a 40 line fake that records what it was asked to say and lets the test decide when an utterance "ends", including the late event after a cancel. So play, pause, skip, errors and the double-advance bug are all tested in Node, with no audio.

```
src/text.js     sentence splitting, word count, time estimate, voice choice
src/reader.js   the player: play, pause, resume, skip, stop
src/app.js      wires both to the page
test/           23 tests
```

## Limits

- Voices depend on the device. A phone may offer dozens, a Linux desktop a handful of robotic ones.
- The abbreviation list is English. Other languages split on the segmenter's rules alone.
- The automated tests use the fake engine. With a real voice it has only been checked in desktop Chrome, where the highlight moved on from sentence to sentence as expected. Other browsers and phones are worth a quick listen.
- Pausing restarts the current sentence instead of continuing mid-word.
