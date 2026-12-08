'use strict';
// Builds the static, installable version of the app into _site/ (what GitHub Pages serves):
// everything in public/ plus the course content under content/.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.resolve(ROOT, process.argv[2] || '_site');

fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'public'), OUT, { recursive: true });
fs.cpSync(path.join(ROOT, 'content'), path.join(OUT, 'content'), { recursive: true });

for (const f of ['icon-192.png', 'icon-512.png']) {
  if (!fs.existsSync(path.join(OUT, f))) console.warn(`warning: public/${f} is missing (needed for the iPhone home-screen icon)`);
}
console.log(`Built ${path.relative(ROOT, OUT)}/`);
