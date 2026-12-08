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

Uses your browser's built-in speech voices. **Microsoft Edge** has online "Natural" voices for Lithuanian and both Brazilian and European Portuguese, so it works best there. Without a voice, the 🔊 buttons open the word on [Forvo](https://forvo.com) (native speaker recordings). Pick the Portuguese accent (Brazil / Portugal) in Settings.

## Content

- `content/lithuanian.js`: 200 words, 20 lessons
- `content/portuguese.js`: 205 words, 20 lessons

Each file lists its sources at the top; the app's **Sources** tab links them all (frequency lists, free courses, dictionaries).
Add words with the `w(word, english, pos, example, exampleEnglish, note, alternatives)` helper, or lessons by copying an existing one, then run:

```
npm run check
```

to validate the content.
