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

Progress is saved to `data/progress.json` (and mirrored in the browser's localStorage).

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
