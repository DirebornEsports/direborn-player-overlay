// Shoots every scene at 1080p and 1440p and checks transparency, long names, escaping and the chat flow (YouTube is mocked).
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { parseChannel } from './api/chat.js';
import { server } from './dev.mjs';
const { chromium } = createRequire(join(execSync('npm root -g').toString().trim(), 'x.js'))('playwright');

const UC = 'UC' + 'a'.repeat(22);
assert.deepEqual(parseChannel('@direborn.esports'), { query: 'forHandle=%40direborn.esports' });
assert.deepEqual(parseChannel('https://www.youtube.com/@direborn'), { query: 'forHandle=%40direborn' });
assert.deepEqual(parseChannel('https://youtube.com/channel/' + UC), { query: 'id=' + UC });
assert.deepEqual(parseChannel('https://www.youtube.com/watch?v=abcdefghijk'), { video: 'abcdefghijk' });
assert.deepEqual(parseChannel('https://youtube.com/live/abcdefghijk?feature=share'), { video: 'abcdefghijk' });
assert.deepEqual(parseChannel('https://studio.youtube.com/video/abcdefghijk/livestreaming'), { video: 'abcdefghijk' });
assert.equal(parseChannel(''), null);

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;
mkdirSync('test-out', { recursive: true });

// YouTube stand-in behind the real /api/chat
const realFetch = globalThis.fetch; let live = false;
process.env.YT_API_KEY = 'test';
globalThis.fetch = async (u, o) => {
  u = String(u); if (!u.includes('googleapis.com/youtube')) return realFetch(u, o);
  const j = (b) => new Response(JSON.stringify(b));
  if (u.includes('/channels?')) return j({ items: [{ contentDetails: { relatedPlaylists: { uploads: 'UU1' } } }] });
  if (u.includes('/playlistItems?')) return j({ items: [{ contentDetails: { videoId: 'old' } }, { contentDetails: { videoId: 'now' } }] });
  if (u.includes('/videos?')) return j({ items: [{ snippet: { liveBroadcastContent: 'none' } }, ...(live ? [{ snippet: { liveBroadcastContent: 'live' }, liveStreamingDetails: { activeLiveChatId: 'CHAT' } }] : [])] });
  if (u.includes('pageToken')) return j({ error: { errors: [{ reason: 'quotaExceeded' }], message: 'quota' } });
  return j({ nextPageToken: 'T', items: Array.from({ length: 9 }, (_, i) => ({ authorDetails: { displayName: 'n' + i }, snippet: { displayMessage: i === 8 ? '<img src=x onerror=window.bad=1>' : 'halo ' + i } })) });
};
const get = async (p) => (await realFetch(base + p)).json();
assert.deepEqual(await get('/api/chat?channel=@abc'), { chatId: '' });
assert.deepEqual(await get('/api/chat?channel='), { error: 'channel' });
live = true;
assert.deepEqual(await get('/api/chat?channel=@abc'), { chatId: 'CHAT' });
assert.deepEqual(await get('/api/chat?chatId=CHAT&token=T'), { error: 'quota' });

const browser = await chromium.launch();
const who = 'name=Dreamocel&yt=@dreamocel&ig=@dreamocel&tt=@dreamocel&sw=saweria.co/dreamocel';
const long = 'name=' + 'W'.repeat(24) + '&yt=@' + 'w'.repeat(30) + '&ig=' + 'w'.repeat(30) + '&tt=' + 'w'.repeat(24) + '&sw=' + 'w'.repeat(30);
for (const [w, h] of [[1920, 1080], [2560, 1440]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  const k = w / 1920;
  // alpha of single points, read back from a screenshot with a transparent page background
  const alpha = async (png, pts) => { const p2 = await browser.newPage(); const r = await p2.evaluate(async ([b, pts]) => { const i = new Image(); i.src = 'data:image/png;base64,' + b; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return pts.map(([x, y]) => g.getImageData(x, y, 1, 1).data[3]); }, [png.toString('base64'), pts.map(([x, y]) => [Math.round(x * k), Math.round(y * k)])]); await p2.close(); return r; };
  for (const s of ['start', 'chat', 'cam', 'end']) for (const [tag, data] of [['', who], ['-panjang', long]]) {
    await page.goto(`${base}/scene?s=${s}&${data}${s === 'chat' ? '&demo=1' : ''}`, { waitUntil: 'networkidle' });
    if (s === 'chat') await page.evaluate(() => document.body.classList.remove('demo'));
    await page.waitForTimeout(1500);
    const png = await page.screenshot({ path: `test-out/${s}${tag}-${w}.png`, omitBackground: true });
    const over = await page.$$eval('.on [data-name], .on [data-soc], .on .hd', (l) => l.filter((e) => e.scrollWidth > e.clientWidth + 1 || (e.matches(".bar .soc") && e.scrollHeight > e.clientHeight + 1)).map((e) => e.className || 'name'));
    assert.deepEqual(over, [], `${s}${tag} ${w}: teks kepotong`);
    if (s === 'chat') assert.deepEqual(await alpha(png, [[50, 300], [760, 400], [1470, 500], [760, 835], [10, 860]]), [0, 0, 0, 0, 255], 'lubang chat ' + w);
    else if (s === 'cam') assert.deepEqual(await alpha(png, [[1530, 96], [1710, 200], [1890, 295], [500, 500], [1521, 200]]), [0, 0, 0, 0, 0], 'lubang cam ' + w);
    else assert.deepEqual(await alpha(png, [[5, 5], [960, 540]]), [255, 255], s + ' penuh ' + w);
  }
  await page.goto(base + '/stinger');
  // the dev server has no byte ranges, so seek in a blob copy; real playback is checked by the wait
  await page.waitForFunction(() => document.getElementById('v').currentTime > 0.3);
  await page.evaluate(async () => { const v = document.getElementById('v'); v.onended = null; const b = await (await fetch(v.src)).blob(); v.src = URL.createObjectURL(b); await new Promise((r) => { v.onloadeddata = r; }); });
  const at = async (t) => { await page.evaluate((t) => new Promise((r) => { const v = document.getElementById('v'); v.pause(); v.onseeked = () => requestAnimationFrame(() => requestAnimationFrame(r)); v.currentTime = t; }), t); await page.waitForTimeout(200); return alpha(await page.screenshot({ path: `test-out/stinger-${t}-${w}.png`, omitBackground: true }), [[960, 540]]); };
  assert.deepEqual(await at(0.1), [0], 'stinger awal transparan'); assert.deepEqual(await at(0.95), [255], 'stinger tengah penuh');
  assert.deepEqual(errs, []); await page.close();
}
// the real chat path: last 5 of the backlog, text stays text
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto(base + '/scene?s=chat&' + who); await page.waitForFunction(() => document.querySelectorAll('.m').length === 5, null, { timeout: 15000 });
assert.equal(await page.evaluate(() => window.bad), undefined);
assert.equal(await page.locator('.m span').last().textContent(), '<img src=x onerror=window.bad=1>');
// setup page + Saweria alert filled the way Saweria fills it
await page.goto(base + '/'); await page.fill('[name=name]', 'A & B'); assert.match(await page.locator('code').first().textContent(), /s=start&name=A\+%26\+B$/); await page.click('#save');
await page.getByLabel('Preset 3').check(); assert.equal(await page.inputValue('[name=name]'), ''); await page.fill('[name=name]', 'PotaT2');
assert.match(await page.locator('code').nth(1).textContent(), /s=chat&name=PotaT2$/);
// platforms switched off leave the links; YouTube still feeds the chat
await page.fill('[name=yt]', '@pota'); await page.fill('[name=ig]', '@pota'); await page.fill('[name=tt]', '@pota');
await page.getByLabel('Tampilkan YouTube').uncheck(); await page.getByLabel('Tampilkan TikTok').uncheck();
assert.match(await page.locator('code').nth(0).textContent(), /s=start&name=PotaT2&ig=%40pota$/);
const chatUrl = await page.locator('code').nth(1).textContent(); assert.match(chatUrl, /s=chat&name=PotaT2&ig=%40pota&yt=%40pota&noyt=1$/);
const strip = await browser.newPage(); await strip.goto(chatUrl); assert.equal(await strip.locator('.bar .soc').textContent(), 'instagram@pota');
await strip.waitForFunction(() => document.querySelectorAll('.m').length === 5); 
// two presets on one channel, each with its own stream link
await page.fill('[name=live]', 'https://youtu.be/abcdefghijk');
assert.doesNotMatch(await page.locator('code').first().textContent(), /live=/);
const liveUrl = await page.locator('code').nth(1).textContent(); assert.match(liveUrl, /&live=https%3A%2F%2Fyoutu.be%2Fabcdefghijk$/);
const asked = strip.waitForRequest((r) => r.url().includes('/api/chat?channel=')); await strip.goto(liveUrl);
assert.equal(new URL((await asked).url()).searchParams.get('channel'), 'https://youtu.be/abcdefghijk'); await strip.close();
assert.equal(await page.textContent('#saved'), 'Belum disimpan');
// switching keeps the unsaved preset on screen, only a saved one survives a reload
await page.getByLabel('Preset 2').check(); await page.getByLabel('Preset 3').check(); assert.equal(await page.inputValue('[name=name]'), 'PotaT2');
assert.equal(await page.evaluate(() => JSON.parse(localStorage.playerOverlay).sets[3]), undefined);
await page.click('#save'); assert.equal(await page.textContent('#saved'), 'Tersimpan');
await page.fill('[name=name]', 'salah'); page.once('dialog', (d) => d.accept());
await page.reload(); assert.equal(await page.inputValue('[name=name]'), 'PotaT2'); assert.equal(await page.getByLabel('Tampilkan TikTok').isChecked(), false); await page.screenshot({ path: 'test-out/setup-pilih.png' }); await page.getByLabel('Preset 1', { exact: false }).first().check(); assert.equal(await page.inputValue('[name=name]'), 'A & B');
await page.screenshot({ path: 'test-out/setup.png', fullPage: true });
const html = readFileSync('saweria/alert.html', 'utf8').replaceAll('__ORIGIN__', base).replace('{donator}', 'warnet_bekasi').replace('{amount}', 'Rp50.000').replace('{message}', 'GG bang, gas terus!').replace('{media}', '');
const css = readFileSync('saweria/alert.css', 'utf8'); assert.ok(css.length < 5120, 'CSS Saweria kepanjangan: ' + css.length);
await page.setViewportSize({ width: 900, height: 400 }); await page.setContent(`<style>${css}</style>${html}`, { waitUntil: 'networkidle' }); await page.waitForTimeout(1800);
await page.screenshot({ path: 'test-out/saweria.png' });
await browser.close(); server.close(); console.log('ok');
