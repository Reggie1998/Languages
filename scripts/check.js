'use strict';
// Validates the course content: unique words and meanings, complete fields, valid quiz answers.
const path = require('path');
const files = ['lithuanian.js', 'portuguese.js'];
let problems = 0;
const bad = (msg) => { problems++; console.log('  ✗ ' + msg); };

for (const f of files) {
  const c = require(path.join(__dirname, '..', 'content', f));
  console.log(`${c.name}: ${c.words.length} words, ${c.lessons.length} lessons, ${c.tips.length} tips`);
  const seenW = new Map(); const seenEn = new Map();
  c.words.forEach((x, i) => {
    for (const k of ['w', 'en', 'pos', 'ex', 'exEn']) if (!x[k]) bad(`word #${i + 1} ${x.w}: missing ${k}`);
    if (seenW.has(x.w)) bad(`duplicate word "${x.w}" (#${seenW.get(x.w)} and #${i + 1})`); else seenW.set(x.w, i + 1);
    if (seenEn.has(x.en)) bad(`duplicate meaning "${x.en}" (${seenEn.get(x.en)} and ${x.w})`); else seenEn.set(x.en, x.w);
  });
  const ids = new Set();
  for (const l of c.lessons) {
    if (ids.has(l.id)) bad(`duplicate lesson id ${l.id}`); ids.add(l.id);
    if (!l.title || !Array.isArray(l.body) || !l.body.length) bad(`lesson ${l.id}: missing title/body`);
    if (!l.quiz || !l.quiz.length) bad(`lesson ${l.id}: no quiz`);
    for (const q of l.quiz || []) {
      if (!q.a || q.c == null || !q.a[q.c]) bad(`lesson ${l.id}: bad answer index in "${q.q}"`);
      if (new Set(q.a).size !== q.a.length) bad(`lesson ${l.id}: duplicate options in "${q.q}"`);
    }
    if (l.table) l.table.rows.forEach((r) => { if (r.length !== l.table.head.length) bad(`lesson ${l.id}: table row width ${r.length} != ${l.table.head.length}`); });
  }
}
console.log(problems ? `\n${problems} problem(s) found.` : '\nAll content checks passed.');
process.exit(problems ? 1 : 0);
