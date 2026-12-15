// Local server: static files + /api/chat, the way Vercel serves them. YT_API_KEY=... npm run dev
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import chat from './api/chat.js';
const root = fileURLToPath(new URL('.', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.webm': 'video/webm', '.mp4': 'video/mp4' };
export const server = http.createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/api/chat') return chat(req, res);
  if (p === '/') p = '/index';
  if (!extname(p)) p += '.html';
  try { const b = await readFile(join(root, normalize(p))); res.setHeader('content-type', TYPES[extname(p)] || 'text/plain'); res.end(b); }
  catch { res.statusCode = 404; res.end('404'); }
});
if (process.argv[1] === fileURLToPath(import.meta.url)) server.listen(process.env.PORT || 8126, '127.0.0.1', () => console.log('http://localhost:' + server.address().port));
