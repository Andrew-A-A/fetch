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
assert.strictEqual(after('--sponsorblock-remove'), 'sponsor');
assert.strictEqual(after('--cookies-from-browser'), 'edge');
assert.ok(a.includes('--embed-subs') && a.includes('--windows-filenames') && a.includes('-v'));
assert.strictEqual(a[0], '--ignore-config');
assert.strictEqual(y.probeArgs('x', {})[0], '--ignore-config');
assert.deepStrictEqual(a.slice(-2), ['--', 'https://v']); // url last, after "--" so it can't be read as an option

const c = y.downloadArgs({ url: 'u', format: '401+251', merge: 'MKV', opts: {} }, {});
assert.strictEqual(c[c.indexOf('-f') + 1], '401+251');
assert.strictEqual(c[c.indexOf('--merge-output-format') + 1], 'mkv');
assert.ok(!c.includes('--embed-subs'));

const S = y.SEP;
assert.deepStrictEqual(y.parseLine(`P${S}downloading${S}100${S}NA${S}400${S}50.5${S}6${S}NA${S}NA`),
  { type: 'progress', status: 'downloading', done: 100, total: 400, speed: 50.5, eta: 6, frag: null, frags: null });
assert.deepStrictEqual(y.parseLine(`X${S}started${S}Merger`), { type: 'pp', status: 'started', name: 'Merger' });
assert.strictEqual(y.parseLine(`D${S}{"title":"a|b","filepath":"C:\\\\x.mp4"}`).info.filepath, 'C:\\x.mp4');
assert.strictEqual(y.parseLine('[download] whatever'), null);
console.log('ok');
