'use strict';
// languageLearn: a tiny zero-dependency local server.
// Serves the app (public/), the course content (content/) and saves progress to data/progress.json.
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const ROOT = __dirname;
const DATA = path.join(ROOT, 'data');
const PROGRESS = path.join(DATA, 'progress.json');
const PORT = Number(process.env.PORT) || 4321;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

function serveFile(res, base, rel) {
  const file = path.normalize(path.join(base, rel));
  if (!file.startsWith(base + path.sep)) return send(res, 403, '{"error":"Forbidden"}');
  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, '{"error":"Not found"}');
    send(res, 200, buf, MIME[path.extname(file).toLowerCase()] || 'application/octet-stream');
  });
}

function readBody(req, limit = 4 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('Body too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = decodeURIComponent(url.pathname);

  if (p === '/api/progress') {
    if (req.method === 'GET') {
      fs.readFile(PROGRESS, 'utf8', (err, txt) => send(res, 200, err ? '{}' : txt));
      return;
    }
    if (req.method === 'PUT') {
      try {
        const body = await readBody(req);
        const parsed = JSON.parse(body);
        if (!parsed || typeof parsed !== 'object') throw new Error('Expected an object');
        fs.mkdirSync(DATA, { recursive: true });
        const tmp = PROGRESS + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(parsed, null, 2));
        fs.renameSync(tmp, PROGRESS);
        send(res, 200, '{"ok":true}');
      } catch (e) {
        send(res, 400, JSON.stringify({ error: e.message }));
      }
      return;
    }
    return send(res, 405, '{"error":"Method not allowed"}');
  }

  if (req.method !== 'GET') return send(res, 405, '{"error":"Method not allowed"}');
  if (p.startsWith('/content/')) return serveFile(res, path.join(ROOT, 'content'), p.slice('/content/'.length));
  return serveFile(res, path.join(ROOT, 'public'), p === '/' ? 'index.html' : p.slice(1));
});

// `npm run lan` (or --lan) also accepts devices on your local network, e.g. your phone on the same Wi-Fi.
const LAN = process.argv.includes('--lan') || process.env.LAN === '1';

function lanAddresses() {
  return Object.values(os.networkInterfaces()).flat()
    .filter((a) => a && a.family === 'IPv4' && !a.internal)
    .map((a) => a.address);
}

server.listen(PORT, LAN ? '0.0.0.0' : '127.0.0.1', () => {
  console.log(`languageLearn running at http://localhost:${PORT}`);
  if (!LAN) return;
  const ips = lanAddresses();
  if (!ips.length) {
    console.log('LAN mode is on, but no network address was found. Is this computer connected to Wi-Fi?');
    return;
  }
  console.log('\nOn your phone (same Wi-Fi), open:');
  ips.forEach((ip) => console.log(`  http://${ip}:${PORT}`));
  console.log('\nIf Windows asks about the firewall, allow Node on private networks only.');
  console.log('Anyone on this network can open the app while it runs in this mode; use it on your home Wi-Fi, not public Wi-Fi.');
});
