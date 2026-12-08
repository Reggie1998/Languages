# languageLearn

A small local app for learning **Lithuanian** and **Portuguese** from zero, with English as the base language.

Every day you get:

1. **A short lesson** (5–8 min) with a tip and a **mini task** to do out loud or on paper.
2. **3 new words** (1–10, set in Settings), taken in order from frequency lists, so you learn the most-used words first. Each comes with audio, an example sentence and a note.
3. **Review** of earlier words with spaced repetition (Leitner boxes: 1, 2, 4, 8, 16, 32 days).
4. **A daily quiz** on today's words and lesson (pass with 70%). Question types: meaning ↔ word, typing, sentences, listening.

Finishing every task keeps your 🔥 streak going.

## Run it

```
npm start
```

Then open http://localhost:4321. No dependencies to install (plain Node 18+).

When run this way, progress is saved to `data/progress.json` (and mirrored in the browser's localStorage).

## Install on your phone (works offline, no PC needed)

Like the Workout app, this is hosted on GitHub Pages and installed from the browser.
Every push to `master` checks the content, builds `_site/` and publishes it via
[.github/workflows/deploy.yml](.github/workflows/deploy.yml). The app is then at `https://<user>.github.io/<repo>/`.

One-time setup: create the repo on GitHub, push, then **Settings → Pages → Source: GitHub Actions**.
(A free account needs a public repo for Pages. Only the code and lessons are in the repo; your progress never is.)

To install, open that URL on the phone. iPhone: Safari → Share → **Add to Home Screen**.
Android: Chrome → ⋮ → **Install app**. After the first visit it works offline.

- The installed app keeps progress **on the phone only**. Use **Settings → Backup → Export / Import**
  to keep a backup or move progress between the phone and the PC.
- Updates arrive automatically the next time the app is opened online.
- Check the static build locally with `npm run build` (writes `_site/`).

## Phone over home Wi-Fi (shares progress with the PC)

Start it in LAN mode on the PC:

```
npm run lan
```

It prints an address like `http://192.168.1.132:4321`. Open that on your phone while it's on the same Wi-Fi.

- The first time, Windows may ask about the firewall: allow Node on **private networks** only.
- Phone and PC share the same progress file on the PC, so the streak and words stay in sync.
  When you switch back to a tab, it reloads the latest progress.
- The PC has to be on and running `npm run lan`.
- In LAN mode anyone on the same network can open the app. Fine at home; don't run it on public Wi-Fi.

Audio on phones: Android and iPhone usually have a Portuguese voice; Lithuanian voices are rarer, so 🔊 may open Forvo instead.

## Audio

Every 🔊 button tries three things, in order:

1. **Audio files** in `public/audio/`, made once with Azure AI Speech neural voices (see below). They play the same everywhere and work offline.
2. **The device's own speech voice.** Microsoft Edge has good online "Natural" voices for Lithuanian and both Portuguese accents; phones vary.
3. **[Forvo](https://forvo.com)**, which has recordings by native speakers.

Pick the Portuguese accent (Brazil / Portugal) and the speed in Settings.

### Making the audio files (one time, free)

The clips are synthetic. Azure's neural text-to-speech creates them; they are not recordings of real people. Voices: `lt-LT-OnaNeural`, `pt-BR-FranciscaNeural` and `pt-PT-RaquelNeural`, set at the top of `scripts/make-audio.js`.

1. In the [Azure portal](https://portal.azure.com), create a **Speech** resource on the **Free F0** tier, which covers 500,000 characters a month. The whole course is about 15,000.
2. Copy one of its keys and its region (for example `westeurope`).
3. In PowerShell, in this folder:

   ```powershell
   $env:AZURE_SPEECH_KEY = "<your key>"; $env:AZURE_SPEECH_REGION = "westeurope"
   npm run audio -- --dry-run
   npm run audio
   ```

The key is read only from the environment; it is never saved. Re-running only makes clips that are missing, so after adding words, run it again. Commit `public/audio/` and push, and the phone app gets the audio too. On the phone, **Settings → Offline audio → Download** saves every clip for use without internet.

### Hear it, type it / Say it

- **Dictation** (Practice, and sometimes in the daily quiz): you hear a word and type how it's spelled. It needs audio files or a device voice.
- **Record yourself** (on each flashcard): record your attempt, then play the real word and yours one after the other. The recording stays in memory on your device and is never uploaded.
- **Check my pronunciation** and the **Speaking** practice use the browser's speech recognition to check whether it understood the word. Your voice is sent to the browser maker (Google in Chrome and Edge, Apple in Safari) to be recognised. It doesn't work in Firefox or inside an iPhone home-screen app, and Lithuanian support depends on the browser. Turn it off in Settings. Speaking practice never changes your review schedule.

## Content

- `content/lithuanian.js`: 200 words, 20 lessons
- `content/portuguese.js`: 205 words, 20 lessons

Each file lists its sources at the top; the app's **Sources** tab links them all (frequency lists, free courses, dictionaries).
Add words with the `w(word, english, pos, example, exampleEnglish, note, alternatives)` helper, or lessons by copying an existing one, then run:

```
npm run check
```

to validate the content.
