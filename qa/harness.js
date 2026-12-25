const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 20000, what = String(fn)) { const end = Date.now() + ms; let v; for (;;) { v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timed out waiting for ' + what); await sleep(80); } }
async function cdp(url) {
  const ws = new WebSocket(url), wait = new Map(), errs = []; let id = 0;
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { wait.get(m.id)(m); wait.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); };
  const send = (method, params = {}) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  await send('Runtime.enable');
  const ev = async (expression) => { const r = (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result; if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  return { send, ev, errs, close: () => ws.close() };
}
const port = () => new Promise((r) => { const s = require('net').createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
async function launch({ store = {}, rawStore, env = {}, waitReady = true, dir } = {}) {
  const root = dir || fs.mkdtempSync(path.join(process.env.QA_TMP || os.tmpdir(), 'run-'));
  const profile = path.join(root, 'profile'), out = path.join(root, 'out');
  fs.mkdirSync(profile, { recursive: true }); fs.mkdirSync(out, { recursive: true });
  if (!dir) fs.writeFileSync(path.join(profile, 'store.json'), rawStore ?? JSON.stringify({ library: [], subs: [], ...store, settings: { dir: out, bg: false, cookies: '', ...store.settings } }));
  const [dp, ip] = [await port(), await port()];
  const p = spawn(process.env.QA_ELECTRON, [`--inspect=127.0.0.1:${ip}`, `--remote-debugging-port=${dp}`, path.join(__dirname, 'entry.js')], { env: { ...process.env, QA_PROFILE: profile, XDG_CACHE_HOME: path.join(root, 'cache'), ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; p.stdout.on('data', (d) => { log += d; }); p.stderr.on('data', (d) => { log += d; });
  const get = (u) => fetch(u).then((r) => r.json()).catch(() => null);
  const page = await until(async () => ((await get(`http://127.0.0.1:${dp}/json`)) || []).find((t) => t.type === 'page' && t.url.includes('index.html')), 20000, 'window\n' + log);
  const w = await cdp(page.webSocketDebuggerUrl);
  const mt = await until(async () => ((await get(`http://127.0.0.1:${ip}/json`)) || [])[0], 10000, 'inspector');
  const m = await cdp(mt.webSocketDebuggerUrl);
  await w.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await until(() => w.ev('typeof S !== "undefined" && !!S.settings'), 15000, 'renderer state');
  if (waitReady) await until(() => w.ev('!!S.tools'), 30000, 'tools');
  const rect = (sel) => w.ev(`(() => { const e = typeof ${JSON.stringify(sel)} === 'string' && document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  // Real mouse input; hold = how long the button stays down (people: 80-150 ms).
  const click = async (sel, { hold = 100, button = 'left', count = 1 } = {}) => {
    const r = await until(() => rect(sel), 5000, sel);
    await w.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...r });
    for (let i = 1; i <= count; i++) { await w.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...r, button, clickCount: i }); await sleep(hold); await w.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...r, button, clickCount: i }); if (count > 1) await sleep(60); }
    await sleep(60);
  };
  const key = async (k, code = k, vk = 0, modifiers = 0) => { const text = k === 'Enter' ? '\r' : k === ' ' ? ' ' : undefined; await w.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, modifiers, text }); await w.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, modifiers }); await sleep(60); };
  const type = async (sel, t) => { if (sel) { await click(sel); await w.ev(`document.querySelector(${JSON.stringify(sel)}).select?.()`); } await w.send('Input.insertText', { text: t }); };
  const app = {
    root, out, profile, w, m, click, key, type, proc: p, log: () => log,
    ev: w.ev, main: m.ev,
    text: (sel = '#view') => w.ev(`document.querySelector(${JSON.stringify(sel)})?.innerText || ''`),
    call: (...a) => w.ev(`call(...${JSON.stringify(a)})`),
    go: async (v) => { await w.ev(`A.go('${v}')`); await sleep(60); },
    // Quit the way the user would; the debugger must let go first or node waits for it.
    quit: async (js) => { await m.ev(`void setTimeout(()=>{${js}},400)`); m.close(); w.close(); await until(() => p.exitCode !== null, 8000, 'exit'); },
    fetch: async (q, ms = 45000) => { await app.go('home'); await type('#q', q); await key('Enter', 'Enter', 13); await until(() => w.ev('!S.home.loading'), ms, 'probe'); },
    jobs: async () => (await app.call('state')).jobs,
    job: async (id) => (await app.jobs()).find((j) => j.id === id),
    enqueue: async (spec) => (await app.call('enqueue', [{ preset: '1080', opts: {}, ...spec }]))[0],
    settle: (id, ms = 45000) => until(async () => { const j = await app.job(id); return j && ['done', 'error'].includes(j.status) && j; }, ms, 'job ' + id),
    shot: async (f) => { const r = await w.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(f, Buffer.from(r.result.data, 'base64')); },
    files: () => fs.readdirSync(out, { recursive: true }).map(String).filter((f) => fs.statSync(path.join(out, f)).isFile()),
    store: () => JSON.parse(fs.readFileSync(path.join(profile, 'store.json'), 'utf8')),
    close: async () => { w.close(); m.close(); if (p.exitCode === null) try { execFileSync('taskkill', ['/pid', String(p.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {} await sleep(200); },
  };
  return app;
}
module.exports = { launch, until, sleep, cdp };
