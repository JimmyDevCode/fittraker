import { LOCAL_MODE_KEY, TIPS_KEY } from './data.js';
import { $, scrollBehavior } from './utils.js';
import { account, hasUserData, idleStatus, readJson, setStatus } from './store.js';
import { GSheets } from './sheets.js';

// Sin cuenta y sin haber elegido el modo local, se muestra la pantalla de inicio.
// Quien ya tiene datos locales entra directo a la app.
export function showView() {
  const landing = !account && !localStorage.getItem(LOCAL_MODE_KEY) && !hasUserData();
  $('landing').hidden = !landing;
  $('app').hidden = landing;
  $('localBanner').hidden = Boolean(account);
  window.scrollTo(0, 0);
}

export function bindOnboarding() {
  const slides = $('slides');
  const dots = /** @type {AppElement[]} */ ([...$('dots').children]);
  const update = () => {
    const i = slides.clientWidth ? Math.round(slides.scrollLeft / slides.clientWidth) : 0;
    dots.forEach((d, j) => d.classList.toggle('on', j === i));
  };
  dots.forEach((d, j) => { d.onclick = () => slides.scrollTo({ left: j * slides.clientWidth, behavior: scrollBehavior() }); });
  slides.addEventListener('scroll', update, { passive: true });
  update();
}

// Cada tip se muestra hasta que se toca "Entendido", una sola vez por navegador.
export function bindTips() {
  const seen = new Set(readJson(TIPS_KEY) || []);
  document.querySelectorAll('[data-tip]').forEach(tip => {
    tip.hidden = seen.has(tip.dataset.tip);
    /** @type {AppElement} */ (tip.querySelector('[data-tip-close]')).onclick = () => {
      tip.hidden = true;
      seen.add(tip.dataset.tip);
      localStorage.setItem(TIPS_KEY, JSON.stringify([...seen]));
    };
  });
}

// Android/PC (Chrome, Edge) permiten abrir el instalador; en iPhone solo se puede explicar los pasos.
export function bindInstall() {
  const ua = navigator.userAgent;
  const ios = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const buttons = document.querySelectorAll('[data-install]');
  /** @type {BeforeInstallPromptEvent | null} */
  let deferred = null;
  /** @param {boolean} visible */
  const show = visible => buttons.forEach(b => { b.hidden = !visible; });

  show(!installed && ios);
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferred = /** @type {BeforeInstallPromptEvent} */ (e);
    show(true);
  });
  window.addEventListener('appinstalled', () => { deferred = null; show(false); });

  buttons.forEach(b => {
    b.onclick = async () => {
      if (deferred) {
        deferred.prompt();
        const { outcome } = await deferred.userChoice;
        if (outcome === 'accepted') { deferred = null; show(false); }
        return;
      }
      $('installIos').hidden = !ios;
      $('installOther').hidden = ios;
      $('installHelp').showModal();
    };
  });
}

export function startLocal() {
  localStorage.setItem(LOCAL_MODE_KEY, '1');
  setStatus(idleStatus());
  showView();
}

export function renderAccount() {
  const configured = GSheets.isConfigured();
  $('connSummary').textContent = !account ? '· sin conectar' : GSheets.hasToken() ? `· ${account.email}` : '· sesión caducada';
  $('signedOut').hidden = Boolean(account);
  $('signedIn').hidden = !account;
  $('googleSignIn').disabled = !configured;
  $('landingSignIn').disabled = !configured;
  $('bannerSignIn').disabled = !configured;
  $('notConfigured').hidden = configured;
  if (account) {
    $('accountName').textContent = account.name ? `${account.name} (${account.email})` : account.email;
    $('openSheet').href = account.spreadsheetId ? GSheets.sheetUrl(account.spreadsheetId) : '#';
    $('reconnect').hidden = GSheets.hasToken();
  }
}
