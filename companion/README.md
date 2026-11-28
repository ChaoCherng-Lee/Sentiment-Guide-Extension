# Sentiment Guide companion (Reachy Mini and camera)

A small program that runs on your computer next to the extension. It does two
things, each switched on separately in **Settings → General → Companion robot**:

- **Robot reacts to flags.** When a message is flagged, Reachy Mini tilts its
  head (yellow) or lowers it and droops its antennas (red). When you use a
  kinder rewrite its antennas perk up, and "It's fine" gets a small nod.
- **Open the card when you look tense.** With a camera on, a yellow flag
  opens its card straight away while you look tense, the way a red one does.
  It never changes what gets flagged and never goes to any AI.

Without a robot it prints what Reachy would do, so you can try it all with
just a webcam, or with nothing at all.

## What it knows, and what it doesn't

- The extension tells it only **what happened**: `flag-yellow`, `flag-red`,
  `accepted`, `fine`, `sent-anyway`. Never what you wrote, which site, or who
  you're talking to.
- Camera frames are read a few times a second, turned into face-movement
  scores in memory by MediaPipe, and dropped. Nothing is saved, and no image
  leaves the program. The extension can only ask for `calm`, `tense` or
  `unknown`.
- A face doesn't reliably show how someone feels. A frown can be
  concentration, and "disgust" read from a face is especially unreliable. So
  this is deliberately one rough signal, measured against **your own resting
  face** (the first 10 seconds), smoothed over seconds, and it only changes
  when the change lasts. It's a hint about when to speak up, nothing more.
- Don't use it to watch someone else. It's meant for the person at the
  keyboard who chose to turn it on. (Emotion recognition at work or in
  schools is also prohibited in the EU under the AI Act.)
- It listens on `127.0.0.1` only. Requests need the extension's own header,
  and preflights are refused, so websites you visit can't reach it.

## Run it

Python 3.10 or newer is best (the Reachy Mini SDK needs it).

```
cd companion
python3 -m venv .venv && source .venv/bin/activate
```

No robot, no camera (prints events):

```
python server.py
```

With a webcam: install the camera packages and download MediaPipe's face model (about 4 MB) once:

```
pip install -r requirements.txt
curl -LO https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task
python server.py --camera webcam --debug
```

With Reachy Mini: install its SDK (see the Reachy Mini docs) and start its daemon, then:

```
pip install reachy-mini
python server.py --robot reachy-mini                       # reacts to flags
python server.py --robot reachy-mini --camera reachy       # and uses its own camera
```

Then in Chrome: **Settings → General → Companion robot**, switch on what you
want (Chrome asks once to allow `127.0.0.1:8765`). The card shows whether the
companion is running.

Options: `--port` (default 8765; the extension expects 8765),
`--webcam-index`, `--model` (path to `face_landmarker.task`),
`--sensitivity low|normal|high` (how small a change in your face counts as
tense; default normal), `--extension-id` (accept only your copy of the extension; its id is on
`chrome://extensions`), and `--debug`, which prints the face score once a
second so you can tune it.

## Tuning

The thresholds in `affect.py` (`enter`, `leave`, `hold_s`) are starting
guesses, not measured values. Run with `--debug`, write a few calm and a few
annoyed messages, and watch the score (each line also names the two parts of
your face that moved most, e.g. `brow=0.41 squint=0.12`): "tense" should appear when you'd agree
with it and rarely otherwise. Err on the side of saying calm. A wrong
"tense" only opens a card early, but it's still annoying.

## Tests

```
python3 -m unittest -v
```

They need no robot, camera or extra packages.
