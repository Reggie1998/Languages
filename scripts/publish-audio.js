'use strict';
/*
 * Commits and pushes new, re-recorded or deleted recordings (public/audio/) so the hosted app gets them.
 * Only public/audio is committed; any other changes in the project are left alone.
 *
 *   npm run publish-audio
 */
const { execFileSync } = require('child_process');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

const lines = git('status', '--porcelain', '--untracked-files=all', '--', 'public/audio').split('\n').filter(Boolean);
if (!lines.length) {
  console.log('No new recordings to publish.');
  process.exit(0);
}

const wav = lines.filter((l) => l.trim().endsWith('.wav'));
const added = wav.filter((l) => /^(\?\?|A)/.test(l)).length;
const changed = wav.filter((l) => /^( M|M)/.test(l)).length;
const removed = wav.filter((l) => /^( D|D)/.test(l)).length;
const parts = [
  added && `add ${added} recording${added === 1 ? '' : 's'}`,
  changed && `re-record ${changed}`,
  removed && `remove ${removed}`,
].filter(Boolean);
const message = parts.length ? parts.join(', ').replace(/^./, (c) => c.toUpperCase()) : 'Update audio manifest';

git('add', '--all', '--', 'public/audio');
git('commit', '-m', message, '--', 'public/audio');
console.log(`Committed: ${message}`);
console.log('Pushing…');
execFileSync('git', ['push'], { cwd: ROOT, stdio: 'inherit' });
console.log('Done. GitHub Pages updates in a minute or two; reopen the app on your phone to get them.');
