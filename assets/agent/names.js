/* ===========================================================
   Pakistani names: common spellings, and reading a spelled-out name.

   - commonSpelling("Mohammad Kureishi") -> "Muhammad Qureshi": each word
     that isn't a known name, but sounds exactly like one, gets that name's
     usual spelling. Ayesha still reads it back letter by letter, so a
     customer whose spelling is rarer just says no and spells it.
   - spelledName("No, it's spelled S-A-I-M-A-N-N-O-O-R", "Sama Nour") ->
     "Saima Noor": letters are put together in code (not by a model). When
     the word break was lost ("then" heard as a letter, or not at all), the
     letters are split to match the words of the name read back before.
   =========================================================== */

const NAMES = `Muhammad Mohammad Ahmed Ahmad Ali Hassan Hasan Hussain Husain Usman Umar Omar Bilal Hamza Saad Zaryab Amin Ameen
Imran Faisal Kamran Asif Kashif Tariq Waqas Haider Junaid Junaid Taimoor Taimur Shehroz Shahroz Shahzad Shahid Zahid Sajid Majid Abid
Arif Atif Aamir Amir Adeel Adil Adnan Awais Babar Danish Fahad Farhan Farooq Fawad Ghulam Haris Hammad Haroon Iftikhar Ijaz Ilyas
Irfan Ishaq Jahangir Jamal Jawad Kaleem Kamal Khalid Khurram Mansoor Masood Mehmood Mahmood Moin Mubashir Mudassar Mujtaba Murtaza
Mustafa Naeem Nadeem Naveed Nasir Nauman Noman Obaid Qasim Rafiq Rashid Rizwan Saeed Sajjad Salman Saqib Shakeel Shoaib Sohail
Suhail Tahir Talha Tanveer Tauseef Umair Usama Osama Waleed Waseem Wasim Yasir Yousaf Yusuf Zafar Zain Zeeshan Zubair Ehtisham
Asfandyar Daniyal Aliyan Rayan Arham Ayaan Hadi Huzaifa Ibrahim Ismail Jibran Mohsin Rehan Raheel Sameer Shahzaib Shayan Uzair
Abdul Rehman Rahman Raza Razzaq Rauf Qadir Qayyum Ghaffar Ghani Hafeez Hameed Jabbar Karim Latif Majeed Malik Manan Nabi Rasheed Sattar Wahab Wahid
Ayesha Aisha Fatima Zainab Maryam Sana Hira Amna Khadija Iqra Mahnoor Saima Sadia Sidra Rabia Mehwish Nida Asma Bushra Farah Fiza
Ghazala Hina Humaira Javeria Kiran Kinza Laiba Madiha Maham Maira Mariam Mehreen Misbah Nadia Naila Nazia Noor Rida Rimsha Ruqayya
Saba Sabahat Sadaf Samina Sanam Shabnam Shazia Sumaira Tahira Tayyaba Uzma Wajiha Zahra Zara Zoya Zunaira Anum Anam Aleena Alishba
Areeba Arooj Bisma Dua Eman Emaan Esha Hafsa Haleema Hania Hareem Huma Iqra Isha Komal Lubna Mahira Momina Nimra Qurat Ain Saman
Bibi Begum Batool Bano Khatoon Sultana Parveen Perveen Nasreen Yasmin Yasmeen Rubina Robina
Khan Butt Chaudhry Chaudhary Qureshi Siddiqui Iqbal Shah Sheikh Awan Javed Akhtar Hashmi Naqvi Rizvi Zaidi Jafri Bukhari Gillani
Gilani Abbasi Baloch Bhatti Cheema Dar Gondal Gujjar Jatt Janjua Khattak Khokhar Lodhi Marwat Mughal Niazi Paracha Rajput Rana
Sethi Tarar Tiwana Virk Warraich Yousafzai Afridi Durrani Kakar Mengal Mirza Syed Sayyed Ansari Farooqi Hayat Anwar Aziz Noor Nawaz
Riaz Ashraf Aslam Akram Arshad Afzal Azam Haq Hamid Iqbal Jamil Jameel Mehmood Mumtaz Mushtaq Nazir Pervez Rafique Rasool Sadiq
Saleem Salim Shafiq Shaukat Tufail Zaheer Zahoor Zaman Yasin Younas Younis Usmani Hamdani Kazmi Jilani Memon Soomro Talpur Shaikh
Ul Ud Ur Un Din Deen Ullah Allah Bakhsh Bux Elahi Haq Nisa Zaman Khan`.split(/\s+/);

// Little words inside names, written in lower case: "Qurat ul Ain", "Ehtisham ul Haq".
const PARTICLES = new Set(['ul', 'ud', 'ur', 'un', 'us', 'e', 'bin', 'binte']);
const KNOWN = new Map(NAMES.map(n => [n.toLowerCase(), n]));

// Sounds-like key: ignores vowel length and common spelling swaps
// ("Kureishi" ~ "Qureshi", "Faruk" ~ "Farooq", "Javid" ~ "Javed").
function soundKey(w) {
  return w.toLowerCase().replace(/[^a-z]/g, '')
    .replace(/c(?=[eiy])/g, 's').replace(/c(?!h)/g, 'k')               // "Yacir" ~ "Yasir", "Kamaruk" ~ "Kamaruq"
    .replace(/(.)\1+/g, '$1')
    .replace(/q/g, 'k').replace(/ph/g, 'f').replace(/w/g, 'v').replace(/z/g, 'j').replace(/x/g, 'ks')
    .replace(/(?<=[kgtdpb])h/g, '')                                     // "Khattak" ~ "Kattak"
    .replace(/(?<=[aeiou])h(?![aeiou])/g, '')                           // "Mahnoor" ~ "Manoor"
    .replace(/[aeiouy]+/g, 'a')
    .replace(/a$/, '');
}
const syllables = w => (w.toLowerCase().match(/[aeiou]+/g) || []).length;
const BY_SOUND = new Map();
for (const n of new Set(NAMES)) {
  const k = soundKey(n);
  BY_SOUND.set(k, BY_SOUND.has(k) ? [...BY_SOUND.get(k), n] : [n]);
}

const tidyWord = (w, i) => (i > 0 && PARTICLES.has(w.toLowerCase()) ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase());

// The usual spelling of a word that sounds like a known name: same sound key,
// same number of syllables, at most ~1 letter in 3 different, and a single
// closest match. Otherwise the word is left as heard (better than a wrong name).
function usual(w) {
  const lw = w.toLowerCase();
  if (KNOWN.has(lw)) return KNOWN.get(lw);
  const near = (BY_SOUND.get(soundKey(w)) || [])
    .filter(n => syllables(n) === syllables(w))
    .map(n => ({ n, d: distance(lw, n.toLowerCase()) }))
    .filter(x => x.d <= Math.max(1, Math.floor(0.3 * x.n.length)))
    .sort((a, b) => a.d - b.d);
  return near.length && (near.length === 1 || near[0].d < near[1].d) ? near[0].n : w;
}

export function commonSpelling(name) {
  return String(name || '').trim().split(/\s+/).filter(Boolean).map((w, i) => tidyWord(usual(w), i)).join(' ');
}

/* ---------------- Reading a spelled-out name ---------------- */
// Words that separate the spelled words ("Z-A-R-Y-A-B then A-M-I-N").
const BREAK = /^(then|than|den|next|and|space|surname|last|second|third|middle|first|name|is|my|it|its|spelled|spelt|spell|spelling|no|yes|sorry|actually|the|of|wala|phir|aur)$/;
const NUMBER_WORDS = { double: 2, triple: 3, dabal: 2 };

// Letters the customer spelled, grouped into words; null if this isn't a spelling.
function letterGroups(text) {
  let t = String(text).toLowerCase();
  const at = t.search(/\bspell(ed|ing|t)?\b/);
  if (at >= 0) t = t.slice(at).replace(/^\S+/, '');      // "…it is spelled Z-A-…": only what follows
  const tokens = t.replace(/[^a-z\s,.\-/]/g, ' ').split(/[\s,.\-/]+/).filter(Boolean);
  const groups = [[]];
  let letters = 0, repeat = 1, started = false;
  for (const t of tokens) {
    if (t.length === 1) {
      groups.at(-1).push(t.repeat(repeat)); repeat = 1; letters++; started = true;
    } else if (NUMBER_WORDS[t]) {
      repeat = NUMBER_WORDS[t];
    } else if (/^[a-z]{2,}$/.test(t) && !BREAK.test(t) && started) {
      return null;                                     // a real word in the middle: not a spelling
    } else if (started && groups.at(-1).length) {
      groups.push([]);                                 // "then", "space", "surname" … ends a word
    }
  }
  return letters >= 3 ? groups.filter(g => g.length).map(g => g.join('')) : null;
}

function distance(a, b) {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]; d[0] = i;
    for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] !== b[j - 1])); prev = t; }
  }
  return d[b.length];
}

// Split a run of letters into words shaped like the earlier guess. A stray
// letter where a break was ("…A-N-N-O-O-R": "then" heard as N) may be dropped.
function splitLike(letters, words) {
  const k = words.length, n = letters.length, INF = 1e9;
  const best = Array.from({ length: k + 1 }, () => new Array(n + 1).fill(INF)), from = best.map(r => r.map(() => null));
  best[0][0] = 0;
  for (let j = 1; j <= k; j++) {
    for (let end = 1; end <= n; end++) {
      for (let start = 0; start < end; start++) {
        for (const skip of j > 1 ? [0, 1, 2] : [0]) {                  // drop up to two stray letters before a word
          const prevEnd = start - skip;
          if (prevEnd < 0 || best[j - 1][prevEnd] >= INF) continue;
          const c = best[j - 1][prevEnd] + distance(letters.slice(start, end), words[j - 1].toLowerCase()) + skip * 0.5;
          if (c < best[j][end]) { best[j][end] = c; from[j][end] = [prevEnd, start]; }
        }
      }
    }
  }
  if (best[k][n] >= INF) return null;
  const out = [];
  for (let j = k, end = n; j > 0; j--) { const [prevEnd, start] = from[j][end]; out.unshift(letters.slice(start, end)); end = prevEnd; }
  return out;
}

export function spelledName(text, earlier = '') {
  const groups = letterGroups(text);
  if (!groups) return null;
  const words = String(earlier).trim().split(/\s+/).filter(Boolean);
  let parts = groups;
  if (groups.length === 1 && words.length > 1) parts = splitLike(groups[0], words) || groups;
  return parts.map(tidyWord).join(' ');
}

// Does a heard word sound like an option's word? ("Kulberg" / "Bulberg" ~ "Gulberg":
// the first sound of words said over her voice can be softened by echo
// cancellation.) Words of 4+ letters, about one letter in four may differ.
export function soundsLike(heard, word) {
  const a = heard.toLowerCase(), b = word.toLowerCase();
  if (a.length < 4 || b.length < 4) return false;
  const d = distance(a, b);
  return d <= Math.max(1, Math.floor(b.length / 4)) || (soundKey(a) === soundKey(b) && d <= 2);
}
