// QA wrapper around main.js: throwaway profile, recorded side effects, nothing touches the real clipboard/shell/library.
const electron = require('electron');
const { app, dialog, shell, clipboard, Notification } = electron;
const path = require('path');
app.setPath('userData', process.env.QA_PROFILE);
const qa = globalThis.__qa = { electron, dialogs: [], opened: [], notes: [], clip: '', next: {} };
dialog.showMessageBox = async (_w, o) => { qa.dialogs.push(o.message); return { response: qa.next.response ?? 1 }; };
dialog.showOpenDialog = async () => ({ filePaths: qa.next.path ? [qa.next.path] : [] });
shell.openPath = async (p) => { qa.opened.push(['open', p]); return ''; };
shell.showItemInFolder = (p) => { qa.opened.push(['reveal', p]); };
shell.openExternal = async (u) => { qa.opened.push(['external', u]); };
const trash = shell.trashItem.bind(shell);
shell.trashItem = async (p) => { if (qa.next.trashFails) throw new Error('file in use'); require('fs').unlinkSync(p); };
clipboard.readText = () => qa.clip;
clipboard.writeText = (t) => { qa.clip = t; };
Notification.isSupported = () => true;
Notification.prototype.show = function () { qa.notes.push(this); };
app.on('browser-window-created', (_e, w) => { qa.win = w; w.setPosition(-4000, 0); w.webContents.setBackgroundThrottling(false); });
require(path.join(process.env.QA_APP, 'main.js'));
