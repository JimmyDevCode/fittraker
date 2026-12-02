import { ACCOUNT_KEY } from './data.ts';
import { $ } from './utils.ts';
import { account, idleStatus, loadStore, migrateLegacy, readJson, setAccount, setStatus, sync } from './store.ts';
import { bindInstall, bindOnboarding, bindTips, showView } from './shell.ts';
import { fillForms, render } from './render.ts';
import { bindEvents } from './actions.ts';
import { GSheets } from './sheets.ts';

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
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
setStatus(idleStatus());
sync();
