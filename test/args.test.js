const assert = require('assert');
const y = require('../ytdlp');

const st = { dir: 'C:\\out', tpl: '%(title)s.%(ext)s', subLangs: 'en.*', sbMode: 'remove', sbCats: ['sponsor'], winSafe: true, limit: '5M', cookies: 'edge', extra: '--embed-metadata  -v' };

assert.strictEqual(y.isUrl('https://x.y/z'), true);
assert.strictEqual(y.isUrl('lofi beats'), false);
for (const s of ['www.youtube.com/watch?v=aqz', ' youtu.be/aqz ', 'x.co.uk:8080/']) assert.strictEqual(y.isUrl(s), true, s);
for (const s of ['node.js tutorial', 'node.js', 'AC/DC', 'and/or', 'see x.com/a now', '1.5/2']) assert.strictEqual(y.isUrl(s), false, s);
assert.deepStrictEqual([' youtu.be/a ', 'http://x.y/', 'aqz-KE'].map(y.toUrl), ['https://youtu.be/a', 'http://x.y/', 'aqz-KE']);
assert.deepStrictEqual(y.probeArgs('youtu.be/a', {}).slice(-1), ['https://youtu.be/a']);
assert.deepStrictEqual(y.probeArgs('lofi beats', {}).slice(-1), ['ytsearch20:lofi beats']);

const a = y.downloadArgs({ url: 'https://v', preset: '720', opts: { subs: true, thumb: true, sb: true } }, st);
const after = (f) => a[a.indexOf(f) + 1];
assert.strictEqual(after('-P'), 'C:\\out');
assert.strictEqual(after('-r'), '5M');
assert.strictEqual(after('--remux-video'), 'webm>mkv'); // cover art needs a container that can hold it
assert.ok(!y.downloadArgs({ url: 'u', format: '248+251', merge: 'WebM', opts: { thumb: true } }, {}).includes('--embed-thumbnail'));
assert.strictEqual(after('--sponsorblock-remove'), 'sponsor');
assert.ok(y.downloadArgs({ url: 'u', opts: { sb: true } }, { ...st, sbMode: 'off' }).includes('--sponsorblock-remove'));
assert.ok(!y.downloadArgs({ url: 'u', opts: {} }, st).includes('--sponsorblock-remove'));
assert.strictEqual(after('--cookies-from-browser'), 'edge');
assert.ok(a.includes('--embed-subs') && a.includes('--windows-filenames') && a.includes('-v'));
assert.strictEqual(a[0], '--ignore-config');
assert.strictEqual(y.probeArgs('x', {})[0], '--ignore-config');
assert.deepStrictEqual(a.slice(-2), ['--', 'https://v']); // url last, after "--" so it can't be read as an option

// Another quality of a file on disk gets its own name; first downloads, repeats and other file types do not.
const have = [{ ext: 'mp4', quality: '1080' }, { ext: 'mp4', quality: 'small', alt: true }];
const alt = (preset, h = have) => y.altName({ url: 'u', preset }, h);
assert.deepStrictEqual([alt('720', []), alt('1080'), alt('mp3'), alt('720'), alt('small')], ['', '', '', ' (720p)', ' (small)']);
assert.deepStrictEqual(['1080', '720'].map((p) => alt(p, [{ ext: 'mp4', height: 1080 }])), ['', ' (720p)']); // entry from an older version
assert.strictEqual(y.altName({ url: 'u', format: '136+140' }, have), ' (%(format_id)s)');
const o = (tpl) => { const x = y.downloadArgs({ url: 'u', alt: ' (720p)' }, { tpl }); return x[x.indexOf('-o') + 1]; };
assert.deepStrictEqual(['%(title)s.%(ext)s', '%(title)s', ''].map(o), ['%(title)s (720p).%(ext)s', '%(title)s (720p)', '%(title)s [%(id)s] (720p).%(ext)s']);

const c = y.downloadArgs({ url: 'u', format: '401+251', merge: 'MKV', opts: {} }, {});
assert.strictEqual(c[c.indexOf('-f') + 1], '401+251');
assert.strictEqual(c[c.indexOf('--merge-output-format') + 1], 'mkv');
assert.ok(!c.includes('--embed-subs'));

// Sites with one file, or no stated height, still get something; preferred formats stay first.
const fmt = (preset) => { const x = y.downloadArgs({ url: 'u', preset }, {}); return x[x.indexOf('-f') + 1].split('/'); };
assert.deepStrictEqual([fmt('1080')[0], fmt('1080').pop()], ['bv*[height<=1080][vcodec^=avc]+ba[ext=m4a]', 'w']);
assert.deepStrictEqual([fmt('audio').pop(), fmt('mp3').pop()], ['b', 'b']);

const S = y.SEP;
assert.deepStrictEqual(y.parseLine(`P${S}downloading${S}100${S}NA${S}400${S}50.5${S}6${S}NA${S}NA`),
  { type: 'progress', status: 'downloading', done: 100, total: 400, speed: 50.5, eta: 6, frag: null, frags: null });
assert.deepStrictEqual(y.parseLine(`X${S}started${S}Merger`), { type: 'pp', status: 'started', name: 'Merger' });
assert.strictEqual(y.parseLine(`D${S}{"title":"a|b","filepath":"C:\\\\x.mp4"}`).info.filepath, 'C:\\x.mp4');
assert.strictEqual(y.parseLine('[download] whatever'), null);
console.log('ok');
