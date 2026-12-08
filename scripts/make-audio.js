'use strict';
/*
 * Generates the audio files for every word, example sentence and lesson phrase with
 * Azure AI Speech neural voices, into public/audio/<voice>/<key>.mp3, plus public/audio/manifest.json.
 *
 *   set AZURE_SPEECH_KEY and AZURE_SPEECH_REGION (e.g. westeurope), then:
 *   npm run audio              generate what's missing (safe to re-run; existing files are kept)
 *   npm run audio -- --dry-run show how many clips / characters would be generated
 *   npm run audio -- --only lt-LT
 *
 * Azure's free tier (F0) covers 0.5 million characters a month; the whole course is far below that.
 * The key is only read from the environment and never written anywhere.
 */
const fs = require('fs');
const path = require('path');
const { audioKey, audioTexts } = require('../public/shared.js');
const lt = require('../content/lithuanian.js');
const pt = require('../content/portuguese.js');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'public', 'audio');
const MANIFEST = path.join(OUT, 'manifest.json');

// One voice per accent. Change the names here to try other Azure voices.
const VOICES = [
  { locale: 'lt-LT', name: 'lt-LT-OnaNeural', course: lt },
  { locale: 'pt-BR', name: 'pt-BR-FranciscaNeural', course: pt },
  { locale: 'pt-PT', name: 'pt-PT-RaquelNeural', course: pt },
];

const args = process.argv.slice(2);
const DRY = args.includes('--dry-run');
const onlyIdx = args.indexOf('--only');
const ONLY = onlyIdx >= 0 ? args[onlyIdx + 1] : null;
const KEY = process.env.AZURE_SPEECH_KEY;
const REGION = process.env.AZURE_SPEECH_REGION;

const xml = (s) => s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function synth(voice, text) {
  // a slightly slower rate suits learners; the app can slow it further
  const ssml = `<speak version="1.0" xml:lang="${voice.locale}"><voice name="${voice.name}"><prosody rate="-8%">${xml(text)}</prosody></voice></speak>`;
  for (let attempt = 1; attempt <= 5; attempt++) {
    const res = await fetch(`https://${REGION}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': KEY,
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
        'User-Agent': 'languageLearn-audio',
      },
      body: ssml,
    });
    if (res.ok) return Buffer.from(await res.arrayBuffer());
    if (res.status === 429 || res.status >= 500) { await sleep(1000 * attempt * attempt); continue; }
    const body = (await res.text()).slice(0, 200);
    throw new Error(`Azure returned ${res.status} for "${text}": ${body}`);
  }
  throw new Error(`Gave up on "${text}" after repeated rate limits`);
}

function readManifest() {
  try { return JSON.parse(fs.readFileSync(MANIFEST, 'utf8')); } catch { return { ext: 'mp3', voices: {} }; }
}

async function main() {
  if (!DRY && (!KEY || !REGION)) {
    console.error('Set AZURE_SPEECH_KEY and AZURE_SPEECH_REGION first (see the README), or use --dry-run.');
    process.exit(1);
  }
  const manifest = readManifest();
  manifest.ext = 'mp3';
  manifest.voices = manifest.voices || {};
  manifest.generator = 'Azure AI Speech neural text-to-speech';

  let totalChars = 0;
  for (const voice of VOICES) {
    if (ONLY && voice.locale !== ONLY) continue;
    const dir = path.join(OUT, voice.locale);
    fs.mkdirSync(dir, { recursive: true });
    const texts = audioTexts(voice.course);
    const todo = texts.filter((t) => !fs.existsSync(path.join(dir, `${audioKey(t)}.mp3`)));
    const chars = todo.reduce((n, t) => n + t.length, 0);
    totalChars += chars;
    console.log(`${voice.locale} (${voice.name}): ${texts.length} texts, ${todo.length} to generate (${chars} characters)`);
    if (DRY) continue;

    let done = 0;
    const queue = todo.slice();
    async function worker() {
      while (queue.length) {
        const t = queue.shift();
        const buf = await synth(voice, t);
        fs.writeFileSync(path.join(dir, `${audioKey(t)}.mp3`), buf);
        done++;
        if (done % 25 === 0 || done === todo.length) process.stdout.write(`  ${done}/${todo.length}\r`);
      }
    }
    await Promise.all([worker(), worker(), worker()]);
    if (todo.length) console.log('');

    // the manifest lists only files that exist and belong to current texts
    const keys = texts.map(audioKey).filter((k) => fs.existsSync(path.join(dir, `${k}.mp3`)));
    manifest.voices[voice.locale] = { name: voice.name, files: [...new Set(keys)].sort() };
  }

  if (DRY) {
    console.log(`\nTotal to generate: ${totalChars} characters (Azure free tier: 500,000 a month).`);
    return;
  }
  fs.writeFileSync(MANIFEST, JSON.stringify(manifest) + '\n');
  console.log(`Wrote ${path.relative(ROOT, MANIFEST)}`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
