# QA findings

Tested commit `1f0903e` (branch `mac-linux-builds`) on Windows 11. Run `node qa/run.js [group ...]`; every scenario asserts the correct behaviour, so FAIL = bug.
Each ticket is one root cause. Line numbers are for that commit.

| # | Severity | Bug | Failing scenarios | Where / cause |
|---|---|---|---|---|
| B01 ([PR 3](https://github.com/Andrew-A-A/fetch/pull/3)) | High | About 1 in 3 clicks is ignored while anything downloads (Pause, Cancel, sidebar). First click after typing in a field is lost, double-click to play never works, typed links are wiped, keyboard focus is lost | Q-03 Q-14 PL-09 SET-04 SET-05 LIB-05 HOME-01 HOME-03 | `renderer.js` `render`/`renderNav`/`patch` replace innerHTML, so the pressed or focused element is destroyed (up to every 150 ms) |
| B02 ([PR 4](https://github.com/Andrew-A-A/fetch/pull/4)) | High | Pause then quick Resume: job shows an error while its yt-dlp keeps running and can no longer be paused or cancelled | Q-05 | `main.js` `start` close handler: the old process's late `close` deletes and fails the new one |
| B03 ([PR 5](https://github.com/Andrew-A-A/fetch/pull/5)) | High | 1080p (default), 720p, Audio only and MP3 fail with "Requested format is not available" on sites that offer one file, or don't state its height | DL-08 DL-09 DL-11 DL-12 | `ytdlp.js` `PRESETS` have no last-resort `/b` |
| B04 ([PR 6](https://github.com/Andrew-A-A/fetch/pull/6)) | High | A damaged `store.json` is silently replaced by an empty one: library and subscriptions are lost | APP-03 | `main.js` load `catch` + `save` (also not atomic, so a crash mid-write causes the damage) |
| B05 ([PR 7](https://github.com/Andrew-A-A/fetch/pull/7)) | High | "Download again in another quality" keeps the old file and records the new quality in the library | DL-18 | same output name, so yt-dlp skips; `main.js` / `ytdlp.js` `downloadArgs` |
| B06 ([PR 2](https://github.com/Andrew-A-A/fetch/pull/2)) | Medium | Ordinary failures (404, "webpage", "message") are shown as "Sign-in needed" | Q-09 | `renderer.js` `jobItem` regex: `age` matches "webp**age**" |
| B07 ([PR 8](https://github.com/Andrew-A-A/fetch/pull/8)) | Medium | WebM results fail when Cover art is on (the default) | DL-14 | `--embed-thumbnail` has no WebM support; file is left behind but the job fails. Custom → merge as WebM hits it too |
| B08 ([PR 9](https://github.com/Andrew-A-A/fetch/pull/9)) | Medium | A channel link shows "3 videos" (its Videos / Live / Shorts tabs) instead of the videos | YT-02 | `renderer.js` `plRows` ignores nested `entries` |
| B09 ([PR 10](https://github.com/Andrew-A-A/fetch/pull/10)) | Medium | If moving a file to the Recycle Bin fails, the library entry is removed anyway | LIB-09 | `main.js` `library:remove` swallows the error |
| B10 ([PR 11](https://github.com/Andrew-A-A/fetch/pull/11)) | Medium | A subscription can be saved with plain words as its URL; every check then fails | SUB-03 | `renderer.js` `subAdd` |
| B11 ([PR 12](https://github.com/Andrew-A-A/fetch/pull/12)) | Medium | Links without `https://` (`www.youtube.com/...`) run a text search | YT-03 | `ytdlp.js` `isUrl` / `probeArgs` |
| B12 ([PR 13](https://github.com/Andrew-A-A/fetch/pull/13)) | Medium | Editing a subscription after a scheduled check resets its last-checked time, so it is checked again within a minute | SUB-07 | `main.js` timer/`checkSub` never sends `subs`; `subs:save` overwrites with the window's stale copy |
| B13 ([PR 14](https://github.com/Andrew-A-A/fetch/pull/14)) | Medium | Playlist Items: `4-` is ignored (everything stays selected); a huge range freezes then throws | PL-04 PL-05 | `renderer.js` `parseRanges` |
| B14 ([PR 15](https://github.com/Andrew-A-A/fetch/pull/15)) | Low | "Skip sponsors" can be turned on in Home but does nothing if SponsorBlock is Off in Settings | SET-09 | `ytdlp.js` `downloadArgs` |
| B15 ([PR 16](https://github.com/Andrew-A-A/fetch/pull/16)) | Low | Downloads started from the clipboard notification ignore the sponsor and info-file settings | SET-12 | `main.js` clipboard watcher builds its own `opts` |
| B16 ([PR 17](https://github.com/Andrew-A-A/fetch/pull/17)) | Low | Changing "Watch clipboard" in the tray does not update an open Settings page | SET-11 | `renderer.js` `api.on('settings')` does not render |
| B17 ([PR 18](https://github.com/Andrew-A-A/fetch/pull/18)) | Low | Missing yt-dlp shows "exited with code -4058" in the queue | APP-04 | `main.js` `start`: spawn error is not used |
| B18 ([PR 19](https://github.com/Andrew-A-A/fetch/pull/19)) | Low | Reopening Custom… forgets the streams chosen before | HOME-07 | `renderer.js` `openFmt` |
| B19 ([PR 20](https://github.com/Andrew-A-A/fetch/pull/20)) | Low | Batch import of a file without links does nothing, with no message | HOME-11 | `renderer.js` `batch` |
| B20 ([PR 21](https://github.com/Andrew-A-A/fetch/pull/21)) | Low | Upload date shows one day early in the Americas; Library header reads "3 items ·6 KB" | HOME-13 LIB-02 | `renderer.js` `previewCard`, `libraryView` |
