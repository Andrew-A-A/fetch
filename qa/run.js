// node qa/run.js [group ...]   Drives the real app in throwaway profiles; five groups at a time. Exit code 1 if anything fails.
// Needs ffmpeg, ffprobe and yt-dlp on PATH, and Electron (npm install, then npx install-electron). "youtube" needs internet. Windows only (taskkill, PowerShell).
// QA_APP = app folder to test (default: this repo), QA_ELECTRON = electron.exe, QA_TMP = work folder, YTDLP_PATH = yt-dlp to use.
const { spawn, execFileSync } = require('child_process'), fs = require('fs'), path = require('path');
const E = process.env;
E.QA_APP ||= path.join(__dirname, '..');
E.QA_ELECTRON ||= path.join(__dirname, '..', 'node_modules', 'electron', 'dist', 'electron.exe');
E.QA_TMP ||= path.join(require('os').tmpdir(), 'fetch-qa');
E.QA_FX ||= path.join(E.QA_TMP, 'fixtures');
function fixtures() { // small test clips, made once
  if (fs.existsSync(path.join(E.QA_FX, 'big.mp4'))) return;
  fs.mkdirSync(E.QA_FX, { recursive: true });
  const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { cwd: E.QA_FX, stdio: 'inherit' });
  const v = (size, d = 8) => ['-f', 'lavfi', '-i', `testsrc=size=${size}:rate=25:duration=${d}`], a = (d = 8) => ['-f', 'lavfi', '-i', `sine=frequency=440:duration=${d}`];
  const x = ['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p'], hls = ['-f', 'hls', '-hls_time', '2', '-hls_list_size', '0'];
  ff(...v('640x360'), ...a(), ...x, '-c:a', 'aac', 'direct.mp4');
  ff(...v('640x360'), ...a(), '-c:v', 'libvpx', '-b:v', '300k', '-c:a', 'libopus', 'direct.webm');
  ff(...v('640x360', 1), '-frames:v', '1', 'thumb.jpg');
  for (const [h, w] of [[360, 640], [720, 1280], [1080, 1920]]) ff(...v(`${w}x${h}`), ...x, '-g', '50', ...hls, `v${h}.m3u8`);
  ff(...a(), '-c:a', 'aac', ...hls, 'a.m3u8');
  ff('-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=60', ...a(60), ...x, '-b:v', '6M', '-c:a', 'aac', 'big.mp4');
}
const all = ['timer', 'youtube', 'queue', 'subs', 'home', 'settings', 'download', 'playlist', 'queue2', 'download2', 'shell', 'library'];
if (process.env.QA_GROUP) (async () => {
  const g = process.env.QA_GROUP, s = await require('./server')(process.env.QA_FX), res = [];
  const t = async (id, name, fn) => { let e = null; try { await fn(); } catch (x) { e = String(x.message || x).split('\n').filter(Boolean).slice(0, 14).join(' | ').slice(0, 900); } res.push({ id, name, ok: !e, e }); };
  try { await require('./scenarios')[g]({ t, B: s.base }); } catch (e) { res.push({ id: g.toUpperCase() + '-SETUP', name: 'group aborted', ok: false, e: e.stack.slice(0, 600) }); }
  fs.writeFileSync(path.join(process.env.QA_TMP, g + '.json'), JSON.stringify(res)); process.exit(0);
})(); else (async () => {
  fixtures();
  const pick = process.argv.slice(2).length ? process.argv.slice(2) : all, q = [...pick]; const t0 = Date.now();
  const worker = async () => { for (let g; (g = q.shift());) { try { fs.unlinkSync(path.join(process.env.QA_TMP, g + '.json')); } catch {} await new Promise((r) => spawn(process.execPath, [__filename], { env: { ...process.env, QA_GROUP: g }, stdio: 'inherit' }).on('close', r)); } };
  await Promise.all(Array.from({ length: 5 }, worker));
  let bad = 0, n = 0;
  for (const g of pick) { let r = []; try { r = JSON.parse(fs.readFileSync(path.join(process.env.QA_TMP, g + '.json'))); } catch { r = [{ id: g, name: 'no result', ok: false, e: 'group crashed' }]; } for (const x of r) { n++; if (!x.ok) bad++; console.log(`${x.ok ? 'PASS' : 'FAIL'} ${x.id} ${x.name}${x.ok ? '' : '\n       ' + x.e}`); } }
  console.log(`\n${n - bad} passed, ${bad} failed, ${Math.round((Date.now() - t0) / 1000)} s`); process.exit(bad ? 1 : 0);
})();
