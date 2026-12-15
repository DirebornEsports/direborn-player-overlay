// YouTube live chat for scene?s=chat. Two calls, no state kept here:
//   ?channel=<@handle | UC... | video link>  -> { chatId } ('' = not live)
//   ?chatId=...&token=...                    -> { msgs, token, wait }
// Keys (YouTube Data API v3) live in the Vercel project settings: YT_API_KEY for everyone, YT_API_KEY_1 .. _10 for one preset (&p=).
// shortcut: every open chat scene spends the same daily YouTube quota, ask Google for more quota when many players stream at once
const text = (m) => String(m || '').replace(/<[^>]*>/g, '');

async function yt(path, key) {
  const r = await (await fetch(`https://www.googleapis.com/youtube/v3/${path}&key=${key}`, { signal: AbortSignal.timeout(8000) })).json();
  if (r.error) {
    const why = r.error.errors?.[0]?.reason || '';
    throw Object.assign(new Error(text(r.error.message)), { why: /quota|dailyLimit/i.test(why + r.error.message) ? 'quota' : why });
  }
  return r;
}

export function parseChannel(v) {
  const s = String(v ?? '').trim();
  const video = s.match(/(?:[?&]v=|youtu\.be\/|\/live\/)([\w-]{11})/);
  if (video) return { video: video[1] };
  const id = s.match(/(?:^|\/channel\/)(UC[\w-]{22})(?:$|[/?])/);
  if (id) return { query: 'id=' + id[1] };
  const handle = s.match(/(?:^|youtube\.com\/)@?([\p{L}\p{N}._·-]{3,30})(?:$|[/?])/u);
  return handle ? { query: 'forHandle=' + encodeURIComponent('@' + handle[1]) } : null;
}

async function findChat({ video, query }, key) {
  let ids = video;
  if (!ids) {
    const uploads = (await yt(`channels?part=contentDetails&${query}`, key)).items?.[0]?.contentDetails.relatedPlaylists.uploads;
    if (!uploads) throw Object.assign(new Error('channel not found'), { why: 'channel' });
    const list = await yt(`playlistItems?part=contentDetails&maxResults=15&playlistId=${uploads}`, key);
    ids = (list.items || []).map((i) => i.contentDetails.videoId).join(',');
    if (!ids) return '';
  }
  const vids = (await yt(`videos?part=snippet,liveStreamingDetails&id=${ids}`, key)).items || [];
  // a running stream first; a scheduled one also has an open chat
  const pick = (kind) => vids.find((v) => v.snippet.liveBroadcastContent === kind && v.liveStreamingDetails?.activeLiveChatId);
  return (pick('live') || pick('upcoming'))?.liveStreamingDetails.activeLiveChatId || '';
}

export default async function handler(req, res) {
  const q = new URL(req.url, 'http://x').searchParams;
  const send = (code, body, cache = 'no-store') => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', cache); res.end(JSON.stringify(body)); };
  const p = q.get('p') || '';
  const key = (/^([1-9]|10)$/.test(p) && process.env['YT_API_KEY_' + p]) || process.env.YT_API_KEY;
  if (!key) return send(503, { error: 'key' });
  try {
    if (q.has('chatId')) {
      const r = await yt(`liveChat/messages?part=snippet,authorDetails&maxResults=200&liveChatId=${encodeURIComponent(q.get('chatId'))}${q.get('token') ? '&pageToken=' + encodeURIComponent(q.get('token')) : ''}`, key);
      return send(200, {
        token: r.nextPageToken || '', wait: r.pollingIntervalMillis || 0,
        msgs: (r.items || []).filter((m) => m.authorDetails && m.snippet?.displayMessage)
          .map((m) => ({ name: String(m.authorDetails.displayName || '').slice(0, 30), text: String(m.snippet.displayMessage).slice(0, 120) })),
      });
    }
    const ch = parseChannel(q.get('channel'));
    if (!ch) return send(400, { error: 'channel' });
    return send(200, { chatId: await findChat(ch, key) }, 'public, s-maxage=30');
  } catch (e) {
    console.error('youtube', e.why || '', e.message);
    return send(502, { error: e.why || 'youtube' });
  }
}
