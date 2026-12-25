// Pure yt-dlp helpers: argument building and output parsing. No Electron here so it can be tested with plain node.
const BIN = process.env.YTDLP_PATH || 'yt-dlp';

// 1080/720: after the preferred formats, take ones with no stated height, then the smallest there is above the limit.
const capped = (h) => `bv*[height<=${h}][vcodec^=avc]+ba[ext=m4a]/bv*[height<=${h}]+ba/b[height<=${h}]/bv*[height<=?${h}]+ba/b[height<=?${h}]/wv*+ba/w`;
const PRESETS = {
  best: { label: 'Best', args: ['-f', 'bv*+ba/b', '--merge-output-format', 'mkv'] },
  '1080': { label: '1080p', args: ['-f', capped(1080), '--merge-output-format', 'mp4'] },
  '720': { label: '720p', args: ['-f', capped(720), '--merge-output-format', 'mp4'] },
  small: { label: 'Smallest', args: ['-f', 'b[height<=360]/wv*+wa/w', '--merge-output-format', 'mp4'] },
  audio: { label: 'Audio only', args: ['-f', 'ba[ext=m4a]/ba/b', '-x', '--audio-format', 'm4a'] },
  mp3: { label: 'Audio · MP3 320k', args: ['-f', 'ba/b', '-x', '--audio-format', 'mp3', '--audio-quality', '320K'] },
  archive: { label: 'Archive · MKV best + subs', args: ['-f', 'bv*+ba/b', '--merge-output-format', 'mkv', '--sub-langs', 'all'] },
};

const SEP = '␟'; // unit-separator glyph: never appears in titles/paths, unlike "|"
const PROG = ['status', 'downloaded_bytes', 'total_bytes', 'total_bytes_estimate', 'speed', 'eta', 'fragment_index', 'fragment_count']
  .map((k) => `%(progress.${k})s`).join(SEP);
const INFO_FIELDS = 'id,title,thumbnail,duration,is_live,webpage_url,uploader,height,ext,vcodec,acodec,section_start';

const hasScheme = (s) => /^[a-z][a-z0-9+.-]*:\/\//i.test(s.trim());
// "www.site.com/page" counts as a link; "node.js" or "lofi beats" does not (no slash after the domain, or spaces).
function isUrl(s) { return hasScheme(s) || /^[^\s/:@]+\.[a-z]{2,}(:\d+)?\/\S*$/i.test(s.trim()); }
// What yt-dlp gets: links without a scheme become https, anything else is left alone.
function toUrl(s) { s = s.trim(); return isUrl(s) && !hasScheme(s) ? `https://${s}` : s; }

function splitArgs(s) {
  // shortcut: whitespace split, no quoting support; upgrade if users need quoted extra options
  return (s || '').trim().split(/\s+/).filter(Boolean);
}

// Options shared by probing and downloading (network / auth).
function commonArgs(st) {
  const a = [];
  if (st.proxy) a.push('--proxy', st.proxy);
  if (st.impersonate) a.push('--impersonate', 'chrome');
  if (st.geo) a.push('--xff', 'default');
  if (st.cookies) a.push('--cookies-from-browser', st.cookies);
  return a;
}

function probeArgs(query, st) {
  const target = isUrl(query) ? toUrl(query) : `ytsearch20:${query.trim()}`;
  return ['--ignore-config', '-J', '--flat-playlist', '--no-warnings', ...commonArgs(st), target];
}

const quality = (job) => (job.format ? `${job.format} ${job.merge || ''}` : job.preset || 'best');
// have: library items from the same link that are still on disk. Another quality of one of them needs its own name:
// with the same name yt-dlp keeps the old file and skips the download. First downloads keep the plain name.
function altName(job, have) {
  const p = (PRESETS[job.preset] || PRESETS.best).args;
  const ext = job.format ? null : p[p.findIndex((x) => /^--(audio|merge-output)-format$/.test(x)) + 1];
  const clash = have.filter((x) => !ext || x.ext === ext);
  // Entries from older versions have no quality: go by the file itself.
  const was = (x) => x.quality || (x.kind === 'audio' ? job.preset : x.ext === 'mkv' ? 'best' : String(x.height));
  if (!clash.length || clash.some((x) => was(x) === quality(job) && !x.alt)) return '';
  return job.format ? ' (%(format_id)s)' : ` (${{ 1080: '1080p', 720: '720p' }[job.preset] || job.preset || 'best'})`;
}

// job: {url, preset, format, merge, opts:{subs,thumb,chap,meta,sb}, dir, live, matchFilter, dateafter, datebefore, archive, breakFilter, extraArgs}
function downloadArgs(job, st) {
  // The user's own yt-dlp config (%APPDATA%\yt-dlp\config.txt) would silently change paths and formats;
  // Settings > Extra yt-dlp options is where app-wide extras belong.
  const a = ['--ignore-config'];
  if (job.format) {
    a.push('-f', job.format);
    if (job.merge) a.push('--merge-output-format', job.merge.toLowerCase());
  } else {
    a.push(...(PRESETS[job.preset] || PRESETS.best).args);
  }
  const o = job.opts || {};
  if (o.subs && !a.includes('--sub-langs')) a.push('--sub-langs', st.subLangs || 'en.*');
  if (o.subs) a.push('--write-subs', '--embed-subs');
  // WebM can't hold cover art and yt-dlp fails the whole job over it: repack to MKV, or leave the art out if WebM was asked for.
  if (o.thumb && !/^webm$/i.test(job.merge)) a.push('--embed-thumbnail', '--remux-video', 'webm>mkv');
  if (o.chap) a.push('--embed-metadata', '--embed-chapters');
  if (o.meta) a.push('--write-info-json');
  // Off in Settings only sets the default; a job with the toggle on still gets its sponsors removed.
  if (o.sb && st.sbCats && st.sbCats.length) {
    a.push(st.sbMode === 'mark' ? '--sponsorblock-mark' : '--sponsorblock-remove', st.sbCats.join(','));
  }
  a.push('-P', job.dir || st.dir, '-o', job.alt ? (st.tpl || '%(title)s [%(id)s].%(ext)s').replace(/(\.%\(ext\)s)?$/, (ext) => job.alt + ext) : st.tpl);
  if (st.winSafe) a.push('--windows-filenames');
  if (st.limit) a.push('-r', st.limit);
  if (st.exists === 'replace') a.push('--force-overwrites');
  if (st.aria2) a.push('--downloader', 'aria2c');
  a.push('-N', '4');
  if (job.live) a.push('--live-from-start');
  if (job.matchFilter) a.push('--match-filter', job.matchFilter);
  if (job.breakFilter) a.push('--break-match-filters', job.breakFilter);
  if (job.dateafter) a.push('--dateafter', job.dateafter);
  if (job.datebefore) a.push('--datebefore', job.datebefore);
  if (job.archive) a.push('--download-archive', job.archive, '--break-on-existing');
  a.push(...commonArgs(st));
  a.push(
    '--newline', '--quiet', '--progress', '--no-simulate', '--no-colors',
    '--progress-template', `download:P${SEP}${PROG}`,
    '--progress-template', `postprocess:X${SEP}%(progress.status)s${SEP}%(progress.postprocessor)s`,
    '--print', `video:I${SEP}%(.{${INFO_FIELDS}})j`,
    '--print', `after_move:D${SEP}%(.{${INFO_FIELDS},filepath})j`,
  );
  a.push(...(job.extraArgs || []), ...splitArgs(st.extra));
  a.push('--', job.url);
  return a;
}

const num = (s) => (s === 'NA' || s === 'None' || s === '' ? null : Number(s));

function parseLine(line) {
  const parts = line.split(SEP);
  switch (parts[0]) {
    case 'P': {
      const [, status, done, total, est, speed, eta, fi, fc] = parts;
      return { type: 'progress', status, done: num(done), total: num(total) || num(est), speed: num(speed), eta: num(eta), frag: num(fi), frags: num(fc) };
    }
    case 'X': return { type: 'pp', status: parts[1], name: parts[2] };
    case 'I': return { type: 'info', info: JSON.parse(parts[1]) };
    case 'D': return { type: 'done', info: JSON.parse(parts[1]) };
    default: return null;
  }
}

module.exports = { BIN, PRESETS, isUrl, toUrl, probeArgs, downloadArgs, quality, altName, parseLine, splitArgs, SEP };
