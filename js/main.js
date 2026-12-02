import { ACCOUNT_KEY } from './data.js';
import { $ } from './utils.js';
import { account, idleStatus, loadStore, migrateLegacy, readJson, setAccount, setStatus, sync } from './store.js';
import { bindInstall, bindOnboarding, bindTips, showView } from './shell.js';
import { fillForms, render } from './render.js';
import { bindEvents } from './actions.js';
import { GSheets } from './sheets.js';

// ---------- Inicio ----------

GSheets.init(window.FITTRACKER_CONFIG?.googleClientId);
setAccount(readJson(ACCOUNT_KEY));
loadStore();
if (!account) migrateLegacy();
bindEvents();
bindOnboarding();
bindTips();
bindInstall();
fillForms();
$('connPanel').open = false;
showView();
render();
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
setStatus(idleStatus());
sync();
