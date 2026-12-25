const assert = require('assert'), fs = require('fs'), path = require('path');
const { launch, until, sleep } = require('./harness');
const ok = (c, m) => assert.ok(c, m), eq = (a, b, m) => assert.deepStrictEqual(a, b, m);
const lib = (out, n, x = {}) => { const f = path.join(out, `${n}.mp4`); fs.writeFileSync(f, 'x'.repeat(x.size || 1000)); return { id: `${n}:${f}`, vid: n, title: `Title ${n}`, filepath: f, ext: 'mp4', height: 720, duration: 65, url: `http://127.0.0.1:1/${n}`, thumb: '', uploader: `Chan ${n}`, size: x.size || 1000, added: 1e12, kind: 'video', ...x }; };
const G = {};
// yt-dlp processes working on one of this run's URLs (exact match on our own server's port)
const kids = (B, p) => +require('child_process').execFileSync('powershell', ['-NoProfile', '-Command', `@(Get-CimInstance Win32_Process -Filter "Name='yt-dlp.exe'" | ? CommandLine -match '${B.split(':').pop()}${p}').Count`], { encoding: 'utf8' });

G.home = async ({ t, B, tmp }) => {
  let a = await launch({ waitReady: false }); 
  try {
    await t('HOME-01', 'Text typed right after launch survives the component check', async () => { await a.type('#q', 'https://example.com/abc'); ok(!(await a.ev('!!S.tools')), 'precondition: tools still loading'); await until(() => a.ev('!!S.tools'), 30000); await sleep(200); eq(await a.ev('$("#q").value'), 'https://example.com/abc'); });
    await t('HOME-02', 'Fetch a video link shows title, qualities, chapters', async () => { await a.fetch(B + '/watch/v1'); const x = await a.text(); ok(/Video v1/.test(x) && /Up to 1080p/.test(x) && /2 chapters/.test(x), x); });
    await t('HOME-03', 'A new link typed over a result survives changing the quality', async () => { await a.type('#q', 'https://new.example/x'); await a.click('[data-act=preset][data-arg="720"]'); eq(await a.ev('$("#q").value'), 'https://new.example/x'); });
    await t('HOME-04', 'Quality and Save-also toggles reach the queued job', async () => { await a.click('[data-act=preset][data-arg="720"]'); await a.click('[data-act=opt][data-arg=meta]'); eq(await a.ev('[homeJob().preset, homeJob().opts.meta]'), ['720', true]); });
    await t('HOME-05', 'Change folder applies to this download only', async () => { const d = path.join(a.root, 'other'); await a.main(`__qa.next.path = ${JSON.stringify(d)}`); await a.click('[data-act=homeDir]'); await sleep(200); eq(await a.ev('homeJob().dir'), d); eq(await a.ev('S.settings.dir'), a.out); await a.ev('S.home.dir=null'); });
    await t('HOME-06', 'Custom formats: choose streams, use them', async () => { await a.click('[data-act=openFmt]'); ok(/Choose formats/.test(await a.text('#overlay'))); const v = await a.ev('fmtLists().V.at(-1).format_id'); await a.click(`[data-act=fmtV][data-arg="${v}"]`); await a.click('[data-act=fmtUse]'); ok((await a.ev('S.home.format')).startsWith(v)); });
    await t('HOME-07', 'Reopening Custom keeps the streams chosen before', async () => { const f = await a.ev('S.home.format'); await a.click('[data-act=openFmt]'); const g = await a.ev('[S.fmt.v,S.fmt.a].filter(Boolean).join("+")'); await a.key('Escape', 'Escape', 27); eq(await a.ev('S.fmt'), null); eq(g, f); });
    await t('HOME-08', 'Add to queue stays on Home with a note; Download now opens Queue', async () => { await a.ev('A.preset("1080")'); await a.click('[data-act=download][data-arg=queue]'); await sleep(200); ok(/Added “Video v1”/.test(await a.text())); await a.click('[data-act=download][data-arg=now]'); await sleep(200); eq(await a.ev('S.view'), 'queue'); eq((await a.jobs()).length, 2); });
    await t('HOME-09', 'A dead link shows an error, not a crash', async () => { await a.fetch(B + '/nope'); ok(/Couldn’t fetch that/.test(await a.text()) && /404/.test(await a.text()), await a.text()); });
    await t('HOME-10', 'Batch import queues every link in the file (BOM, blanks, junk lines)', async () => { const f = path.join(a.root, 'b.txt'); fs.writeFileSync(f, `\uFEFF${B}/watch/b1\r\n\r\nnot a link\r\n${B}/watch/b2\r\n`); await a.main(`__qa.next.path=${JSON.stringify(f)}`); const n = (await a.jobs()).length; await a.click('[data-act=batch]'); await sleep(300); eq((await a.jobs()).length, n + 2); ok(/Added 2 links/.test(await a.text())); });
    await t('HOME-11', 'Batch import with no links tells the user', async () => { const f = path.join(a.root, 'e.txt'); fs.writeFileSync(f, 'hello\n'); await a.main(`__qa.next.path=${JSON.stringify(f)}`); await a.ev('S.home.note="";S.home.error="";render()'); await a.click('[data-act=batch]'); await sleep(300); ok(await a.ev('!!(S.home.note||S.home.error)') || (await a.main('__qa.dialogs.length')), 'no message at all'); });
    await t('HOME-12', 'Page title markup is shown as text (no HTML injection)', async () => { await a.ev(`Object.assign(S.home,{info:{title:'<img src=x onerror=1>',webpage_url:'https://x.y/'},opts:defaultOpts(),error:''});render()`); eq(await a.ev(`$('#view h2').innerText`), '<img src=x onerror=1>'); });
    await t('HOME-13', 'Upload date is not shifted a day west of UTC', async () => { const b = await launch({ env: { TZ: 'America/New_York' }, waitReady: false }); try { await b.ev(`Object.assign(S.home,{info:{title:'x',upload_date:'20260615'},opts:defaultOpts()});render()`); const x = await b.text(); ok(/6\/15\/2026|15\/0?6\/2026/.test(x), x.match(/\d+\/\d+\/\d{4}/)?.[0]); } finally { await b.close(); } });
    await t('HOME-14', 'No uncaught renderer errors', async () => eq(a.w.errs, []));
  } finally { await a.close(); }
};

G.download = async ({ t, B }) => { // presets × kinds of site; run together, the app caps them
  const a = await launch({ store: { settings: { concurrent: 6 } } });
  const o = { thumb: true, chap: true, subs: true };
  try {
    const dl = async (id, name, spec, check) => t(id, name, async () => { const j = await a.settle(await a.enqueue({ opts: o, ...spec }), 60000); ok(j.status === 'done', j.error); ok(j.files.length, 'no file reported'); for (const f of j.files) ok(fs.existsSync(f.filepath), 'missing ' + f.filepath); if (check) check(j, j.files[0]); });
    const e = (x) => (j, f) => eq(f.ext, x);
    await Promise.all([
      dl('DL-01', 'HLS site: Best → MKV', { url: B + '/watch/d1', preset: 'best' }, e('mkv')),
      dl('DL-02', 'HLS site: 1080p → MP4 1080', { url: B + '/watch/d2' }, (j, f) => { eq(f.ext, 'mp4'); eq(f.height, 1080); }),
      dl('DL-03', 'HLS site: 720p', { url: B + '/watch/d3', preset: '720' }, (j, f) => eq(f.height, 720)),
      dl('DL-04', 'HLS site: Smallest', { url: B + '/watch/d4', preset: 'small' }, (j, f) => eq(f.height, 360)),
      dl('DL-05', 'HLS site: Audio only → M4A, kind audio', { url: B + '/watch/d5', preset: 'audio' }, (j, f) => { eq(f.ext, 'm4a'); eq(f.kind, 'audio'); }),
      dl('DL-06', 'HLS site: MP3 320k', { url: B + '/watch/d6', preset: 'mp3' }, (j, f) => { eq(f.ext, 'mp3'); eq(f.kind, 'audio'); }),
      dl('DL-07', 'HLS site: Archive MKV', { url: B + '/watch/d7', preset: 'archive' }, e('mkv')),
      dl('DL-08', 'Single-file site (no height known): default 1080p', { url: B + '/media/s1.mp4' }),
      dl('DL-09', 'Single-file site: 720p', { url: B + '/media/s2.mp4', preset: '720' }),
      dl('DL-10', 'Single-file site: Smallest', { url: B + '/media/s3.mp4', preset: 'small' }),
      dl('DL-11', 'Single-file site: Audio only', { url: B + '/media/s4.mp4', preset: 'audio' }, (j, f) => { eq(f.ext, 'm4a'); eq(f.kind, 'audio'); }),
      dl('DL-12', 'Single-file site: MP3', { url: B + '/media/s5.mp4', preset: 'mp3' }, (j, f) => { eq(f.ext, 'mp3'); eq(f.kind, 'audio'); }),
      dl('DL-13', 'Single-file site: Best', { url: B + '/media/s6.mp4', preset: 'best' }),
      dl('DL-14', 'WebM source with cover art on: Best', { url: B + '/webm/w1', preset: 'best' }),
      dl('DL-15', 'Info file option writes .info.json', { url: B + '/watch/d8', opts: { ...o, meta: true } }, (j, f) => ok(fs.existsSync(f.filepath.replace(/\.mp4$/, '.info.json')))),
    ]);
  } finally { await a.close(); }
};

G.download2 = async ({ t, B }) => {
  const a = await launch({ store: { settings: { concurrent: 6 } } });
  const o = { thumb: true, chap: true, subs: true }, e = (x) => (j, f) => eq(f.ext, x);
  try {
    const dl = async (id, name, spec, check) => t(id, name, async () => { const j = await a.settle(await a.enqueue({ opts: o, ...spec }), 60000); ok(j.status === 'done', j.error); ok(j.files.length, 'no file reported'); for (const f of j.files) ok(fs.existsSync(f.filepath), 'missing ' + f.filepath); if (check) check(j, j.files[0]); });
    await a.settle(await a.enqueue({ url: B + '/watch/d2' }), 60000);
    const fid = async () => { const i = await a.call('probe', B + '/watch/c1'); const v = i.formats.find((f) => f.height === 360), x = i.formats.find((f) => f.vcodec === 'none'); return `${v.format_id}+${x.format_id}`; };
    const f = await fid();
    await Promise.all([
      dl('DL-16', 'Custom format merged as MKV', { url: B + '/watch/c1', format: f, merge: 'MKV' }, (j, x) => { eq(x.ext, 'mkv'); eq(x.height, 360); }),
      dl('DL-17', 'Custom format merged as MOV', { url: B + '/watch/c2', format: f, merge: 'MOV' }, e('mov')),
      dl('DL-18', 'Re-download in another quality really gives the other quality', { url: B + '/watch/d2', preset: '720' }, (j, x) => { const p = JSON.parse(require('child_process').execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=height', '-of', 'json', x.filepath], { encoding: 'utf8' })); eq(p.streams[0].height, 720, `file is ${p.streams[0].height}p, library says ${x.height}p`); }),
      dl('DL-19', 'Cut into chapters keeps the full file and writes chapter files', { url: B + '/watch/d9', preset: 'best', opts: {}, extraArgs: ['--split-chapters', '-o', 'chapter:%(title)s/%(section_number)02d %(section_title)s.%(ext)s'] }, () => ok(a.files().filter((x) => /0[12] /.test(x)).length === 2, a.files().join())),
    ]);
    await t('DL-20', 'Finished notification shown', async () => ok((await a.main('__qa.notes.length')) > 0));
  } finally { await a.close(); }
};

G.queue = async ({ t, B }) => {
  const a = await launch({ store: { settings: { concurrent: 2 } } });
  const run = (id) => until(async () => { const j = await a.job(id); return j?.status === 'running' && j.pct > 3 && j; }, 30000, 'running');
  try {
    let ids;
    await t('Q-01', 'Only "At once" jobs run; the rest wait', async () => { ids = []; for (const n of ['a', 'b', 'c', 'd']) ids.push(await a.enqueue({ url: `${B}/slow/${n}`, title: 'slow ' + n, preset: 'best' })); await Promise.all(ids.slice(0, 2).map(run)); eq((await a.jobs()).map((j) => j.status), ['running', 'running', 'waiting', 'waiting']); });
    await a.go('queue');
    await t('Q-02', 'Progress, speed and ETA are shown', async () => { const x = await a.text('#qlist'); ok(/[KM]B of 43/.test(x) && /\/s/.test(x) && /left/.test(x), x); });
    await t('Q-03', 'Pause button works on the first click while downloading (12 tries)', async () => { let hit = 0; const N = 12; for (let i = 0; i < N; i++) { await a.ev('window.__c=0; A.job0??=A.job; A.job=()=>{window.__c++}'); await a.click('#qlist [data-arg=pause]', { hold: 110 }); hit += await a.ev('window.__c'); await sleep(35 * (i % 4)); } await a.ev('A.job=A.job0'); eq(hit, N, `${hit} of ${N} clicks registered`); });
    await t('Q-14', 'Sidebar buttons work on the first click while downloading (12 tries)', async () => { let hit = 0; const N = 12; for (let i = 0; i < N; i++) { await a.ev('S.view="queue";render()'); await a.click('#nav [data-arg=library]', { hold: 110 }); hit += (await a.ev('S.view')) === 'library'; await sleep(35 * (i % 4)); } await a.ev('A.go("queue")'); eq(hit, N, `${hit} of ${N} clicks registered`); });
    await t('Q-04', 'Move up reorders waiting jobs', async () => { await a.call('job', ids[3], 'up'); eq((await a.jobs()).slice(2).map((j) => j.id), [ids[3], ids[2]]); });
    await t('Q-05', 'Pause then immediately resume keeps downloading', async () => { await a.call('job', ids[0], 'pause'); await a.call('job', ids[0], 'resume'); await sleep(3500); const j = await a.job(ids[0]); const n = kids(B, '/slow/a'); ok(['running', 'waiting'].includes(j.status), `job shows ${j.status} (${j.error}) while ${n} yt-dlp process(es) for it keep running`); });
    await t('Q-06', 'Pause stops the process, Resume continues from the same point', async () => { const id = ids[1]; let j = await a.job(id); if (j.status !== 'running') { await a.call('job', id, 'start'); } j = await run(id); await a.call('job', id, 'pause'); await sleep(1200); const p1 = (await a.job(id)).done; await sleep(700); eq((await a.job(id)).done, p1); await a.call('job', id, 'resume'); await a.call('job', id, 'start'); await sleep(300); j = await run(id); ok(j.done >= p1 * 0.8, `restarted at ${j.done} after ${p1}`); });
    await t('Q-07', 'Pause all / Resume all', async () => { await a.call('jobs:all', 'pause'); await sleep(1500); ok((await a.jobs()).every((j) => ['paused', 'error'].includes(j.status)), JSON.stringify((await a.jobs()).map((j) => j.status))); await a.call('jobs:all', 'resume'); await sleep(300); eq((await a.jobs()).filter((j) => j.status === 'running').length, 2); });
    await t('Q-08', 'Cancel removes the job and frees its slot', async () => { await sleep(1000); const r = (await a.jobs()).find((j) => j.status === 'running'); await a.call('job', r.id, 'cancel'); await until(async () => !(await a.job(r.id)), 8000); });
  } finally { await a.close(); }
};

G.queue2 = async ({ t, B }) => {
  const a = await launch({ store: { settings: { concurrent: 2 } } });
  const run = (id) => until(async () => { const j = await a.job(id); return j?.status === 'running' && j.pct > 3 && j; }, 30000, 'running');
  try {
    await a.go('queue');
    await t('Q-09', 'A dead link (HTTP 404) is reported as failed, not "Sign-in needed"', async () => { const id = await a.enqueue({ url: B + '/dead', title: 'dead' }); const j = await a.settle(id); eq(j.status, 'error'); await sleep(300); const x = await a.text('#qlist'); ok(/Download failed/.test(x) && !/Sign-in/.test(x), x); });
    await t('Q-10', 'Details shows the log; Retry runs again; Remove deletes', async () => { await a.click('[data-act=details]'); ok(await a.ev('!!$("pre.log")')); const [j] = await a.jobs(); await a.call('job', j.id, 'retry'); ok((await a.job(j.id)).status !== 'error'); await a.settle(j.id); await a.call('job', j.id, 'remove'); eq(await a.jobs(), []); });
    await t('Q-11', 'Same link in two formats downloads one after the other', async () => { const x = await a.enqueue({ url: B + '/watch/s', preset: '1080' }), y = await a.enqueue({ url: B + '/watch/s', preset: 'mp3' }); eq((await a.job(y)).status, 'waiting'); const [p, q] = [await a.settle(x), await a.settle(y)]; eq([p.status, q.status], ['done', 'done']); });
    await t('Q-12', 'Tabs count and filter; Clear finished', async () => { await sleep(300); ok(/Finished \(2\)/.test(await a.text('#qtabs'))); await a.click('[data-act=qtab][data-arg=wait]'); ok(/Nothing here/.test(await a.text('#qlist'))); await a.click('[data-act=qtab][data-arg=all]'); await a.click('[data-act=all][data-arg=clear]'); await sleep(400); eq(await a.jobs(), []); });
    await t('Q-13', 'Quitting mid-download leaves no yt-dlp running', async () => { const id = await a.enqueue({ url: B + '/slow/z', preset: 'best' }); await run(id); ok(kids(B, '/slow/z') > 0, 'precondition'); await a.quit('__qa.electron.app.quit()'); await sleep(1500); eq(kids(B, '/slow/z'), 0); });
  } finally { await a.close(); }
};

G.playlist = async ({ t, B }) => {
  const a = await launch();
  const names = () => a.ev('plSelected().map(r=>r.n)');
  const set = (k, v) => a.ev(`C.plR(${JSON.stringify(v)},${JSON.stringify(k)})`);
  try {
    await t('PL-01', 'A feed/playlist opens the picker with everything selected', async () => { await a.fetch(B + '/feed.xml?n=6'); eq(await a.ev('S.view'), 'playlist'); ok(/6 of 6 selected/.test(await a.text())); });
    await t('PL-02', 'Untick one, then select all / none', async () => { await a.click('.prow:nth-of-type(1) .ck'); await sleep(50); eq((await names()).length, 5); await a.click('[data-act=plAll]'); eq((await names()).length, 6); await a.click('[data-act=plAll]'); eq((await names()).length, 0); await a.click('[data-act=plAll]'); });
    await t('PL-03', 'Items ranges "1-2,5"', async () => { await a.ev('C.plItems("1-2,5")'); eq(await names(), [1, 2, 5]); });
    await t('PL-04', 'Open range "4-" picks 4 to the end', async () => { await a.ev('C.plItems("4-")'); eq(await names(), [4, 5, 6]); });
    await t('PL-05', 'Huge range does not freeze or crash', async () => { const s = Date.now(); await a.ev('C.plItems("1-99999999")'); ok(Date.now() - s < 1500, `${Date.now() - s} ms`); eq((await names()).length, 6); });
    await a.click('[data-act=plReset]');
    await t('PL-06', 'Title rule includes and excludes words', async () => { await set('title', 'tutorial'); eq(await names(), [2, 4, 6]); await set('title', '-tutorial'); eq(await names(), [1, 3, 5]); await set('title', ''); });
    await t('PL-07', 'Order reverse, Stop after', async () => { await a.ev('A.plOrder("rev")'); await set('stop', '2'); eq(await names(), [6, 5]); await a.ev('A.plOrder("in")'); await set('stop', ''); });
    await t('PL-08', 'Length and skip-downloaded and skip-live rules', async () => { await a.ev('S.pl.info.entries.forEach((e,i)=>{e.duration=i*60;e.id="e"+i});S.pl.info.entries[5].live_status="is_live";S.library=[{vid:"e1"}];render()'); await set('min', '1'); await set('max', '3'); eq(await names(), [3, 4]); ok(/Downloaded/.test(await a.text()) && /Live/.test(await a.text())); await a.click('[data-act=plReset]'); eq(await names(), [1, 3, 4, 5]); await a.ev('S.library=[];delete S.pl.info.entries[5].live_status;render()'); });
    await t('PL-09', 'Click "Add to queue" straight after typing a title rule: first click counts', async () => { await a.type('[data-change=plR][data-arg=title]', 'tutorial'); await a.click('[data-act=plAdd]', { hold: 100 }); await sleep(300); eq(await a.ev('S.view'), 'queue'); eq((await a.jobs()).length, 3); });
    await t('PL-10', 'Dates: job outside the date rule is skipped, inside is downloaded', async () => { const m = await a.enqueue({ url: B + '/watch/x1', dateafter: '20260701' }), n = await a.enqueue({ url: B + '/watch/x2', dateafter: '20260601', datebefore: '20260630' }); const [x, y] = [await a.settle(m, 60000), await a.settle(n, 60000)]; eq([x.status, x.files.length, y.status, y.files.length], ['done', 0, 'done', 1]); });
    await t('PL-11', 'No uncaught renderer errors', async () => eq(a.w.errs, []));
  } finally { await a.close(); }
};

G.library = async ({ t, B }) => {
  const a = await launch();
  try {
    const items = [lib(a.out, 'aa', { size: 3000, added: 1 }), lib(a.out, 'bb', { size: 1000, added: 3, kind: 'audio', ext: 'm4a' }), lib(a.out, 'cc', { size: 2000, added: 2 })];
    const dir = a.root; const s = a.store(); await a.close(); s.library = items; fs.writeFileSync(path.join(dir, 'profile', 'store.json'), JSON.stringify(s));
    const b = await launch({ dir }); const titles = () => b.ev('[...document.querySelectorAll(".gi .ell")].map(e=>e.innerText)');
    try {
      await b.go('library'); await sleep(200);
      await t('LIB-01', 'Items listed newest first with total size', async () => { eq(await titles(), ['Title bb', 'Title cc', 'Title aa']); ok(/3 items/.test(await b.text())); });
      await t('LIB-02', 'Header spacing "3 items · 6 KB"', async () => ok(/3 items · 6 KB/.test(await b.text()), (await b.text()).match(/3 items.*/)[0]));
      await t('LIB-03', 'Filters and sorts', async () => { await b.click('[data-act=libF][data-arg=audio]'); eq(await titles(), ['Title bb']); await b.click('[data-act=libF][data-arg=all]'); await b.ev('C.libSort("size")'); eq((await titles())[0], 'Title aa'); await b.ev('C.libSort("title")'); eq((await titles())[0], 'Title aa'); await b.ev('C.libSort("added")'); });
      await t('LIB-04', 'Search box filters from any view', async () => { await b.go('home'); await b.type('#search', 'cc'); await sleep(100); eq(await b.ev('S.view'), 'library'); eq(await titles(), ['Title cc']); await b.ev('$("#search").value="";S.search="";render()'); });
      await t('LIB-05', 'Double-click plays the file', async () => { await b.click('.gi', { count: 2, hold: 50 }); await sleep(200); eq((await b.main('__qa.opened')).filter((x) => x[0] === 'open').length, 1); });
      await t('LIB-06', 'Right-click menu: show in folder, copy link', async () => { await b.click('.gi', { button: 'right' }); ok(/Show in folder/.test(await b.text('.menu'))); await b.click('[data-act=libReveal]'); await b.click('.gi', { button: 'right' }); await b.click('[data-act=libCopy]'); await sleep(100); eq(await b.main('__qa.opened.at(-1)[0]'), 'reveal'); eq(await b.main('__qa.clip'), 'http://127.0.0.1:1/bb'); });
      await t('LIB-07', 'Enter plays the selected item once', async () => { await b.click('.gi'); const n = await b.main('__qa.opened.length'); await b.key('Enter', 'Enter', 13); await sleep(150); eq(await b.main('__qa.opened.length'), n + 1); });
      await t('LIB-08', 'Delete asks first; Cancel keeps the file', async () => { await b.click('.gi'); await b.main('__qa.next.response=1'); await b.key('Delete', 'Delete', 46); await sleep(200); ok((await b.main('__qa.dialogs.length')) === 1); eq((await titles()).length, 3); });
      await t('LIB-09', 'If moving to the Recycle Bin fails, the item stays in the library', async () => { await b.main('__qa.next.response=0;__qa.next.trashFails=true'); await b.key('Delete', 'Delete', 46); await sleep(300); await b.main('__qa.next.trashFails=false'); eq((await titles()).length, 3, 'entry removed although its file is still on disk'); });
      await t('LIB-10', 'Delete moves the file and removes the entry', async () => { const n = (await titles()).length; await b.click('.gi'); const f = await b.ev('libCur().filepath'); await b.key('Delete', 'Delete', 46); await sleep(300); ok(!fs.existsSync(f)); eq((await titles()).length, n - 1); });
      await t('LIB-11', 'Files removed outside the app disappear, and return if the file does', async () => { const f = items[0].filepath; fs.renameSync(f, f + '.x'); await b.go('home'); await b.go('library'); await sleep(300); ok(!(await titles()).includes('Title aa')); fs.renameSync(f + '.x', f); await b.go('home'); await b.go('library'); await sleep(300); ok((await titles()).includes('Title aa')); });
      await t('LIB-12', 'Grid/list switch and Open folder', async () => { await b.click('[aria-label="List view"]'); ok(await b.ev('!!$(".grid.list")')); await b.click('[data-act=openDir]'); await sleep(150); eq(await b.main('__qa.opened.at(-1)'), ['open', a.out]); });
      await t('LIB-13', 'No uncaught renderer errors', async () => eq(b.w.errs, []));
    } finally { await b.close(); }
  } finally { await a.close(); }
};

G.subs = async ({ t, B }) => {
  const a = await launch();
  try {
    await a.go('subs');
    const add = async (u) => { await a.click('[data-act=subAdding]'); await a.type('#subUrl', u); await a.key('Enter', 'Enter', 13); await until(() => a.ev('!S.sub.busy'), 45000); await sleep(100); };
    await t('SUB-01', 'Subscribe to a playlist link', async () => { await add(B + '/feed.xml?n=3'); eq(await a.ev('S.subs.length'), 1); ok(/QA Feed/.test(await a.text())); eq(a.store().subs.length, 1); });
    await t('SUB-02', 'A dead link shows an error and adds nothing', async () => { await add(B + '/nope'); eq(await a.ev('S.subs.length'), 1); ok(/404/.test(await a.text())); await a.ev('S.sub.adding=false;S.sub.error="";render()'); });
    await t('SUB-03', 'Plain words (not a link) are refused', async () => { await add('zzqa words'); const n = await a.ev('S.subs.length'); if (n > 1) { await a.ev(`call("subs:remove",S.subs[1].id).then(s=>{S.subs=s;S.sub.sel=0;render()})`); } await a.ev('S.sub.adding=false;S.sub.error="";render()'); eq(n, 1, 'saved a subscription whose URL is "zzqa words"'); });
    await t('SUB-04', 'Change interval, quality, toggles; persisted', async () => { await a.ev('C.subField("24","every")'); await a.ev('C.subField("audio","preset")'); await a.ev('C.subField("","after")'); await a.click('[data-act=subTg][data-arg=skipShorts]'); await a.click('[data-act=subTg][data-arg=notify]'); await sleep(200); const s = a.store().subs[0]; eq([s.every, s.preset, s.after, s.skipShorts, s.notify], [24, 'audio', '', false, true]); });
    await t('SUB-05', 'Check now downloads new uploads into the channel folder and counts them', async () => { await a.click('[data-act=subCheck]'); const j = await a.settle((await until(async () => (await a.jobs()).at(-1), 5000)).id, 60000); eq(j.status, 'done', j.error); eq(j.files.length, 3); ok(j.files[0].filepath.includes('QA Feed')); eq(a.store().subs[0].newCount, 3); });
    await t('SUB-06', 'Checking again downloads nothing twice', async () => { await a.click('[data-act=subCheck]'); const j = await a.settle((await a.jobs()).at(-1).id, 60000); eq([j.status, j.files.length], ['done', 0]); });
    await t('SUB-08', 'Pausing a subscription; Unsubscribe removes it', async () => { await a.click('[data-act=subTg][data-arg=on]'); await sleep(100); ok(/paused/.test(await a.text())); await a.click('[data-act=subRemove]'); await sleep(150); eq(a.store().subs, []); });
    await t('SUB-09', 'Next-check text and background toggle', async () => { await a.click('[data-act=tgSet][data-arg=bg]'); await sleep(150); eq(a.store().settings.bg, true); await a.click('[data-act=tgSet][data-arg=bg]'); });
  } finally { await a.close(); }
};

G.settings = async ({ t, B }) => {
  const a = await launch();
  try {
    await a.go('settings'); await sleep(200);
    await t('SET-01', 'Theme and transparency apply and persist', async () => { await a.click('[data-act=theme][data-arg=dark]'); await sleep(100); eq(await a.main('__qa.electron.nativeTheme.themeSource'), 'dark'); eq(a.store().settings.theme, 'dark'); await a.click('[data-act=tgSet][data-arg=mica]'); await sleep(100); eq(await a.ev('document.body.classList.contains("mica")'), false); });
    await t('SET-02', 'Components: versions/found/not found', async () => { const x = await a.text(); ok(/Version 20\d\d/.test(x) && /Not found/.test(x) && /winget install/.test(x)); });
    await t('SET-03', 'Every select persists', async () => { for (const [k, v] of [['concurrent', 4], ['limit', '5M'], ['exists', 'replace'], ['channel', 'nightly'], ['subLangs', 'all'], ['cookies', 'firefox']]) { await a.ev(`(()=>{const e=$('#view select[data-set=${k}]');e.value='${v}';e.dispatchEvent(new Event('change',{bubbles:true}))})()`); await sleep(80); eq(a.store().settings[k], v); } await a.call('settings:set', { cookies: '', channel: 'stable', exists: 'skip', limit: '' }); });
    await t('SET-04', 'Clicking a button right after typing in a field: first click counts', async () => { await a.type('[data-set=proxy]', 'socks5://127.0.0.1:1'); await a.click('[data-act=theme][data-arg=light]', { hold: 100 }); await sleep(200); const s = a.store().settings; eq([s.proxy, s.theme], ['socks5://127.0.0.1:1', 'light']); });
    await a.call('settings:set', { proxy: '' });
    await t('SET-05', 'Keyboard focus stays on a toggle after pressing it', async () => { await a.ev('$("[data-act=tgSet][data-arg=geo]").focus()'); await a.key(' ', 'Space', 32); await sleep(150); eq(a.store().settings.geo, true); eq(await a.ev('document.activeElement.dataset.arg||document.activeElement.tagName'), 'geo'); });
    await t('SET-06', 'Name template: insert field, preview, reset', async () => { await a.click('[data-act=tplAdd][data-arg=height]'); await sleep(100); ok(a.store().settings.tpl.endsWith(' - %(height)s.%(ext)s')); ok(/2160\.mkv/.test(await a.text())); await a.click('[data-act=tplReset]'); await sleep(100); ok(a.store().settings.tpl.startsWith('%(uploader)s/')); });
    await t('SET-07', 'An empty name template does not break downloads', async () => { await a.call('settings:set', { tpl: '' }); const j = await a.settle(await a.enqueue({ url: B + '/watch/t1' }), 60000); await a.call('settings:set', { tpl: '%(uploader)s/%(title)s [%(id)s].%(ext)s' }); eq(j.status, 'done', j.error); ok(/Video t1/.test(j.files[0].filepath), j.files[0].filepath); });
    await t('SET-08', 'SponsorBlock mode and categories', async () => { await a.click('[data-act=sbMode][data-arg=mark]'); await a.click('[data-act=sbCat][data-arg=intro]'); await sleep(120); const s = a.store().settings; eq(s.sbMode, 'mark'); ok(s.sbCats.includes('intro')); });
    await t('SET-09', 'Skip sponsors on Home still works when Settings is Off', async () => { const y = require(path.join(process.env.QA_APP, 'ytdlp.js')); ok(y.downloadArgs({ url: 'u', opts: { sb: true } }, { dir: 'd', tpl: 't', sbMode: 'off', sbCats: ['sponsor'] }).some((x) => x.startsWith('--sponsorblock')), 'toggle shows On but nothing is removed'); });
    await t('SET-10', 'Clear cache reports a result', async () => { await a.click('[data-act=clearCache]'); await until(async () => /cache/i.test(await a.ev('S.set.msg.cache||""')), 45000); });
    await t('SET-11', 'Tray change to clipboard watching shows in open Settings', async () => { const b = await a.ev('!!$("[data-arg=watchClip].on")'); await a.main('process.mainModule').catch(() => {}); await a.main(`(()=>{const {ipcMain}=__qa.electron;return ipcMain._invokeHandlers.get('settings:set')({}, {watchClip:${!b}})})()`); await sleep(200); eq(await a.ev('!!$("[data-arg=watchClip].on")'), !b); });
    await t('SET-12', 'Clipboard watcher offers a copied link; clicking queues it with the user\'s after-download options', async () => { await a.call('settings:set', { watchClip: true, sbMode: 'remove' }); await sleep(1700); const n = await a.main('__qa.notes.length'); await a.main(`__qa.clip='${B}/watch/clip'`); await until(async () => (await a.main('__qa.notes.length')) > n, 5000, 'notification'); await a.main('__qa.notes.at(-1).emit("click")'); await sleep(200); const j = (await a.jobs()).at(-1); eq(j.url, B + '/watch/clip'); eq(j.opts.sb, true, 'sponsor removal is on in Settings but missing from the job'); });
    await t('SET-13', 'Browse changes the folder', async () => { const d = path.join(a.root, 'n'); await a.main(`__qa.next.path=${JSON.stringify(d)}`); await a.click('[data-act=pickDir]'); await sleep(200); eq(a.store().settings.dir, d); });
    await t('SET-14', 'Links open externally over https only', async () => { await a.call('external', 'file:///c:/x'); await a.call('external', 'https://deno.com'); eq((await a.main('__qa.opened')).filter((x) => x[0] === 'external'), [['external', 'https://deno.com']]); });
    await t('SET-15', 'No uncaught renderer errors', async () => eq(a.w.errs, []));
  } finally { await a.close(); }
};

G.shell = async ({ t, B }) => {
  const a = await launch({ store: { settings: { bg: true } } });
  try {
    await t('APP-01', 'Close hides to tray when "Run in background" is on, quits when off', async () => { await a.main('__qa.win.close()'); await sleep(200); eq(await a.main('[__qa.win.isDestroyed(),__qa.win.isVisible()]'), [false, false]); await a.main('__qa.win.showInactive()'); await a.call('settings:set', { bg: false }); await a.quit('__qa.win.close()'); });
    await t('APP-02', 'Library, subscriptions and settings survive a restart', async () => { const s = a.store(); s.settings.limit = '1M'; s.library = [lib(a.out, 'keep')]; fs.writeFileSync(path.join(a.profile, 'store.json'), JSON.stringify(s)); const b = await launch({ dir: a.root }); try { eq(await b.ev('[S.settings.limit,S.library.length]'), ['1M', 1]); } finally { await b.close(); } });
    await t('APP-03', 'A damaged store.json is kept as a backup, not overwritten', async () => { const raw = '{"library":[{"id":"precious"'; const b = await launch({ rawStore: raw, waitReady: false }); try { await b.call('settings:set', { limit: '1M' }); ok(fs.readdirSync(b.profile).some((f) => /^store/.test(f) && fs.readFileSync(path.join(b.profile, f), 'utf8').includes('precious')), 'library and subscriptions data wiped by the first save'); } finally { await b.close(); } });
    await t('APP-04', 'Missing yt-dlp gives a clear message on Home and in the queue', async () => { const b = await launch({ env: { YTDLP_PATH: 'C:/nope/yt-dlp.exe' } }); try { await b.go('settings'); await sleep(100); ok(/install yt-dlp/.test(await b.text())); const j = await b.settle(await b.enqueue({ url: B + '/watch/q' })); ok(/ENOENT|not found/i.test(j.error), 'queue shows: ' + j.error); } finally { await b.close(); } });
    await t('APP-05', 'Non-ASCII titles and file names are kept', async () => { const b = await launch(); try { await b.call('settings:set', { extra: '--replace-in-metadata title .+ فيديو日本é' }); const j = await b.settle(await b.enqueue({ url: B + '/watch/u' })); eq(j.status, 'done', j.error); eq(j.files[0].title, 'فيديو日本é'); ok(fs.existsSync(j.files[0].filepath)); } finally { await b.close(); } });
    await t('APP-06', 'Narrow window (720 px) has no sideways overflow in any view', async () => { const b = await launch(); try { await b.w.send('Emulation.setDeviceMetricsOverride', { width: 720, height: 560, deviceScaleFactor: 1, mobile: false }); const bad = []; for (const v of ['home', 'queue', 'library', 'subs', 'settings']) { await b.ev(`A.go('${v}')`); await sleep(120); if (await b.ev('$("#view").scrollWidth>$("#view").clientWidth+1')) bad.push(v); } eq(bad, []); } finally { await b.close(); } });
  } finally { await a.close(); }
};

G.youtube = async ({ t }) => { // needs internet; metadata only, nothing is downloaded
  const a = await launch();
  try {
    await t('YT-01', 'Typing words searches YouTube', async () => { await a.fetch('big buck bunny'); eq(await a.ev('S.view'), 'playlist'); ok(await a.ev('S.pl.info.entries.length') >= 10); });
    await t('YT-02', 'A channel link lists its videos, not its tabs', async () => { await a.fetch('https://www.youtube.com/@BlenderOfficial', 90000); const e = await a.ev('S.pl.info.entries.slice(0,4).map(x=>[x._type,x.title,x.url])'); ok(e.every((x) => /watch|shorts\//.test(x[2] || '')), 'entries: ' + JSON.stringify(e)); });
    await t('YT-03', 'A link pasted without https:// is treated as a link', async () => { await a.fetch('www.youtube.com/watch?v=aqz-KE-bpKQ'); eq(await a.ev('S.view'), 'home', 'ran a YouTube text search instead'); });
    await t('YT-04', 'YouTube link without Deno shows the banner', async () => { await a.ev('S.home.loading=false;S.home.query="https://youtu.be/aqz-KE-bpKQ";S.view="home";render()'); ok(/YouTube needs Deno/.test(await a.text())); });
  } finally { await a.close(); }
};
G.timer = async ({ t, B }) => { // waits for the app's real one-minute scheduler
  const sub = { id: '1', url: B + '/dead', name: 'Dead feed', kind: 'Playlist', thumb: '', on: true, every: 6, preset: '1080', after: '', skipShorts: false, sb: false, notify: false, lastCheck: 0, newCount: 0 };
  const a = await launch({ store: { subs: [sub] } });
  try {
    await a.go('subs');
    await t('SUB-10', 'The scheduler checks a due subscription by itself', async () => { await until(async () => (await a.jobs()).length === 1, 70000, 'scheduled check'); await a.settle((await a.jobs())[0].id); ok(a.store().subs[0].lastCheck > 0); });
    await t('SUB-07', 'Editing a subscription after a scheduled check keeps its last-checked time', async () => { const real = a.store().subs[0].lastCheck; await a.click('[data-act=subTg][data-arg=notify]'); await sleep(150); eq(a.store().subs[0].lastCheck, real, 'rolled back to 0, so it is checked again within a minute'); });
  } finally { await a.close(); }
};
module.exports = G;
