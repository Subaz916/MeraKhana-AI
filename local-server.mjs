import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CONFIG } from './api/_config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.txt': 'text/plain; charset=utf-8'
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Access-Control-Allow-Origin': '*', ...headers });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function enhanceRes(res) {
  res.status = (code) => { res.statusCode = code; return res; };
  res.setHeader = ((orig) => (k, v) => { orig.call(res, k, v); return res; })(res.setHeader.bind(res));
  res.json = (obj) => {
    if (!res.getHeader('Content-Type')) res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(obj));
    return res;
  };
  return res;
}

async function handleApi(req, res, pathname) {
  const clean = pathname.replace(/^\/+|\/+$/g, '');
  if (!clean.startsWith('api/')) {
    return send(res, 404, JSON.stringify({ error: 'API route not found.' }), { 'Content-Type': 'application/json; charset=utf-8' });
  }
  const rel = clean.slice(4); // remove "api/"
  if (!rel || rel.includes('..') || rel.includes('\\')) {
    return send(res, 404, JSON.stringify({ error: 'API route not found.' }), { 'Content-Type': 'application/json; charset=utf-8' });
  }
  const file = path.join(ROOT, 'api', ...rel.split('/')) + '.js';
  if (!file.startsWith(path.join(ROOT, 'api')) || !fs.existsSync(file)) {
    return send(res, 404, JSON.stringify({ error: 'API route not found.' }), { 'Content-Type': 'application/json; charset=utf-8' });
  }

  const buf = await readBody(req);
  const raw = buf.toString('utf8');
  req.rawBody = raw;
  if (raw && String(req.headers['content-type'] || '').includes('application/json')) {
    try { req.body = JSON.parse(raw); } catch { req.body = {}; }
  } else {
    req.body = raw ? raw : {};
  }
  const { Readable } = await import('node:stream');
  const cloned = Readable.from(buf.length ? [buf] : []);
  Object.assign(cloned, {
    method: req.method,
    url: req.url,
    headers: req.headers,
    body: req.body
  });
  const u = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  cloned.query = Object.fromEntries(u.searchParams.entries());

  enhanceRes(res);

  const mod = await import(pathToFileURL(file).href + `?t=${Date.now()}`);
  const handler = mod.default;
  if (typeof handler !== 'function') {
    return send(res, 500, JSON.stringify({ error: 'Invalid API handler.' }), { 'Content-Type': 'application/json; charset=utf-8' });
  }
  return handler(cloned, res);
}

function safeFilePath(urlPath) {
  let p = decodeURIComponent(urlPath.split('?')[0].split('#')[0]);
  if (p === '/') p = '/index.html';
  const full = path.normalize(path.join(ROOT, p));
  if (!full.startsWith(ROOT)) return null;
  return full;
}

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = u.pathname;

    if (req.method === 'OPTIONS') {
      return send(res, 204, '', {
        'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization'
      });
    }

    if (pathname.startsWith('/api/')) {
      return await handleApi(req, res, pathname);
    }

    const filePath = safeFilePath(pathname);
    if (!filePath) return send(res, 403, 'Forbidden');

    let finalPath = filePath;
    if (fs.existsSync(finalPath) && fs.statSync(finalPath).isDirectory()) {
      finalPath = path.join(finalPath, 'index.html');
    }
    if (!fs.existsSync(finalPath)) {
      return send(res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
    }

    const ext = path.extname(finalPath).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    const data = fs.readFileSync(finalPath);
    return send(res, 200, data, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
  } catch (err) {
    console.error(err);
    return send(res, 500, JSON.stringify({ error: err.message || 'Server error' }), { 'Content-Type': 'application/json; charset=utf-8' });
  }
});

async function runLocalPushCronTick() {
  const publicKey = process.env.VAPID_PUBLIC_KEY || CONFIG.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY || CONFIG.VAPID_PRIVATE_KEY;
  const supabaseUrl = process.env.SUPABASE_URL || CONFIG.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || CONFIG.SUPABASE_SERVICE_ROLE_KEY;
  const hasVapid = !!(publicKey && privateKey);
  const hasSupabase = !!(supabaseUrl && serviceKey);
  if (!hasVapid || !hasSupabase) return;
  try {
    const mod = await import(pathToFileURL(path.join(ROOT, 'api', 'push-cron.js')).href + `?t=${Date.now()}`);
    const handler = mod.default;
    if (typeof handler !== 'function') return;
    const secret = process.env.CRON_SECRET || CONFIG.CRON_SECRET;
    const req = { method: 'POST', headers: { host: `localhost:${PORT}`, authorization: secret ? `Bearer ${secret}` : '' }, url: '/api/push-cron' };
    const res = enhanceRes({
      statusCode: 200,
      headers: {},
      setHeader(k,v){ this.headers[k]=v; },
      getHeader(k){ return this.headers[k]; },
      end(){},
      json(){ return this; }
    });
    await handler(req, res);
  } catch (e) {
    console.warn('[push-cron] tick failed:', e?.message || e);
  }
}

server.listen(PORT, () => {
  console.log(`MeraKhana AI running at http://localhost:${PORT}`);
  console.log('API ready: /api/analyze-food , /api/nutrition , /api/ai-coach , /api/verify-payment , /api/wallet-pay , /api/wallet-deposit , /api/push-*');
  runLocalPushCronTick();
  setInterval(runLocalPushCronTick, 60 * 1000);
});
