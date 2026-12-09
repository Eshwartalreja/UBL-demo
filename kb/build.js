/* ===========================================================
   Ayesha's local knowledge base: everything the demo website itself says,
   gathered from its own files into kb/site.json (one passage per topic).
   The server searches it for her home-page answers (KB_SOURCE=local in .env).

   Run again whenever the website's content changes:
     node kb/build.js
   =========================================================== */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const clean = s => String(s).replace(/<[^>]+>/g, ' ').replace(/\s+([.,])/g, '$1').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ')
  .replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim();
const passages = [];
const add = (topic, heading, text, product = '') => passages.push({ topic, product, heading, text: text.trim(), source: 'demo website' });

// The data a page script holds (a constant from its source), evaluated on its own.
function constant(file, name, until, extra = '') {
  const src = read(file);
  const start = src.indexOf(`const ${name}`);
  if (start < 0) throw new Error(`${name} not found in ${file}`);
  const end = until ? src.indexOf(until, start) : src.indexOf('];', start) + 2;
  return new Function(`${extra}\n${src.slice(start, end)}\nreturn ${name};`)();
}

/* ---------- Home page (index.html) ---------- */
const home = read('index.html');

// Main menu: each heading and the pages listed under it.
const menu = [];
for (const m of home.matchAll(/<li><a href="[^"]*">([^<]+)<\/a>(?:<ul class="dropdown">([\s\S]*?)<\/ul>)?<\/li>/g)) {
  const subs = [...(m[2] || '').matchAll(/<a [^>]*>([^<]+)<\/a>/g)].map(x => clean(x[1]));
  menu.push(subs.length ? `${clean(m[1])}: ${subs.join(', ')}` : clean(m[1]));
}
add('Website', 'Main menu', `The website's main menu lists these sections and pages:\n- ${menu.join('\n- ')}\n`
  + 'These menu entries are titles only on this website: their pages have no further details here.');

const subbar = [...home.matchAll(/<div class="(?:left|right)">([\s\S]*?)<\/div>/g)].map(m => [...m[1].matchAll(/<a [^>]*>([\s\S]*?)<\/a>/g)].map(x => clean(x[1])).filter(Boolean)).flat();
add('Website', 'Quick links', `Links at the top of the website: ${subbar.join(', ')}. "Apply for a Bank Account" opens the online account application.`);

const hero = clean(home.match(/<h1>([\s\S]*?)<\/h1>/)[1]);
add('Website', 'Home page', `The home page headline: "${hero}". Buttons: "Select Account" (shows the accounts you can open) and "Tutorial". `
  + 'A banner says it is an internal test build, not a live banking site. A WhatsApp chat button asks "Hi, Do you have any questions?".');

const feats = [...home.matchAll(/<div class="feature">[\s\S]*?<h4>([^<]+)<\/h4><p>([^<]+)<\/p>/g)].map(m => `- ${m[1]}: ${m[2]}`);
add('Accounts', 'Why open your account online?', `Why open your account online:\n${feats.join('\n')}`);

const tagline = clean(home.match(/<p style="margin-top:14px[^>]*>([\s\S]*?)<\/p>/)?.[1] || '');
const footCols = [...home.matchAll(/<h5>([^<]+)<\/h5><ul>([\s\S]*?)<\/ul>/g)].map(m => `${m[1]}: ${[...m[2].matchAll(/<a [^>]*>([^<]+)<\/a>/g)].map(x => x[1]).join(', ')}`);
add('Website', 'About UBL (footer)', `UBL — "where you come first". ${tagline}\nFooter links:\n- ${footCols.join('\n- ')}\nUBL is on Instagram, Facebook, X, LinkedIn and YouTube.`);

/* ---------- Accounts (assets/app.js) ---------- */
const ACCOUNTS = constant('assets/app.js', 'ACCOUNTS');
add('Accounts', 'Which account would you like to open?', 'Accounts that can be opened online on this website:\n'
  + ACCOUNTS.map(a => `- ${a.name}: ${a.desc}`).join('\n')
  + '\nEach account has "Apply Now", "Resume Application", "Track Application" and "Learn More" buttons.');
for (const a of ACCOUNTS) add('Accounts', a.name, `${a.name}: ${a.desc} It can be applied for online with "Apply Now" on the home page.`, a.name);

/* ---------- The account application (assets/form.js) ---------- */
const STEPS = constant('assets/form.js', 'STEPS', '// ---------- State', `
  const IC = new Proxy({}, { get: () => '' });
  ${(() => { const s = read('assets/form.js'); const a = s.indexOf('const CITIES'); return s.slice(a, s.indexOf('// ---------- Schema', a)); })()}`);
const CITIES = constant('assets/form.js', 'CITIES');
const BRANCHES = constant('assets/form.js', 'BRANCHES');

add('Account opening', 'How to open an account online', 'The online account application has these steps:\n'
  + STEPS.map((s, i) => `${i + 1}. ${s.label}: ${s.intro.sub} ${s.questions.map(q => clean(q.title)).join(' ')}`).join('\n'));

const prefs = STEPS.find(s => s.key === 'preferences').questions;
const banking = prefs.find(q => q.key === 'banking');
add('Account opening', 'Banking preference: Islamic or conventional', 'You can choose how your account is run:\n'
  + banking.cards.map(c => `- ${c.name}: ${c.feats.join(', ')}`).join('\n'));
const cards = prefs.find(q => q.key === 'debitcard');
add('Cards', 'Debit cards', 'Debit cards you can choose when opening an account:\n'
  + cards.cards.map(c => `- ${c.name} debit card: ${c.feats.join(', ')}`).join('\n')
  + `\n${clean(cards.note)}`);
for (const c of cards.cards) add('Cards', `${c.name} debit card`, `${c.name} debit card: ${c.feats.join(', ')}. ${clean(cards.note)}`, `${c.name} debit card`);
add('Account opening', 'Cheque book', 'A cheque book can be requested with the account (Yes or No when applying), or later as well.');
add('Branches', 'Branches and cities', `When applying you pick your preferred branch, searching by city or by branch name.\nCities: ${CITIES.join(', ')}.\nBranches: ${BRANCHES.join(', ')}.`);

// Every question in the remaining steps, with its options.
for (const s of STEPS.filter(s => !['preferences', 'review'].includes(s.key))) {
  const lines = s.questions.map(q => {
    const fields = (q.fields || []).map(f => `${f.label}${f.options ? ` (${f.options.join(', ')})` : ''}${f.required === false ? ' — optional' : ''}`);
    const opts = q.options ? ` (${q.options.join(' / ')})` : '';
    return `- ${clean(q.title)}${clean(q.sub) ? ' ' + clean(q.sub) : ''}${opts}${fields.length ? ' Fields: ' + fields.join('; ') + '.' : ''}`;
  });
  add('Account opening', `Application step: ${s.label}`, `${s.label} — ${s.intro.sub}\n${lines.join('\n')}`);
}
add('Account opening', 'Documents needed', 'To open an account online you need your Identity Card (CNIC): its number, issue and expiry dates, '
  + 'and photos of its front and back, plus a live selfie. You also give a mobile number and email address (a one-time code verifies them), '
  + 'your address, work details and a next of kin.');

/* ---------- Ayesha's own services on the website ---------- */
add('Help', 'Complaints, callbacks and card requests', 'On the website Ayesha can register a complaint, arrange a call back from the UBL team, '
  + 'or take a request for a card (UBL Silver, Gold or Platinum debit card, or a UBL credit card). '
  + 'UBL helpline: 111-825-888. For a lost or stolen card, call 111-825-888 at once to block it.');

fs.writeFileSync(path.join(__dirname, 'site.json'), JSON.stringify({ built: new Date().toISOString(), passages }, null, 1));
console.log(`kb/site.json: ${passages.length} passages, ${passages.reduce((n, p) => n + p.text.length, 0)} characters`);
