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

1. **Your own recordings**, made in the Recording studio (see below).
2. **Generated audio files** in `public/audio/`, made once with Azure AI Speech neural voices (see below). They play the same everywhere and work offline.
3. **The device's own speech voice.** Microsoft Edge has good online "Natural" voices for Lithuanian and both Portuguese accents; phones vary.
4. **[Forvo](https://forvo.com)**, which has recordings by native speakers.

Pick the Portuguese accent (Brazil / Portugal) and the speed in Settings.

### Recording the audio yourself (a little at a time)

The studio runs on the PC, because it saves files into this folder.

1. Run `npm start` and open `http://localhost:4321/#/studio` in Chrome or Edge, or go to **Settings → Recording studio**. Allow the microphone when asked.
2. The studio shows every word, example sentence and lesson phrase in the order the course teaches them, day by day. It starts at the first one you haven't recorded.
3. Press <kbd>Space</kbd> and say it, then <kbd>Space</kbd> again to stop. Your take plays back: press <kbd>Enter</kbd> to keep it, or <kbd>Space</kbd> to record it again. Keeping it saves the clip and moves on to the next one.
   - <kbd>P</kbd> plays your take again, <kbd>L</kbd> plays the current audio, and <kbd>←</kbd> / <kbd>→</kbd> go back or skip.
   - "All texts" at the bottom jumps to any text, so you can redo or delete one.
4. Each kept clip is cleaned up before it's saved: silence and key clicks are trimmed and the volume is evened out. It goes to `public/audio/recorded/<accent>/` as a WAV file, and the app plays it from then on.
5. When you're done for the day, run:

   ```powershell
   npm run publish-audio
   ```

   It commits only `public/audio/` and pushes it. The phone app has the new clips a minute or two later.

Saving only works from the PC itself. In LAN mode, a phone or anyone else on the Wi-Fi can't add or delete recordings. Recordings are about 45 KB per second of speech, so all 455 Lithuanian texts come to roughly 30 MB.

### Making the generated audio files (one time, free)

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

- **Fill in the blank** (Practice, daily quiz and reviews): type the word missing from an example sentence, often in another form (`Einu į ___.` → `darbą`). If you get it wrong, your answer and the correct one are shown letter by letter, with the wrong, missing and extra letters marked. Missing accents still count as right, with a note. Being one letter off still counts as wrong, but you're told it was close.
- **Dictation** (Practice, and sometimes in the daily quiz): you hear a word and type how it's spelled. It needs audio files or a device voice.
- **Record yourself** (on each flashcard): record your attempt, then play the real word and yours one after the other. The recording stays in memory on your device and is never uploaded.
- **Check my pronunciation** and the **Speaking** practice use the browser's speech recognition to check whether it understood the word. Your voice is sent to the browser maker (Google in Chrome and Edge, Apple in Safari) to be recognised. It doesn't work in Firefox or inside an iPhone home-screen app, and Lithuanian support depends on the browser. Turn it off in Settings. Speaking practice never changes your review schedule.

## Carrots and Morkutė (Lithuanian)

The Lithuanian course has a creamy pink look (dark rose in dark mode) and a bunny called Morkutė ("little carrot") on the Today page. **Settings → Appearance** picks Light, Dark or Auto; Auto follows the device.

- **Earning carrots 🥕:**
  - 1 per right answer, up to 30 a day;
  - 3 per daily task;
  - 8 for finishing every task of the day;
  - 10 extra on streak days 3, 7, 14, 21, 30, 50 and more;
  - 2 for a perfect quiz.
  
  A small bunny pops up with a pat each time.
- **Feeding:** give her up to 5 carrots a day. She gets a pink bow at 10 carrots eaten, a flower at 25 and a Lithuanian scarf at 50.
- **Pats:** tap her or press **Pat** for a pat. She answers in Lithuanian, with the English beside it.

The look and the bunny are set per course in `COURSE_LOOK` in `public/app.js`.

## Content

- `content/lithuanian.js`: 200 words, 20 lessons
- `content/portuguese.js`: 205 words, 20 lessons

Each file lists its sources at the top; the app's **Sources** tab links them all (frequency lists, free courses, dictionaries).
Add words with the `w(word, english, pos, example, exampleEnglish, note, alternatives)` helper, or lessons by copying an existing one, then run:

```
npm run check
```

to validate the content.
