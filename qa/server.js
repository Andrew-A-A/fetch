// Local media site: every video page is JSON-LD that yt-dlp's generic extractor reads. No external traffic.
const http = require('http'), fs = require('fs'), path = require('path');
module.exports = (fx) => new Promise((res) => {
  const s = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x'), p = u.pathname, B = `http://127.0.0.1:${s.address().port}`;
    const send = (t, b, c = 200) => { r.writeHead(c, { 'content-type': t, 'content-length': Buffer.byteLength(b) }); r.end(q.method === 'HEAD' ? '' : b); };
    let m;
    const page = (title, media, date = '2026-06-15', thumb = true) => send('text/html', `<html><head><title>${title}</title><script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'VideoObject', name: title, contentUrl: media, thumbnailUrl: thumb ? `${B}/f/thumb.jpg` : undefined, duration: 'PT8S', uploadDate: date, hasPart: [{ '@type': 'Clip', name: 'Intro', startOffset: 0, endOffset: 4 }, { '@type': 'Clip', name: 'Main', startOffset: 4, endOffset: 8 }] })}</script></head><body></body></html>`);
    if ((m = p.match(/^\/hls\/(\w+)\.m3u8$/))) return send('application/x-mpegurl', ['#EXTM3U', `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="en",LANGUAGE="en",DEFAULT=YES,URI="${B}/f/a.m3u8"`, ...[[360, 640, 4e5], [720, 1280, 9e5], [1080, 1920, 2e6]].flatMap(([h, w, b]) => [`#EXT-X-STREAM-INF:BANDWIDTH=${b},RESOLUTION=${w}x${h},CODECS="avc1.42c01e,mp4a.40.2",AUDIO="aud"`, `${B}/f/v${h}.m3u8`]), ''].join('\n'));
    if ((m = p.match(/^\/watch\/(\w+)$/))) return page(`Video ${m[1]}`, `${B}/hls/${m[1]}.m3u8`);
    if ((m = p.match(/^\/webm\/(\w+)$/))) return page(`Webm ${m[1]}`, `${B}/media/${m[1]}.webm`);
    if ((m = p.match(/^\/slow\/(\w+)$/))) return page(`Slow ${m[1]}`, `${B}/media/slow_${m[1]}.mp4`);
    if (p === '/feed.xml') { const n = +(u.searchParams.get('n') || 5); return send('application/rss+xml', `<?xml version="1.0"?><rss version="2.0"><channel><title>QA Feed</title><link>${B}</link>${Array.from({ length: n }, (_, i) => `<item><title>Episode ${i + 1}${i % 2 ? ' tutorial' : ' vlog'}</title><link>${B}/watch/ep${i + 1}</link></item>`).join('')}</channel></rss>`); }
    let f = p.startsWith('/f/') ? path.join(fx, path.basename(p)) : (m = p.match(/^\/media\/(slow_)?\w+\.(mp4|webm)$/)) ? path.join(fx, m[1] ? 'big.mp4' : `direct.${m[2]}`) : null;
    if (!f || !fs.existsSync(f)) return send('text/plain', 'nope', 404);
    const size = fs.statSync(f).size, rg = (q.headers.range || '').match(/bytes=(\d+)-(\d*)/), a = rg ? +rg[1] : 0, z = rg && rg[2] ? Math.min(+rg[2], size - 1) : size - 1;
    const type = { '.mp4': 'video/mp4', '.webm': 'video/webm', '.jpg': 'image/jpeg', '.ts': 'video/mp2t', '.m3u8': 'application/x-mpegurl' }[path.extname(f)];
    r.writeHead(rg ? 206 : 200, { 'content-type': type, 'accept-ranges': 'bytes', 'content-length': z - a + 1, ...(rg && { 'content-range': `bytes ${a}-${z}/${size}` }) });
    if (q.method === 'HEAD') return r.end();
    if (!m || !m[1]) return fs.createReadStream(f, { start: a, end: z }).pipe(r);
    let o = a; const fd = fs.openSync(f, 'r'); // ~1.6 MB/s
    const t = setInterval(() => { const n = Math.min(163840, z - o + 1); if (n <= 0) { clearInterval(t); return r.end(); } const b = Buffer.alloc(n); fs.readSync(fd, b, 0, n, o); o += n; r.write(b); }, 100);
    r.on('close', () => { clearInterval(t); try { fs.closeSync(fd); } catch {} });
  });
  s.listen(0, '127.0.0.1', () => res({ base: `http://127.0.0.1:${s.address().port}`, close: () => { s.closeAllConnections(); s.close(); } }));
});
