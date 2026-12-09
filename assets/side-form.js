// The page beside the widget: header, then the bank's account form (form.js) or
// an empty form card that Ayesha's page draws the complaint / callback / card form into.
const q = new URLSearchParams(location.search);
const kind = ['account', 'complaint', 'callback', 'card'].includes(q.get('kind')) ? q.get('kind') : 'account';
const TITLES = { complaint: 'Register a complaint', callback: 'Request a callback', card: 'Apply for a card' };
document.body.dataset.kind = kind;
document.body.insertAdjacentHTML('afterbegin', `
<header class="fhead"><div class="container">
  <span class="logo"><span class="oval">UBL</span><span class="tag">where <b>you</b> come first</span></span>
  <div class="applying"><small>${kind === 'account' ? "You're applying for" : 'UBL Digital'}</small><b id="acctName">${TITLES[kind] || 'Asaan Digital Account'}</b></div>
  <div class="right"><span class="sf-by"><i></i>Ayesha is filling this in with you</span>
    <button type="button" class="close" id="sfClose" aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
</div></header>
${kind === 'account' ? '<div class="stepper"><div class="inner" id="stepper"></div></div><main id="screen"></main>'
  : '<main class="sf-main"><section class="sf-card" id="sfCase"></section></main>'}`);
document.getElementById('sfClose').onclick = () => parent.postMessage({ ayesha: 'side-close' }, '*');
if (kind === 'account') await import('./form.js');
window.__ayReady = true;
