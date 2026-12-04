/* ===========================================================
   Ayesha — voice assistant for the account opening form.

   Flow (our code runs the conversation; AI only hears, understands, speaks):

     mic ─► phrase at each pause ─► /api/transcribe (Gemini 3.5
                                     Transcribe, English + Roman Urdu) ─► customer's words
                                                           │
                   /api/understand (fast model) ─► { intent, values, reply }
                                                           │
            conversation controller (this file) ─► her cursor clicks / types
                                                   on the page (web-agent.js)
                                                           │
             what to say ─► /api/speak (fixed voice, cached) ─► avatar + speaker

   - She asks exactly the field on screen, one at a time, and speaks once
     per customer turn — no improvising, skipping ahead or repeating.
   - Web level only: she sees what a person sees and acts with her own
     cursor (clicks, key-by-key typing); she has no access to the form's code.
   - Typed fields are read back (spelled by code) and typed only after "yes".
   - Each section ends with a review before moving on.
   - The customer can interrupt her: while she talks, a voice clearly louder
     than her own echo turns her down at once and, if it continues, stops
     her; what they said is their next turn (see "Interrupting her").
   - Realistic talking face: a Beyond Presence avatar (lip-synced video via
     LiveKit). If it is unavailable she carries on by voice, with her photo.
   =========================================================== */

import { Web } from './web-agent.js';
import { commonSpelling, spelledName, soundsLike } from './names.js';

/* ============================== UI ============================== */
const ICON = {
  wave: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="10" width="2.4" height="4" rx="1.2"/><rect x="7" y="7" width="2.4" height="10" rx="1.2"/><rect x="11" y="4" width="2.4" height="16" rx="1.2"/><rect x="15" y="7" width="2.4" height="10" rx="1.2"/><rect x="19" y="10" width="2.4" height="4" rx="1.2"/></svg>',
  mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
  micOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 9v2a3 3 0 0 0 5.1 2.1M15 9.3V6a3 3 0 0 0-5.7-1.3M5 11a7 7 0 0 0 11.5 5.4M19 11a7 7 0 0 1-.6 2.8M12 18v3M3 3l18 18"/></svg>',
  speaker: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/></svg>',
  speakerOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="m17 9 5 6M22 9l-5 6"/></svg>',
  hang: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 9c-3.2 0-6.2.9-8.6 2.5-.6.4-.8 1.2-.5 1.9l1.2 2.3c.3.6 1.1.9 1.7.6l2.6-1.1c.5-.2.8-.8.7-1.3l-.3-1.8c2-.6 4.4-.6 6.4 0l-.3 1.8c-.1.5.2 1.1.7 1.3l2.6 1.1c.6.3 1.4 0 1.7-.6l1.2-2.3c.3-.7.1-1.5-.5-1.9C18.2 9.9 15.2 9 12 9z"/></svg>',
  send: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12.6 2-12.6 2z"/></svg>'
};

document.body.insertAdjacentHTML('beforeend', `
<div class="ay-launcher" id="ayLauncher">
  <div class="ay-greet">Hi, I'm Ayesha, UBL's account opening guide. How can I help you today?</div>
  <div class="ay-card">
    <button class="ay-thumb" id="ayOpen" aria-label="Talk to Ayesha"><img src="assets/avatar/lemonslice.jpg" alt="Ayesha"></button>
    <form class="ay-card-body" id="ayQuick" autocomplete="off">
      <textarea id="ayQuickText" rows="2" placeholder="Talk to our agent Ayesha" aria-label="Message Ayesha"></textarea>
      <button type="button" class="ay-card-mic" id="ayQuickMic" aria-label="Talk to Ayesha by voice">${ICON.wave}</button>
    </form>
  </div>
</div>
<aside class="ay-panel" id="ayPanel" aria-label="Ayesha assistant">
  <div class="ay-stage" id="ayStage">
    <img class="ay-photo" src="assets/avatar/lemonslice.jpg" alt="">
    <video class="ay-face" id="ayFaceVideo" autoplay playsinline muted></video>
    <audio id="ayFaceAudio" autoplay muted></audio>
    <audio id="ayVoice" autoplay></audio>
    <div class="ay-loading" id="ayLoading" hidden><span></span>Connecting to Ayesha…</div>
    <div class="ay-ctrls">
      <button class="ay-btn" id="aySpk" aria-label="Mute speaker">${ICON.speaker}</button>
      <button class="ay-btn ay-hang" id="ayEnd" aria-label="End conversation">${ICON.hang}</button>
    </div>
    <div class="ay-status" id="ayStatus"><i></i><span>Offline</span></div>
    <div class="ay-name"><b>Ayesha</b><small>UBL Digital Assistant</small></div>
  </div>
  <div class="ay-chat" id="ayChat"></div>
  <form class="ay-input" id="ayForm" autocomplete="off">
    <input id="ayText" placeholder="Type your message…" aria-label="Message">
    <button type="submit" class="ay-send" aria-label="Send">${ICON.send}</button>
    <button type="button" class="ay-micbtn" id="ayMic" aria-label="Microphone">${ICON.micOff}</button>
  </form>
</aside>`);

const $ = id => document.getElementById(id);
const ui = {
  launcher: $('ayLauncher'), stage: $('ayStage'), loading: $('ayLoading'),
  faceVideo: $('ayFaceVideo'), faceAudio: $('ayFaceAudio'), voiceOut: $('ayVoice'),
  status: $('ayStatus'), chat: $('ayChat'), text: $('ayText'), mic: $('ayMic'), spk: $('aySpk')
};

function setStatus(kind, label) {
  if (ui.status.dataset.kind === kind && ui.status.dataset.label === label) return;   // no needless redraws beside the video
  ui.status.dataset.kind = kind;
  ui.status.dataset.label = label;
  ui.status.querySelector('span').textContent = label;
}

/* ============================ Chat ============================ */
function bubble(cls, text = '') {
  const b = document.createElement('div');
  b.className = 'ay-msg ' + cls;
  b.textContent = text;
  ui.chat.appendChild(b);
  ui.chat.scrollTop = ui.chat.scrollHeight;
  return b;
}
const note = (text, cls = '') => bubble('ay-note ' + cls, text);

// Transcripts can contain non-speech markers like "<noise>" or "{pause}".
function clean(text) {
  return romanize(String(text || '')).replace(/<[^>]*>|\{[^}]*\}|\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim();
}

// The transcriber sometimes writes spoken Urdu in Hindi (Devanagari) script;
// convert it to Roman Urdu so it reads like the rest of the chat.
const DV = { 'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऑ': 'o' };
const DM = { 'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o' };
const DC = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh',
  'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n', 'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y',
  'र': 'r', 'ल': 'l', 'व': 'w', 'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h'
};
const NUKTA = { 'क': 'q', 'ख': 'kh', 'ग': 'gh', 'ज': 'z', 'फ': 'f', 'ड': 'r', 'ढ': 'rh' };
function romanize(text) {
  if (!/[ऀ-ॿ]/.test(text)) return text;
  return text.replace(/[ऀ-ॿ]+/g, word => {
    const ch = [...word]; let out = '';
    for (let i = 0; i < ch.length; i++) {
      const c = ch[i];
      if (DC[c]) {
        const first = i === 0;
        let r = DC[c];
        if (ch[i + 1] === '़') { r = NUKTA[c] || r; i++; }               // nukta: ज़ → z
        const nx = ch[i + 1];
        if (nx === '्') { out += r; i++; }                              // virama: no vowel
        else if (DM[nx]) { out += r + DM[nx]; i++; }
        else if (i + 1 >= ch.length || (!first && DC[nx] && DM[ch[i + 2]])) out += r;   // silent inherent vowel
        else out += r + 'a';
      } else if (DV[c]) out += DV[c];
      else if (c === 'ं' || c === 'ँ') out += 'n';                 // anusvara / chandrabindu
      else if (c === '।') out += '.';                                   // danda
    }
    return out;
  });
}

// The customer's words from the transcriber: a live "interim" guess that
// keeps being refined, then "final" text. One bubble per utterance.
const said = {
  el: null, final: '', interim: '',
  show() {
    if (!this.el) this.el = bubble('ay-user');
    this.el.textContent = clean(this.final + ' ' + this.interim);
    this.el.classList.toggle('ay-interim', !!this.interim);
    ui.chat.scrollTop = ui.chat.scrollHeight;
  },
  onInterim(t) { this.interim = t; this.show(); },
  onFinal(t) { this.final += ' ' + t; this.interim = ''; this.show(); },
  text() { return clean(this.final); },
  reset() {
    if (this.el) { this.el.classList.remove('ay-interim'); if (!this.el.textContent) this.el.remove(); }
    this.el = null; this.final = this.interim = '';
  }
};

function reviewCard(section, rows) {
  const card = bubble('ay-review');
  card.innerHTML = `<b>Please check — ${section}</b><dl></dl>`;
  rows.forEach(r => {
    const [label, ...rest] = r.split(': ');
    const dt = document.createElement('dt'); dt.textContent = label;
    const dd = document.createElement('dd'); dd.textContent = rest.join(': ');
    card.querySelector('dl').append(dt, dd);
  });
  ui.chat.scrollTop = ui.chat.scrollHeight;
}

/* ======================== Audio engine ======================== */
// The page's own audio engine: microphone capture, and playing her voice
// directly if the realistic face is unavailable. Created on the first click
// (browsers only allow audio after the user interacts).
let audioCtx = null, outGain = null, voiceBus = null, outMeter = null;
function audio() {
  if (!audioCtx) {
    audioCtx = new AudioContext();
    outGain = audioCtx.createGain();               // speaker on/off
    outGain.connect(audioCtx.destination);
    voiceBus = audioCtx.createGain();              // her voice: turned down the moment the customer starts to speak
    voiceBus.connect(outGain);
    outMeter = audioCtx.createAnalyser();          // how loud she is in the speakers, to tell her echo from the customer
    outMeter.fftSize = 1024;
    outGain.connect(outMeter);
    echoCancelledOutput().catch(e => console.warn('[ayesha] echo cancellation loop unavailable, playing directly:', e.message || e));
  }
  return audioCtx;
}

// Chrome's echo canceller (the mic's echoCancellation) only removes sound that
// plays through WebRTC. Her voice is made with Web Audio, which it ignores, so on
// laptop speakers her own voice reached the mic and was taken for the customer.
// So her voice is sent round a local WebRTC loop (one connection to another,
// inside this page, no network) and played from an <audio> element: Chrome's
// canceller then takes it out of the microphone. If the loop can't be set up,
// she plays directly as before.
//
// Her voice moves onto the loop only once audio is proven to flow through it
// (the connection is up); until then, and if the loop ever drops, she plays
// directly, so she is always heard. (Before the mic is allowed, Chrome hides
// this computer's address behind a ".local" name that may not resolve, and the
// loop never connects: it is tried again as soon as the mic is allowed.)
let echoLoop = null, loopTrying = null;
function echoCancelledOutput() {
  if (echoLoop) return Promise.resolve();
  return loopTrying ||= setUpLoop().finally(() => { loopTrying = null; });
}
async function setUpLoop() {
  const ctx = audioCtx, msd = ctx.createMediaStreamDestination();
  const a = new RTCPeerConnection(), b = new RTCPeerConnection();
  try {
    a.onicecandidate = e => { if (e.candidate) b.addIceCandidate(e.candidate).catch(() => { }); };
    b.onicecandidate = e => { if (e.candidate) a.addIceCandidate(e.candidate).catch(() => { }); };
    const arrived = new Promise(r => { b.ontrack = e => r(e.streams[0] || new MediaStream([e.track])); });
    msd.stream.getTracks().forEach(t => a.addTrack(t, msd.stream));
    const offer = await a.createOffer();
    await a.setLocalDescription(offer);
    await b.setRemoteDescription(offer);
    const answer = await b.createAnswer();
    const opus = answer.sdp.match(/a=rtpmap:(\d+) opus\/48000/i)?.[1];   // full-quality voice over the loop
    if (opus) answer.sdp = answer.sdp.replace(new RegExp(`(a=fmtp:${opus} [^\\r\\n]*)`), '$1;maxaveragebitrate=128000');
    await b.setLocalDescription(answer);
    await a.setRemoteDescription(answer);
    const stream = await Promise.race([arrived, new Promise((_, no) => setTimeout(() => no(new Error('no audio track from the loop')), 4000))]);
    if (!await loopConnected(a, 3000)) throw new Error('the loop did not connect (' + a.iceConnectionState + ')');
    ui.voiceOut.srcObject = stream;
    await ui.voiceOut.play();
    outGain.disconnect(ctx.destination);               // from now on she plays only through the loop
    outGain.connect(msd);
    echoLoop = { a, b, msd };
    a.oniceconnectionstatechange = () => { if (['failed', 'disconnected', 'closed'].includes(a.iceConnectionState)) playDirectly('the loop dropped'); };
    console.info('[ayesha] her voice plays through the echo-cancelled path');
  } catch (e) {
    a.close(); b.close();
    throw e;
  }
}
function loopConnected(pc, ms) {
  return new Promise(resolve => {
    const ok = () => ['connected', 'completed'].includes(pc.iceConnectionState);
    if (ok()) return resolve(true);
    const t = setTimeout(() => { pc.removeEventListener('iceconnectionstatechange', check); resolve(false); }, ms);
    function check() {
      if (ok() || pc.iceConnectionState === 'failed') { clearTimeout(t); pc.removeEventListener('iceconnectionstatechange', check); resolve(ok()); }
    }
    pc.addEventListener('iceconnectionstatechange', check);
  });
}
// Back to playing straight to the speakers (always audible).
function playDirectly(why) {
  if (!echoLoop) return;
  const { a, b, msd } = echoLoop;
  echoLoop = null;
  try { outGain.disconnect(msd); } catch { }
  outGain.connect(audioCtx.destination);
  ui.voiceOut.srcObject = null;
  a.close(); b.close();
  console.warn('[ayesha] playing her voice directly:', why);
}
// Pictures saved by earlier versions are no longer used.
try { ['ayesha-thumb', 'ayesha-thumb-face', 'ayesha-thumb-v2', 'ayesha-thumb-v2-face'].forEach(k => localStorage.removeItem(k)); } catch { }
// Pictures saved by earlier versions are no longer used.
try { ['ayesha-thumb', 'ayesha-thumb-face', 'ayesha-thumb-v2', 'ayesha-thumb-v2-face'].forEach(k => localStorage.removeItem(k)); } catch { }

/* ============== Beyond Presence (realistic face) ============== */
// The server creates a private LiveKit room with a Beyond Presence avatar in
// it. The page joins the room as "ayesha" and streams each sentence of her
// voice to the avatar (LiveKit's standard avatar protocol: a byte stream on
// topic "lk.audio_stream", 24 kHz PCM16 — no resampling needed). The avatar
// publishes lip-synced video + audio back, which plays in the panel.
const bey = {
  room: null, active: false, talking: false, starting: null, avatar: null, avatarId: null,
  writer: null,          // byte stream for the sentence being spoken
  chain: Promise.resolve(),
  sentUntil: 0           // estimated end of the audio sent so far (performance.now ms)
};

function startBey() {
  bey.starting ||= (async () => {
    let room;
    // How long each connection step takes (seconds), written to the server log.
    const t0 = performance.now(), times = {}, mark = k => { times[k] = +((performance.now() - t0) / 1000).toFixed(1); };
    try {
      const r = await fetch('/api/bey', { method: 'POST' });
      if (r.status === 409) { bey.disabled = true; return false; }   // switched off on purpose (voice only)
      if (r.status === 402) { bey.noMinutes = true; return false; }  // the avatar account's minutes are used up
      if (!r.ok) return false;                         // not configured
      const { url, token, avatarIdentity, avatarId, provider, session } = await r.json();
      endAvatarSession(); bey.session = session || null; bey.provider = provider;
      // Same layout as before (the video fills the panel). LemonSlice's lip timing can be
      // tuned while testing: form.html?lips=450 holds her voice 450 ms (default 500) after the avatar starts.
      const lips = Number(new URLSearchParams(location.search).get('lips') ?? NaN);
      if (provider === 'lemonslice') SYNC.BUFFER = lips >= 0 && lips <= 1500 ? lips / 1000 : 0.5;   // 0.5 chosen by ear
      mark('session');
      const { Room, RoomEvent } = await import('livekit-client');
      // Full quality: the avatar publishes several layers (simulcast). With
      // adaptiveStream LiveKit picked the layer matching the panel's size on
      // screen — 640x360 at 20 fps, blurry — and it forbids asking for another.
      // So adaptiveStream is off and the top (1080p) layer is requested; if the
      // connection can't carry it (packet loss, freezes), watchVideo() steps
      // down one layer by itself.
      room = new Room({ adaptiveStream: false, dynacast: false });
      const videoReady = new Promise(resolve => {
        room.on(RoomEvent.TrackSubscribed, (track, pub, p) => {
          if (p.identity !== avatarIdentity) return;
          // A 0.3 s playback buffer for her video and voice (both, to keep lip-sync):
          // frames arrive unevenly (gaps vary 20-36 ms around 50 ms) and WebRTC keeps
          // only ~10 ms by default, so they played in clumps; the buffer evens them out
          // and gives lost packets time to be resent instead of freezing the picture.
          try { track.setPlayoutDelay(0.3); } catch { }
          if (track.kind === 'video') {
            try { pub.setVideoQuality(QUALITY.HIGH); } catch { }
            track.attach(ui.faceVideo); watchVideo(track, room, pub); resolve();
          }
          else {
            track.attach(ui.faceAudio);
            ui.faceAudio.muted = true;                     // lip-sync only: her voice plays from the page
            watchAvatarSound(track);
          }
        });
      });
      room.on(RoomEvent.ParticipantDisconnected, p => { if (p.identity === avatarIdentity) beyEnded(room); });
      room.on(RoomEvent.Disconnected, () => beyEnded(room));
      // The avatar reports when it actually starts/finishes speaking.
      // Replies match LiveKit's reference avatar protocol ('ok'): after an interruption
      // the avatar waits for this acknowledgement before it plays the next audio.
      room.registerRpcMethod('lk.playback_started', async () => {
        bey.talking = true; bey.startedAt = performance.now();
        // Its voice went out on a guess and the avatar started later than that:
        // still learn this delay. (Only on-time delays used to be learnt, so the
        // guess stayed too early and the lips trailed the voice.)
        if (sync.guessedSince) { learnDelay(bey.startedAt - sync.guessedSince); sync.guessedSince = 0; }
        return 'ok';
      });
      // LemonSlice says "bot_ready" once it can take audio; its video can arrive earlier.
      const botReady = new Promise(resolve => {
        if (provider !== 'lemonslice') return resolve();
        room.on(RoomEvent.DataReceived, (data, p, kind, topic) => {
          if (topic === 'lemonslice' && new TextDecoder().decode(data).includes('bot_ready')) { mark('botReady'); resolve(); }
        });
      });
      sync.delays.length = 0;                            // timings from an earlier session don't carry over
      room.registerRpcMethod('lk.playback_finished', async () => { bey.talking = false; return 'ok'; });
      await room.connect(url, token);
      mark('room');
      await Promise.race([videoReady, new Promise((_, no) => setTimeout(() => no(new Error('avatar did not join')), 25000))]);
      mark('video');
      await Promise.race([botReady, new Promise(r => setTimeout(r, 8000))]);
      mark('ready');
      fetch('/api/video-stats', { method: 'POST', body: JSON.stringify({ connect: times }) }).catch(() => { });
      if (!conv.active && !bey.prewarm) { await room.disconnect(); endAvatarSession(); return false; }   // closed while it was connecting: no session left running
      Object.assign(bey, { room, avatar: avatarIdentity, avatarId, ready: true, talking: false, writer: null, chain: Promise.resolve(), sentUntil: 0 });
      ui.faceAudio.muted = true;                       // her voice plays from the page; the avatar only moves her lips
      if (!speaking()) faceOn();                      // otherwise at the start of her next sentence (see say())
      return true;
    } catch (e) {
      console.warn('[ayesha] Beyond Presence unavailable:', e.message || e);
      try { await room?.disconnect(); } catch { }
      endAvatarSession();
      return false;
    } finally {
      bey.starting = null;
    }
  })();
  return bey.starting;
}

// Video meter: every 5 s, how smoothly the avatar video is arriving and
// playing. Kept in window.ayeshaVideoStats (and the console) for diagnosis:
// low fps / packet loss = network; dropped frames with good fps = this PC.
// LiveKit's video layers (its VideoQuality enum).
const QUALITY = { LOW: 0, MEDIUM: 1, HIGH: 2 };
function watchVideo(track, room, pub) {
  let prev = null, quality = QUALITY.HIGH, bad = 0;
  const timer = setInterval(async () => {
    if (bey.room !== room) return clearInterval(timer);
    try {
      const report = await track.getRTCStatsReport();
      report?.forEach(s => {
        if (s.type !== 'inbound-rtp' || s.kind !== 'video') return;
        const dt = prev ? (s.timestamp - prev.timestamp) / 1000 : 0;
        const stats = {
          resolution: `${s.frameWidth}x${s.frameHeight}`,
          receivedFps: Math.round(s.framesPerSecond || 0),
          droppedFrames: s.framesDropped || 0,
          packetsLost: s.packetsLost || 0,
          jitterMs: Math.round((s.jitter || 0) * 1000),
          kbps: dt ? Math.round((s.bytesReceived - prev.bytesReceived) * 8 / dt / 1000) : null,
          freezes: s.freezeCount || 0,
          decodedFps: dt ? Math.round((s.framesDecoded - prev.framesDecoded) / dt) : null,
          // smoothness: how evenly frames arrive (spread of the gap between frames), and the buffering delay
          frameGapJitterMs: dt && s.framesDecoded > prev.framesDecoded ? Math.round(1000 * Math.sqrt(Math.max(0,
            (s.totalSquaredInterFrameDelay - prev.totalSquaredInterFrameDelay) / (s.framesDecoded - prev.framesDecoded)
            - ((s.totalInterFrameDelay - prev.totalInterFrameDelay) / (s.framesDecoded - prev.framesDecoded)) ** 2))) : null,
          bufferMs: s.jitterBufferEmittedCount ? Math.round(1000 * s.jitterBufferDelay / s.jitterBufferEmittedCount) : null
        };
        // Too much for this connection (lost packets or new freezes in two
        // reports in a row): step down one layer, once, rather than stutter.
        if (prev && quality === QUALITY.HIGH) {
          const lost = (s.packetsLost || 0) - (prev.packetsLost || 0), got = (s.packetsReceived || 0) - (prev.packetsReceived || 0);
          const struggling = (got > 0 && lost / (lost + got) > 0.02) || (s.freezeCount || 0) > (prev.freezeCount || 0);
          bad = struggling ? bad + 1 : 0;
          if (bad >= 2) {
            quality = QUALITY.MEDIUM;
            try { pub?.setVideoQuality(QUALITY.MEDIUM); } catch { }
            console.warn('[ayesha] avatar video: connection struggling at full quality, stepping down one layer');
          }
        }
        stats.layer = quality === QUALITY.HIGH ? 'high' : 'medium';
        prev = s;
        window.ayeshaVideoStats = stats;
        console.info('[ayesha] avatar video', JSON.stringify(stats));
        fetch('/api/video-stats', { method: 'POST', body: JSON.stringify({ ...stats, tabVisible: !document.hidden,
          lipSync: sync.last,
          echo: { delayMs: barge.lag * 40, strength: +barge.coupling.toFixed(2), learnt: barge.learnt } }) }).catch(() => { });
      });
    } catch { }
  }, 5000);
}

// Some avatar services keep billing until told to stop.
function endAvatarSession() {
  const session = bey.session;
  bey.session = null;
  if (session) fetch('/api/avatar-end', { method: 'POST', keepalive: true, body: JSON.stringify({ session }) }).catch(() => { });
}
window.addEventListener('pagehide', endAvatarSession);

function beyEnded(room) {
  if (room && bey.room !== room) return;
  if (room) endAvatarSession();
  const wasActive = bey.active;
  Object.assign(bey, { room: null, ready: false, active: false, talking: false, writer: null, startedAt: 0 });
  ui.stage.classList.remove('face');
  // Session ended mid-conversation: she carries on by voice (with her photo); try the video again shortly.
  if (wasActive && conv.active) setTimeout(() => { if (conv.active && !bey.active) startFace(); }, 5000);
}

function stopBey() {
  const room = bey.room;
  beyEnded(room);
  try { room?.disconnect(); } catch { }
}

// One byte stream per sentence; writes are chained so they stay in order.
function beyPush(pcm24) {
  const room = bey.room, bytes = new Uint8Array(pcm24.buffer.slice(pcm24.byteOffset, pcm24.byteOffset + pcm24.byteLength));
  if (!bey.writer) {
    bey.writer = room.localParticipant.streamBytes({
      name: 'AUDIO_' + Date.now(), topic: 'lk.audio_stream',
      destinationIdentities: [bey.avatar], attributes: { sample_rate: '24000', num_channels: '1' }
    });
  }
  const w = bey.writer;
  bey.chain = bey.chain.then(async () => (await w).write(bytes)).catch(() => { });
  bey.sentUntil = Math.max(bey.sentUntil, performance.now()) + pcm24.length / 24;
}
function beyFlush() {                                 // end of the sentence
  const w = bey.writer;
  bey.writer = null;
  if (w) bey.chain = bey.chain.then(async () => (await w).close()).catch(() => { });
}
function beyClear() {
  const w = bey.writer;
  bey.writer = null;
  bey.sentUntil = 0;
  bey.talking = false;
  if (w) w.then(x => x.close()).catch(() => { });
  if (!bey.room) return;
  bey.room.localParticipant.performRpc({ destinationIdentity: bey.avatar, method: 'lk.clear_buffer', payload: '' }).catch(() => { });
}


// When the avatar's own (muted) sound starts and stops. It is made together with
// its video, so this shows when its lips really move, whatever it reports.
let avatarMeter = 0;
function watchAvatarSound(track) {
  clearInterval(avatarMeter);
  Object.assign(bey, { meter: false, soundOn: 0 });
  try {
    const ctx = audio(), node = ctx.createAnalyser(), buf = new Float32Array(512);
    ctx.createMediaStreamSource(new MediaStream([track.mediaStreamTrack])).connect(node);
    let on = false, quiet = 0;
    avatarMeter = setInterval(() => {
      node.getFloatTimeDomainData(buf);
      let e = 0; for (const x of buf) e += x * x;
      const loud = Math.sqrt(e / buf.length) > 0.01;
      quiet = loud ? 0 : quiet + 1;
      if (loud && !on) { on = true; bey.soundOn = performance.now(); }
      else if (on && quiet >= 15) on = false;
    }, 20);
    bey.meter = true;
  } catch (e) { console.warn('[ayesha] avatar meter failed', e); }
}

// The video takes over her lips only between sentences (never halfway through one).
function faceOn() {
  if (!bey.ready || bey.active) return;
  bey.active = true;
  ui.stage.classList.add('face');
}

// Ask the LemonSlice avatar to wave. Its "ls.action" messages are documented for
// its CWM-1 model; other models may ignore them.
function wave() {
  bey.waveDue = false;
  if (bey.provider !== 'lemonslice' || !bey.room) return;
  bey.room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify({ action: 'wave' })),
    { reliable: true, topic: 'ls.action', destinationIdentities: [bey.avatar] })
    .then(() => console.info('[ayesha] wave sent'), e => console.warn('[ayesha] wave failed', e));
}

// Realistic face: Beyond Presence. Without it she continues by voice, with her photo.
async function startFace() {
  return bey.ready ? true : startBey();              // already connected early: use that session
}

// Connect LemonSlice as the page loads, so she is ready when the customer clicks.
// It costs avatar minutes, so a session nobody opens is closed after a minute.
let prewarmTimer = 0;
async function prewarmFace() {
  try {
    const { prewarm } = await (await fetch('/api/avatar-info')).json();
    if (!prewarm || conv.active || document.hidden || bey.ready || bey.starting) return;
    clearTimeout(prewarmTimer);
    bey.prewarm = true;
    prewarmTimer = setTimeout(() => { bey.prewarm = false; if (!conv.active) stopBey(); }, 60000);
    await startFace();
  } catch { /* she connects on click instead */ }
}

// Connect the video in the background (she is already talking); one quiet retry.
function connectFace(retry = true) {
  ui.loading.hidden = false;
  return startFace().then(ok => {
    ui.loading.hidden = true;
    if (ok || bey.disabled || !conv.active) return;
    if (bey.noMinutes) {                               // retrying can't help: tell the customer now
      bey.noMinutes = false;
      note('The live video is unavailable today, so Ayesha will continue by voice.');
      return ok;
    }
    if (retry) setTimeout(() => { if (conv.active && !bey.ready) connectFace(false); }, 8000);
    else note('Live video is unavailable right now, so Ayesha will continue by voice.');
    return ok;
  });
}
const faceActive = () => bey.active;

/* ======================== Audio output ======================== */
// Her voice always plays from this page — with or without the avatar. The
// avatar only moves her lips: it is sent the same audio, and its own sound is
// muted. So the page always knows exactly when she is talking, and her echo
// can be measured (both were unreliable with the avatar's delayed audio).
//
// Lip-sync: the avatar's mouth moves ~0.5-2 s after it is sent the audio. So
// each sentence's voice is held back until the avatar starts it (its
// "playback started" message comes), then played 0.3 s later — the video's
// playback buffer (see hold()).
let playUntil = 0;                 // audioCtx time when queued speech ends
const playing = new Set();
const SYNC = { BUFFER: 0.3, GRACE: 250 };   // video buffer (s); how long past the usual delay to wait for the message (ms)
const sync = { state: 'idle', held: [], since: 0, timer: 0, ended: false, last: null, delays: [] };   // state: idle | waiting | playing
// +150 ms covers a short room echo.
const speaking = () => sync.held.length > 0 || (!!audioCtx && audioCtx.currentTime < playUntil + 0.15);

// pcm: Int16Array, 24 kHz mono
// The sentence she is saying now and when its first sound played (audioCtx
// time), so a false stop can carry on from where she was. base: seconds of
// the sentence skipped when it was resumed part-way.
let clip = null, cut = null;
function play(pcm) {
  if (!pcm.length) return;
  if (bey.active) beyPush(pcm);                      // the avatar moves her lips to it
  if (bey.active && sync.state !== 'playing') return hold(pcm);
  schedule(pcm);
}
function schedule(pcm, at) {
  const ctx = audio();
  const buf = ctx.createBuffer(1, pcm.length, 24000);
  const ch = buf.getChannelData(0);
  for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 32768;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(voiceBus);                              // → speakers
  playUntil = Math.max(playUntil, at ?? ctx.currentTime + 0.05);
  if (clip && clip.gen === speechGen && clip.at == null) clip.at = playUntil;
  src.start(playUntil);
  playUntil += buf.duration;
  playing.add(src);
  src.onended = () => playing.delete(src);
}
// Hold a sentence's voice until the avatar's lips start on it. The avatar says
// so with its "playback started" message (measured: 0.4-1 s after it gets the
// audio), and its video shows SYNC.BUFFER later. Sometimes it sends no message
// for a sentence (e.g. right after an interruption) though it does animate it:
// then its usual delay, learnt from earlier sentences, is used, so the voice is
// still in step instead of waiting and arriving late.
function learnDelay(ms) {
  if (ms > 0 && ms < 3000) { sync.delays.push(ms); if (sync.delays.length > 7) sync.delays.shift(); }
}
const usualDelay = () => {
  const d = [...sync.delays].sort((x, y) => x - y);
  return d.length ? Math.min(2000, d[d.length >> 1]) : 650;
};
function hold(pcm) {
  sync.held.push(pcm);
  if (sync.state === 'waiting') return;
  Object.assign(sync, { state: 'waiting', since: performance.now(), ended: false, guessedSince: 0 });
  sync.timer = setInterval(() => {
    const waited = performance.now() - sync.since;
    // LemonSlice: play her voice the moment the avatar's own sound starts. Its
    // "started" message comes 0.4-0.75 s before that, varying, so a fixed delay
    // after it left lips and voice apart. The message is only the fallback.
    if (bey.provider === 'lemonslice' && bey.meter) {
      if (bey.soundOn > sync.since) { skipLeadingSilence(); return release(0, 'avatar sound', waited); }
      if (bey.startedAt > sync.since && performance.now() - bey.startedAt > 1200) return release(0, 'started, no sound', waited);
      if (waited > 5000) return release(0, 'timeout', waited);
      return;
    }
    if (bey.startedAt > sync.since) {                  // the avatar has started this sentence
      learnDelay(waited);
      return release(SYNC.BUFFER, 'avatar', waited);
    }
    // LemonSlice starts later than the guess made for Beyond Presence (about 1.2 s),
    // so the first words wait for its own message; after that, allow more slack.
    const limit = bey.provider !== 'lemonslice' ? usualDelay() + SYNC.GRACE : sync.delays.length ? usualDelay() + 600 : 5000;
    if (waited > limit) { sync.guessedSince = sync.since; release(Math.max(0, SYNC.BUFFER - SYNC.GRACE / 1000), 'usual delay', waited); }
  }, 20);
}
// The avatar's sound is noticed when the words begin, so any silence at the start
// of our copy has already passed.
function skipLeadingSilence() {
  while (sync.held.length) {
    const i = sync.held[0].findIndex(x => Math.abs(x) > 500);
    if (i >= 0) {
      const start = sync.held[0].slice(Math.max(0, i - 480));             // 20 ms before the words (a copy: the cache stays intact)
      for (let j = 0; j < 240 && j < start.length; j++) start[j] = start[j] * j / 240;   // fade in
      sync.held[0] = start;
      return;
    }
    if (sync.held.length === 1) return;
    sync.held.shift();
  }
}
function release(delay, how, waited) {
  clearInterval(sync.timer);
  sync.last = { how, waitedMs: Math.round(waited) };
  if (bey.waveDue) wave();                            // with the first words of the greeting
  console.debug('[sync] voice released ' + JSON.stringify(sync.last));
  const at = audio().currentTime + delay;
  sync.held.forEach((c, i) => schedule(c, i ? undefined : at));
  sync.held = [];
  sync.state = sync.ended ? 'idle' : 'playing';
}
function sentenceEnded() {                          // the next sentence waits for the avatar again
  if (sync.state === 'waiting') sync.ended = true; else sync.state = 'idle';
}
let speechGen = 0;                 // bumped to cancel anything still being spoken
let cancelSpeech = () => { }, speechCancelled = new Promise(r => { cancelSpeech = r; });
function stopAudio() {
  speechGen++;
  cut = null;
  clearInterval(sync.timer);
  Object.assign(sync, { state: 'idle', held: [], ended: false });
  playing.forEach(s => { try { s.stop(); } catch { } });
  playing.clear();
  playUntil = 0;
  if (voiceBus) {                                    // anything still queued from before can never be heard
    voiceBus.disconnect();
    voiceBus = audioCtx.createGain();
    voiceBus.connect(outGain);
  }
  if (bey.active) beyClear();                        // her lips stop too
  duck(false);
  cancelSpeech();                                   // whoever waits on that sentence carries on now
  speechCancelled = new Promise(r => { cancelSpeech = r; });
}

// Turn her voice down (customer may be starting to speak) or back up.
function duck(on) {
  if (voiceBus) voiceBus.gain.setTargetAtTime(on ? 0.06 : 1, audioCtx.currentTime, 0.03);   // near-silent: the overlap ends sooner
}

let muted = false;
ui.spk.onclick = () => {
  muted = !muted;
  if (outGain) outGain.gain.value = muted ? 0 : 1;
  ui.spk.innerHTML = muted ? ICON.speakerOff : ICON.speaker;
  ui.spk.classList.toggle('off', muted);
};

/* ===================== Ayesha's voice (TTS) ===================== */
// Every sentence is synthesised once by the server in the same fixed voice
// and kept in memory, so repeated sentences play instantly. Standard
// sentences (no personal data) are also saved on the server's disk, so they
// never use Google's voice quota (10 requests/minute per model) again.
// The server only ever sends audio its voice guard has verified as Ayesha's
// voice; when it can't (status 422/503) she stays silent rather than risk another voice.
const voice = new Map();   // text -> { chunks: Int16Array[], done: Promise }

function voiceFor(text, background = false, persist = FIXED.has(text)) {
  if (voice.has(text)) return voice.get(text);
  const entry = { chunks: [], listeners: new Set(), samples: 0, finished: false };
  entry.done = (async () => {
    const r = await fetch('/api/speak', { method: 'POST', body: JSON.stringify({ text, persist, background }) });
    if (!r.ok) throw Object.assign(new Error('voice ' + r.status), { status: r.status, quota: !!(await r.json().catch(() => ({}))).quota });
    const reader = r.body.getReader();
    let carry = null;                                 // odd byte split across network chunks
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      let bytes = value;
      if (carry) { bytes = new Uint8Array(carry.length + value.length); bytes.set(carry); bytes.set(value, carry.length); carry = null; }
      if (bytes.length % 2) { carry = bytes.slice(-1); bytes = bytes.slice(0, -1); }
      const pcm = new Int16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
      entry.chunks.push(pcm);
      entry.samples += pcm.length;
      entry.listeners.forEach(fn => fn(pcm));
    }
    entry.finished = true;
    entry.listeners.forEach(fn => fn(null));          // "no more audio" (wakes anyone waiting)
  })();
  entry.done.catch(() => voice.delete(text));         // allow a retry later
  voice.set(text, entry);
  return entry;
}

// Speak one sentence: plays whatever is already synthesised, then streams the rest.
// A sentence still being generated first waits for a small head start of
// audio, so playback never catches up with generation and stalls mid-word.
const PREBUFFER_SAMPLES = 24000 * 0.8;               // 0.8 s at 24 kHz

function headStart(entry) {
  if (entry.finished || entry.samples >= PREBUFFER_SAMPLES) return Promise.resolve();
  return new Promise(resolve => {
    const check = () => { if (entry.finished || entry.samples >= PREBUFFER_SAMPLES) { entry.listeners.delete(check); resolve(); } };
    entry.listeners.add(check);
    entry.done.catch(() => { entry.listeners.delete(check); resolve(); });
  });
}

async function speakText(text, gen) {
  const out = pcm => { if (pcm && gen === speechGen) play(pcm); };   // silently drop if cancelled
  for (let attempt = 0; attempt < 2; attempt++) {
    const entry = voiceFor(text);
    await headStart(entry);
    if (gen !== speechGen) return;
    clip = { text, entry, gen, at: null, base: 0 };
    entry.chunks.forEach(out);
    entry.listeners.add(out);
    try { return await Promise.race([entry.done, speechCancelled]); }   // interrupted: stop waiting at once
    catch (e) { if (attempt || e.status === 422 || e.quota) throw e; }   // e.g. a background fetch was refused: retry as a live request
    finally { entry.listeners.delete(out); }
  }
}

// Say something: one chat bubble, spoken as ONE clip. Short bits like
// "Thank you." are never voiced alone: a second of speech is too little for
// the voice guard to prove it is Ayesha's voice. A clip made only of
// standard sentences is saved on the server's disk once it passes the check.
const spoken = parts => parts.join(' ');
async function say(...parts) {
  parts = parts.map(p => String(p || '').trim()).filter(Boolean);
  if (!parts.length || conv.hushed) return;           // interrupted: the customer has the floor this turn
  if (bey.ready && !bey.active) faceOn();             // the video is ready: it speaks from this sentence on
  const text = spoken(parts);
  bubble('ay-agent', text);
  voiceFor(text, false, parts.every(p => FIXED.has(p)));
  const gen = speechGen;
  try { await speakText(text, gen); } catch (e) {
    console.warn('[ayesha] voice failed', e);
    if (e.quota && !say.quotaNoted) {                 // say once why she has gone quiet
      say.quotaNoted = true;
      note("Ayesha's voice is unavailable for now: today's limit of the voice service has been used up. She'll carry on in text here.");
    }
  }
  if (gen === speechGen && bey.active) { beyFlush(); sentenceEnded(); }   // end of this sentence for the avatar
}

// Wait until she has finished talking (used before listening again).
const doneSpeaking = () => new Promise(r => { const t = setInterval(() => { if (!speaking()) { clearInterval(t); r(); } }, 60); });

/* ===================== What Ayesha says ===================== */
// Every sentence exists in English and in Roman Urdu (Urdu written in English
// letters: the voice pronounces it correctly and the chat shows the same text).
// She speaks whichever language the customer last spoke in (conv.lang).
const TEXT = {
  en: {
    greeting: "Hello, I'm Ayesha from UBL. I'll fill in this form for you as we talk. You can speak to me in English or Urdu.",
    acks: ['Thank you.', 'Great.', 'Got it.', 'Perfect.'],
    great: 'Great.',
    sure: 'Sure.',
    noProblem: 'No problem.',
    sorryAbout: 'Sorry about that.',
    didntCatch: "Sorry, I didn't catch that.",
    problem: 'Sorry, I had a problem there. Could you say that again?',
    helpHere: "I'm here to help you open your account.",
    whichDetail: 'Which detail would you like to change?',
    noProblemWhichDetail: 'No problem. Which detail would you like to change?',
    noPhoto: "I can't see the photo yet. Please click the highlighted box and choose a photo.",
    tickTerms: 'Please tick the terms and conditions box and press Submit Application when you are ready.',
    checkField: 'Please check the highlighted field on screen.',
    final: 'Everything is filled in. Please review your application, tick the terms and conditions box, and press Submit Application.',
    submitted: 'Your application has been submitted. Thank you for choosing UBL!',
    standby: "No problem, take your time. I'm right here if you'd like any help.",
    resume: "Sure, let's continue from here.",
    standbyHint: "Whenever you'd like my help again, just say help me.",
    askAgain: 'Of course, let me ask that again.',
    review: (section, list) => `Before we move on, let me confirm your ${section.toLowerCase()}: ${list}. Is everything correct?`,
    changeLater: label => `Sure. This form can't go back to an earlier section, so I'll change your ${label.toLowerCase()} on the review page at the end.`,
    ask: label => `Please tell me your ${label.toLowerCase()}.`,
    err: {
      cnic: "Sorry, a CNIC number has 13 digits and I didn't get all of them.",
      tel: 'Sorry, a mobile number should be 11 digits starting with zero three.',
      date: "Sorry, I didn't catch a valid date.",
      email: "Sorry, that doesn't sound like a complete email address.",
      option: "Sorry, that isn't one of the options."
    },
    q: {
      banking: 'Would you like Ameen, which is Islamic Shariah-compliant banking, or Conventional banking?',
      debitcard: 'Which debit card would you like: UBL Silver, UBL Gold, or UBL Platinum?',
      chequebook: 'Would you like a cheque book with this account?',
      branchCity: 'In which city would you like your branch?',
      branchName: 'Which branch would you prefer? You can see the options on screen, for example Gulberg or Model Town.',
      fullName: 'What is your full name, as it appears on your identity card?',
      cnic: 'What is your 13-digit identity card number?',
      cnicIssue: 'When was your identity card issued?',
      cnicExpiry: 'And when does it expire? If it has no expiry date, just say so.',
      dob: 'What is your date of birth?',
      fatherName: "What is your father's or husband's name?",
      motherName: "What is your mother's maiden name?",
      gender: 'What is your gender?',
      marital: 'What is your marital status: single, married, or other?',
      placeOfBirth: 'Where were you born?',
      nationality: 'What is your nationality: Pakistani, dual national, or other?',
      mobile: 'What is your mobile number?',
      email: 'What is your email address?',
      address: 'What is your residential address?',
      city: 'Which city do you live in?',
      idFront: "Please click the highlighted box and upload a clear photo of the front of your identity card. Tell me when you're done.",
      idBack: "Now please upload a photo of the back of your identity card. Tell me when you're done.",
      selfie: "Finally, please take a live selfie using the highlighted box. Tell me when you're done.",
      occupation: 'What is your occupation? For example salaried, self-employed, business owner, freelancer, or student.',
      employer: 'What is the name of your employer or business? You can say skip if it does not apply.',
      purpose: 'What will this account mainly be used for: salary, savings, business, freelance income, remittances, or something else?',
      income: 'Roughly how much money do you expect in this account each month: up to 50 thousand, 50 thousand to 2 lakh, 2 to 5 lakh, or above 5 lakh rupees?',
      kinName: 'Who would you like to nominate as your next of kin? Please tell me their name.',
      kinRelation: 'What is your relationship with them?',
      currency: 'Which currency would you like for the account: Pakistani rupees, US dollars, pounds, or euros?',
      smsAlerts: 'Would you like SMS and email alerts for your transactions?',
      estatement: 'Would you like monthly e-statements by email?',
      source: 'Lastly, how did you hear about UBL?'
    }
  },
  ur: {
    greeting: "Assalam o Alaikum, main Ayesha hoon, UBL se. Main baat karte hue aap ka form bhar doongi. Aap mujh se Urdu ya English mein baat kar sakte hain.",
    acks: ['Shukriya.', 'Bohat acha.', 'Theek hai.', 'Ji, samajh gayi.'],
    great: 'Bohat acha.',
    sure: 'Ji zaroor.',
    noProblem: 'Koi baat nahi.',
    sorryAbout: 'Maazrat chahti hoon.',
    didntCatch: 'Maaf kijiye, main samajh nahi saki.',
    problem: 'Maaf kijiye, kuch masla ho gaya. Kya aap dobara keh sakte hain?',
    helpHere: 'Main aap ka account kholne mein madad ke liye yahan hoon.',
    whichDetail: 'Aap kaun si detail tabdeel karna chahenge?',
    noProblemWhichDetail: 'Koi baat nahi. Aap kaun si detail tabdeel karna chahenge?',
    noPhoto: 'Mujhe abhi tasveer nazar nahi aa rahi. Meharbani kar ke highlighted box par click kar ke tasveer chunein.',
    tickTerms: 'Jab aap tayyar hon, to terms and conditions ka box tick kar ke Submit Application dabayein.',
    checkField: 'Meharbani kar ke screen par highlighted field check kar lein.',
    final: 'Sab kuch bhar gaya hai. Meharbani kar ke apni application dekh lein, terms and conditions ka box tick karein, aur Submit Application dabayein.',
    submitted: 'Aap ki application submit ho gayi hai. UBL chunne ka bohat shukriya!',
    standby: 'Koi baat nahi, aaram se bharein. Agar madad chahiye ho to main yahin hoon.',
    resume: 'Ji zaroor, yahan se aage barhte hain.',
    standbyHint: 'Jab bhi meri madad chahiye ho, bas "madad" keh dijiye.',
    askAgain: 'Ji zaroor, main dobara poochti hoon.',
    review: (section, list) => `Aage barhne se pehle, main aap ki ${section} ki details confirm kar leti hoon: ${list}. Kya sab theek hai?`,
    changeLater: label => `Ji zaroor. Yeh form pichle section mein wapas nahi jata, is liye aap ka ${label} main aakhir mein review page par tabdeel kar doongi.`,
    ask: label => `Meharbani kar ke apna ${label} bata dijiye.`,
    err: {
      cnic: 'Maaf kijiye, CNIC number 13 digits ka hota hai, aur mujhe saare digits nahi mile.',
      tel: 'Maaf kijiye, mobile number 11 digits ka hona chahiye, jo zero teen se shuru ho.',
      date: 'Maaf kijiye, mujhe sahi tareekh samajh nahi aayi.',
      email: 'Maaf kijiye, yeh poora email address nahi lag raha.',
      option: 'Maaf kijiye, yeh options mein se nahi hai.'
    },
    q: {
      banking: 'Aap ko Ameen, yaani Islami Shariah ke mutabiq banking chahiye, ya Conventional banking?',
      debitcard: 'Aap kaun sa debit card lena chahenge: UBL Silver, UBL Gold, ya UBL Platinum?',
      chequebook: 'Kya aap ko is account ke saath cheque book chahiye?',
      branchCity: 'Aap kis shehar mein apni branch chahte hain?',
      branchName: 'Aap kaun si branch pasand karenge? Options screen par hain, jaise Gulberg ya Model Town.',
      fullName: 'Aap ka poora naam kya hai, jaisa aap ke shanakhti card par likha hai?',
      cnic: 'Aap ka 13 digit ka CNIC number kya hai?',
      cnicIssue: 'Aap ka shanakhti card kis tareekh ko issue hua tha?',
      cnicExpiry: 'Aur yeh kab expire hoga? Agar is ki koi expiry date nahi hai, to bata dijiye.',
      dob: 'Aap ki date of birth kya hai?',
      fatherName: 'Aap ke walid ya shohar ka naam kya hai?',
      motherName: 'Aap ki walida ka shaadi se pehle ka naam kya hai?',
      gender: 'Aap ki gender kya hai: male, female, ya other?',
      marital: 'Aap ki marital status kya hai: single, married, ya other?',
      placeOfBirth: 'Aap kahan paida hue thay?',
      nationality: 'Aap ki nationality kya hai: Pakistani, dual national, ya other?',
      mobile: 'Aap ka mobile number kya hai?',
      email: 'Aap ka email address kya hai?',
      address: 'Aap ke ghar ka pata kya hai?',
      city: 'Aap kis shehar mein rehte hain?',
      idFront: 'Meharbani kar ke highlighted box par click karein aur apne shanakhti card ke saamne wale hisse ki saaf tasveer upload karein. Ho jaye to mujhe bata dijiye.',
      idBack: 'Ab apne shanakhti card ki pichli taraf ki tasveer upload karein. Ho jaye to bata dijiye.',
      selfie: 'Aakhir mein, highlighted box se ek live selfie lein. Ho jaye to bata dijiye.',
      occupation: 'Aap kya kaam karte hain? Jaise salaried, self-employed, business owner, freelancer, ya student.',
      employer: 'Aap ke employer ya business ka naam kya hai? Agar yeh laagu nahi hota, to skip keh dein.',
      purpose: 'Yeh account zyada tar kis liye istemal hoga: salary, savings, business, freelance income, remittances, ya kuch aur?',
      income: 'Har mahine is account mein taqreeban kitni raqam aayegi: 50 hazaar tak, 50 hazaar se 2 lakh, 2 se 5 lakh, ya 5 lakh se zyada?',
      kinName: 'Aap kisay apna next of kin nominate karna chahenge? Un ka naam bata dijiye.',
      kinRelation: 'Un se aap ka kya rishta hai?',
      currency: 'Aap ko account kis currency mein chahiye: Pakistani rupay, US dollar, pound, ya euro?',
      smsAlerts: 'Kya aap ko transactions ke liye SMS aur email alerts chahiye?',
      estatement: 'Kya aap ko har mahine email par e-statement chahiye?',
      source: 'Aakhri sawaal: aap ko UBL ke baare mein kahan se pata chala?'
    }
  }
};
const T = () => TEXT[conv.lang] || TEXT.en;           // sentences in the language she is speaking now
// "Thank you." etc. before the next question. Each question always gets the
// same one (chosen from the question's text), so "ack + question" is a fixed
// sentence: generated once, voice-checked, then played from the server's disk.
const ACK = Symbol('ack');
const ack = () => ACK;
const ackFor = (q, t = T()) => { const a = t.acks; let h = 0; for (const c of q) h = (h * 31 + c.charCodeAt(0)) >>> 0; return a[h % a.length]; };
const question = f => T().q[f.key] || T().ask(f.label);

// Read-backs are written by code, so spelling is always quick and exact.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const spellWord = w => w.toUpperCase().replace(/[^A-Z0-9]/g, '').split('').join('-');
const digits = s => s.split('').join(' ');
const DATE_UR = { dob: 'Aap ki date of birth', cnicIssue: 'Aap ke card ki issue date', cnicExpiry: 'Aap ke card ki expiry date' };
const NAME_KEYS = ['fullName', 'fatherName', 'motherName', 'kinName'];   // read back letter by letter
function readBack(p) {
  const ur = conv.lang === 'ur', v = p.display;
  const ok = ur ? 'Kya yeh sahi hai?' : 'Is that correct?';
  switch (p.kind) {
    case 'cnic': {
      const n = `${digits(v.slice(0, 5))}, ${digits(v.slice(5, 12))}, ${v.slice(12)}`;
      return ur ? `Aap ka CNIC number hai ${n}. ${ok}` : `Your CNIC number is ${n}. ${ok}`;
    }
    case 'tel': {
      const d = v.replace(/\D/g, ''), n = `${digits(d.slice(0, 4))}, ${digits(d.slice(4))}`;
      return ur ? `Aap ka mobile number hai ${n}. ${ok}` : `Your mobile number is ${n}. ${ok}`;
    }
    case 'date': {
      if (p.none) return ur ? `Yaani aap ke shanakhti card ki koi expiry date nahi hai. ${ok}` : `So your identity card has no expiry date. ${ok}`;
      const [d, m, y] = v.split('/'), when = `${+d} ${MONTHS[m - 1]} ${y}`;
      return ur ? `${DATE_UR[p.key] || p.label} ${when} hai. ${ok}` : `${p.label} is ${when}. ${ok}`;
    }
    case 'email': {
      const [local, domain = ''] = v.split('@');
      const spoken = `${local.split('.').map(spellWord).join(' dot ')} at ${domain.replace(/\./g, ' dot ')}`;
      return ur ? `Aap ka email hai ${spoken}. ${ok}` : `Your email is ${spoken}. ${ok}`;
    }
    default:
      if (NAME_KEYS.includes(p.key)) {
        const spelled = v.split(/\s+/).map(spellWord).join(', ');
        return ur ? `${v}, spelling ${spelled}. ${ok}` : `${v}, spelled ${spelled}. ${ok}`;
      }
      const name = SHORT[p.key] || p.label;
      return ur ? `Aap ka ${name} maine yeh likha hai: ${v}. ${ok}` : `I have your ${name.toLowerCase()} as: ${v}. ${ok}`;
  }
}

function friendlyError(f, err) {
  const e = T().err;
  return e[f.kind] || (/not an option/.test(err) ? e.option : T().didntCatch);
}

/* ================== Understanding the customer ================== */
const NLU_SCHEMA = {
  type: 'OBJECT',
  properties: {
    intent: { type: 'STRING', enum: ['answer', 'yes', 'no', 'question', 'change', 'back', 'repeat', 'skip', 'done', 'resume', 'other'] },
    values: { type: 'ARRAY', items: { type: 'OBJECT', properties: { key: { type: 'STRING' }, value: { type: 'STRING' } }, required: ['key', 'value'] } },
    target: { type: 'STRING' },
    reply: { type: 'STRING' },
    language: { type: 'STRING', enum: ['en', 'ur', 'neutral'] }
  },
  required: ['intent', 'language']
};
const NLU_SYSTEM = `You interpret what a bank customer just said while Ayesha, UBL's assistant, fills an account opening form with them. The customer speaks English or Urdu (often Roman Urdu, sometimes mixed with English words; the text may also arrive in Hindi/Devanagari script). The customer may make speech-recognition errors; use the screen's options to infer what they meant. Return JSON only.
language: "ur" if the customer is speaking Urdu/Roman Urdu (even mixed with English words, e.g. "mujhe Gold card chahiye"), "en" if speaking English sentences, "neutral" if the answer is only a name, number, date, email or an option word with no language clue (e.g. "Gold", "Lahore", "Zaryab Amin").
Write every reply in the customer's language: English, or Roman Urdu (Urdu in English letters, never Urdu or Hindi script) when language is "ur". Ayesha is female: in Urdu use feminine forms for her ("main madad kar sakti hoon").
intent:
- "answer": they gave value(s) for field(s) on the CURRENT screen. Put them in values with the field key from the screen. Normalise: option fields use the option text exactly as listed; dates DD/MM/YYYY; CNIC 13 digits; mobile 03XXXXXXXXX; email lowercase; names capitalised as spelled. A "no expiry" answer for an expiry date is value "none".
- "yes" / "no": a reply to Ayesha's yes/no question (confirmation, section check, cheque book, alerts...). If they say no AND give a corrected value, use "answer" with the new value.
- "question": they ask something. reply = a short, friendly, factual answer (1-2 full sentences of at least 8 words, no markdown), using the screen info and general banking knowledge. For fees or rates, say they are in UBL's Schedule of Charges. Never ask for PINs, passwords or OTPs.
- "change": they want to change an earlier answer. target = that field's key from EARLIER ANSWERS; values = the new value if they gave it (same key).
- "back": go to the previous question. "repeat": they want the question again or didn't hear. "skip": they want to skip an optional field. "done": they finished an action (e.g. uploaded a photo).
- "resume": they want Ayesha to help again / fill the form for them / continue (e.g. "help me", "can you fill the rest", "let's continue").
- "other": greetings, small talk, unclear speech. reply = one short sentence.
Urdu words to recognise: haan/ji/jee/bilkul/theek/sahi = yes; nahi/nahin/galat = no; madad = help; dobara = again; aage = next.`;

async function understand(text) {
  const s = Web.read();
  const context = conv.mode === 'confirm' ? `Ayesha is waiting for a yes/no: is ${conv.pending.label} "${conv.pending.display}" correct?`
    : conv.mode === 'review' ? 'Ayesha read back the section and asked if everything is correct (yes/no).'
    : conv.mode === 'upload' ? 'Ayesha asked them to upload a photo and say when done.'
    : conv.mode === 'standby' ? 'The customer is filling the form by themselves; Ayesha is standing by until they ask for help.' : '';
  const prompt = [
    `CURRENT SCREEN: ${JSON.stringify({ section: s.section, question: s.title, fields: s.fields.map(promptField) })}`,
    `EARLIER ANSWERS: ${JSON.stringify(answered().map(a => ({ key: a.key, label: a.label })))}`,
    `AYESHA JUST SAID: "${conv.lastSaid}"`,
    context,
    `CUSTOMER SAID: "${text}"`
  ].filter(Boolean).join('\n');
  const r = await fetch('/api/understand', { method: 'POST', body: JSON.stringify({ system: NLU_SYSTEM, prompt, schema: NLU_SCHEMA }) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || 'understand failed');
  return j;
}
const promptField = f => ({ key: f.key, label: f.label, kind: f.kind, required: f.required, value: f.value,
  ...(f.options ? { options: f.options } : {}), ...(f.noneOption ? { note: 'may be "none": ' + f.noneOption } : {}) });

/* ============ What Ayesha knows: only what she has seen ============ */
// She works the page like a person (assets/agent/web-agent.js): she reads the
// screen, and keeps her own notes of every field she has seen and its value,
// for section reviews and "I want to change my …".
const notes = new Map();      // key -> { key, label, value, section, si, n }
const SHORT = {               // short names for answers whose question is a whole sentence
  banking: 'Banking Type', debitcard: 'Debit Card', chequebook: 'Cheque Book', branchCity: 'Branch City',
  branchName: 'Branch Name', idFront: 'ID Card (Front)', idBack: 'ID Card (Back)', selfie: 'Live Selfie',
  smsAlerts: 'SMS & Email Alerts', estatement: 'E-Statements'
};
function remember(s = Web.read()) {
  for (const f of s.fields) {
    const old = notes.get(f.key);
    if (old && old.value !== f.value) conv.reviewed.delete(s.section);    // changed: check this section again
    notes.set(f.key, { key: f.key, label: SHORT[f.key] || f.label, value: f.value, section: s.section, si: s.si, n: s.n });
  }
  return s;
}
const answered = () => [...notes.values()].filter(n => n.value);
const fieldNow = key => Web.read().fields.find(f => f.key === key);

// Checking what the customer said before it goes on screen (Ayesha's own rules).
const TYPED = ['text', 'textarea', 'cnic', 'date', 'tel', 'email'];
const normWords = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function pickOption(options, raw) {
  const v = normWords(raw);
  if (!v) return null;
  return options.find(o => normWords(o) === v) || options.find(o => normWords(o).startsWith(v))
    || options.find(o => normWords(o).includes(v)) || options.find(o => v.includes(normWords(o))) || null;
}
function toDate(raw) {
  const s = String(raw).trim(); let d, m, y, r;
  if ((r = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/))) [, y, m, d] = r;
  else if ((r = s.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4})$/))) [, d, m, y] = r;
  else return null;
  const t = new Date(+y, m - 1, +d);
  if (t.getFullYear() !== +y || t.getMonth() !== m - 1 || t.getDate() !== +d) return null;
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
}
// -> { value (what to type or click), display, none } or { error }
function checkValue(f, raw) {
  const s = String(raw ?? '').trim();
  const ok = (value, extra) => ({ value, display: value, none: false, ...extra });
  switch (f.kind) {
    case 'upload': return { error: `${f.label} must be uploaded by the customer.` };
    case 'card': case 'choice': case 'select': {
      const o = pickOption(f.options, s);
      return o ? ok(o) : { error: `"${s}" is not an option for ${f.label}.` };
    }
    case 'cnic': {
      const d = s.replace(/\D/g, '');
      return d.length === 13 ? ok(d) : { error: `CNIC must be 13 digits; got ${d.length}.` };
    }
    case 'date': {
      if (f.noneOption && /^(none|no expiry|lifetime)$/i.test(s)) return { value: '', display: 'No expiry', none: true };
      const d = toDate(s);
      return d ? ok(d) : { error: `"${s}" is not a valid date.` };
    }
    case 'tel': {
      let d = s.replace(/\D/g, '');
      if (d.startsWith('92')) d = '0' + d.slice(2);
      return /^03\d{9}$/.test(d) ? ok(d.slice(0, 4) + ' ' + d.slice(4)) : { error: `Mobile number must be 11 digits starting with 03.` };
    }
    case 'email': {
      const e = s.replace(/\s+/g, '').toLowerCase();
      return /^[^@]+@[^@]+\.[^@]+$/.test(e) ? ok(e) : { error: `"${s}" is not a valid email address.` };
    }
    default: return s ? ok(s) : { error: `${f.label} cannot be empty.` };
  }
}

// Put a checked value on screen with her cursor: click the option, tick the
// box, or click into the field and type it key by key.
async function fillField(f, c) {
  Web.show();
  const r = c.none ? await Web.tick(f.key)
    : TYPED.includes(f.kind) ? await Web.type(f.key, c.value)
    : await Web.choose(f.key, c.value);
  remember();
  return r;
}

/* ===================== Conversation controller ===================== */
// mode: 'ask' (waiting for the field on screen), 'confirm' (read-back
// yes/no), 'review' (section summary yes/no), 'upload', 'final'.
// mode 'standby': the customer took over and is filling the form by hand.
const conv = {
  active: false, busy: false, mode: 'ask', pending: null, queue: [], skipped: new Set(),
  lastSaid: '', lastQuestion: '',
  reask: null,      // recipe for the open question (see ask())
  lang: 'en',       // "en" or "ur" (Roman Urdu): follows the language the customer speaks
  askedKey: null,   // the field she is currently asking about
  reviewed: new Set(),   // sections the customer has confirmed
  later: [],        // changes to earlier sections, made from the final review page
  turnId: 0,        // bumped when the customer takes over, to drop in-flight replies
  waiting: null     // a message typed while she was busy
};

// Ask an open question. makeQ builds it in the current language, so when she
// re-asks it later (after a side question) it comes out in the language in use then.
function ask(prefix, makeQ) {
  conv.reask = makeQ;
  const q = makeQ();
  return talk(prefix === ACK ? ackFor(q) : prefix, q);
}
const reask = () => (conv.reask ? conv.reask() : conv.lastQuestion);

// Say something. The last part is remembered as the open question, so after
// answering a side question she can re-ask it (without "Great." etc.).
async function talk(...parts) {
  parts = parts.filter(Boolean);
  conv.lastSaid = parts.join(' ');
  if (parts.length) conv.lastQuestion = parts[parts.length - 1];
  await say(...parts);
}

// The first empty field on the screen (optional ones can be skipped).
const nextField = (s = Web.read()) => s.fields.find(f => !f.value && !conv.skipped.has(f.key));

// Ask whatever the screen needs next. When the screen is complete she
// presses its Next button herself; at the end of a section she reviews it first.
async function askNext(prefix = '', reviewed = false) {
  Web.show();                                         // back to guiding: her cursor reappears
  conv.askedKey = null;
  for (let guard = 0; guard < 60; guard++) {          // enough to walk the whole form with Next
    const s = remember();
    if (s.kind === 'submitted') { conv.mode = 'final'; Web.pointAt(null); return ask(prefix, () => T().submitted); }
    if (s.kind === 'intro' || s.kind === 'unknown') {             // "Let's Begin" / "Continue"
      if (!(await Web.next()).moved) return ask(prefix, () => T().checkField);
      continue;
    }
    if (s.kind === 'review') {
      const later = conv.later.shift();                            // changes promised for here
      if (later) return changeField(later.key, later.values);
      conv.mode = 'final'; Web.pointAt(s.terms); return ask(prefix, () => T().final);
    }
    const f = nextField(s);
    if (f) {
      conv.mode = f.kind === 'upload' ? 'upload' : 'ask';
      conv.askedKey = f.key;
      Web.pointAt(f.key);                                          // her cursor goes there as she asks
      return ask(prefix, () => question(f));
    }
    if (s.n === s.total && !reviewed && !conv.reviewed.has(s.section)) {
      conv.mode = 'review';
      const rows = [...notes.values()].filter(n => n.section === s.section).map(n => `${n.label}: ${n.value || '(empty)'}`);
      reviewCard(s.section, rows);
      // Spoken summary: "Debit Card, UBL Silver; …" without branch codes like "- 0233".
      const list = rows.map(r => r.replace(/ - \d+$/, '').replace(': ', ', ')).join('; ');
      return ask(prefix, () => T().review(s.section, list));
    }
    if (s.n === s.total) conv.reviewed.add(s.section);
    reviewed = false;
    if (!(await Web.next()).moved) { conv.mode = 'ask'; return ask(prefix, () => T().checkField); }
  }
  conv.mode = 'ask';                                               // never go quiet if the walk didn't end
  return ask(prefix, () => T().checkField);
}

// Uploads happen by the customer's own click, so carry on once the photo shows.
setInterval(() => {
  if (conv.active && !conv.busy && conv.mode === 'upload' && nextField()?.kind !== 'upload') {
    conv.busy = true;
    askNext(ack()).finally(async () => { await doneSpeaking(); becomeFree(); });
  }
}, 500);

/* ============ The customer filling the form by hand ============ */
// Real clicks/typing inside the form. Ayesha's own clicks and keys are
// untrusted synthetic events, so only the customer's actions are seen here.
// Once they pause:
//  - if they just clicked the answer to her question → carry on guiding;
//  - otherwise (typed themselves, moved to another step…) → stand by, and
//    pick up later from whatever the screen shows when they ask for help.
const manual = { timer: 0, start: null };

function onManualActivity(e) {
  if (!conv.active || !e.isTrusted || Web.isActing() || ['standby', 'upload', 'final'].includes(conv.mode)) return;
  if (!e.target.closest?.('main')) return;
  Web.hide();                                  // the customer is using the page: her cursor gets out of the way
  if (!manual.start) manual.start = { pos: Web.read().id, asked: conv.askedKey, mode: conv.mode, typed: false };
  if (e.type === 'input') manual.start.typed = true;
  clearTimeout(manual.timer);
  manual.timer = setTimeout(manualSettled, 1200);
}
['click', 'input'].forEach(type => document.addEventListener(type, onManualActivity, true));

async function manualSettled() {
  const s = manual.start;
  manual.start = null;
  if (!s || !conv.active || conv.mode === 'standby') return;
  const asked = s.asked && fieldNow(s.asked);
  const answeredHerQuestion = !conv.busy && s.mode === 'ask' && !s.typed && s.pos === Web.read().id && !!asked?.value;
  conv.turnId++;                               // drop any reply still being prepared
  stopAudio();
  sttReset();
  conv.hushed = false;
  conv.busy = true;
  try {
    if (answeredHerQuestion) await askNext(ack());
    else {
      conv.mode = 'standby';
      conv.hinted = false;
      conv.pending = null;
      conv.queue = [];
      conv.askedKey = null;
      Web.hide();
      await talk(T().standby);
    }
  } finally {
    await doneSpeaking();
    becomeFree();
  }
}

// Check and use values for the current screen: options are clicked at once,
// typed fields are queued for a read-back.
// Was this option actually heard? One of its words, or a word that sounds like it,
// is in what the customer said. (Not, e.g., a guess from "UBL, please.")
function optionHeard(option, heard) {
  const said = words(heard || ''), mine = words(option).filter(t => t.length > 2 && t !== 'ubl');
  return !mine.length || mine.some(t => said.includes(t) || said.some(h => soundsLike(h, t)));
}

async function useValues(values, heard) {
  const fields = Web.read().fields, picks = [];
  conv.queue = [];
  for (const { key, value, spelled } of values || []) {
    const f = fields.find(x => x.key === key);
    if (!f) continue;
    // A name said aloud gets its usual Pakistani spelling ("Kureishi" -> "Qureshi");
    // one the customer spelled out letter by letter is kept exactly.
    const c = checkValue(f, NAME_KEYS.includes(key) && !spelled ? commonSpelling(value) : value);
    if (c.error) { Web.pointAt(key); return talk(friendlyError(f, c.error), question(f)); }
    if (TYPED.includes(f.kind)) conv.queue.push({ ...f, raw: c.value, display: c.display, none: c.none });
    // An option the model picked though it wasn't really heard: confirm before clicking it.
    else if (heard && !f.options.includes('Yes') && !optionHeard(c.value, heard)) conv.queue.push({ ...f, raw: c.value, display: c.display, none: false });
    else picks.push([f, c]);
  }
  for (const [f, c] of picks) {
    const r = await fillField(f, c);
    if (r.error) { Web.pointAt(f.key); return talk(T().checkField, question(f)); }
  }
  if (conv.queue.length) return confirmNext();
  if (!picks.length) return talk(T().didntCatch, question(nextField() || { key: '', label: 'answer' }));
  return askNext(ack());
}

async function confirmNext() {
  conv.pending = conv.queue.shift();
  conv.mode = 'confirm';
  Web.pointAt(conv.pending.key);
  const p = conv.pending;
  return ask('', () => readBack(p));
}

// Go to the screen showing a field, the way a person would: the review
// page's "Edit" link for its section, then Back or Next until it is on screen.
// If it can't be reached, return to where the customer was.
async function goTo(note) {
  const here = () => Web.read().fields.some(f => f.key === note.key);
  if (here()) return true;
  const start = Web.read().id;
  if (Web.read().kind === 'review') await Web.edit(note.section);
  for (let i = 0; i < 30 && !here(); i++) {
    const s = Web.read();
    const earlier = note.si < s.si || (note.si === s.si && note.n < s.n) || s.kind === 'review' || s.kind === 'submitted';
    if (!(earlier ? await Web.back() : await Web.next()).moved) break;
  }
  if (here()) return true;
  for (let i = 0; i < 30 && Web.read().id !== start; i++) if (!(await Web.next()).moved) break;
  return false;
}

// This form can't go back from one section to an earlier one (its section
// intro pages have no Back button), so a person — and Ayesha — can only
// change an earlier section from the final review page's "Edit" links.
const reachable = note => {
  const s = Web.read();
  return s.kind === 'review' || s.kind === 'submitted' || note.si < 0 || note.si >= s.si;
};

async function changeField(target, values) {
  const t = String(target || '').toLowerCase();
  const note = notes.get(target) || (t && answered().find(a => a.label.toLowerCase().includes(t)));
  if (!note) return talk(T().whichDetail);
  if (!reachable(note)) {
    conv.later.push({ key: note.key, values });
    return talk(T().changeLater(note.label), reask());
  }
  if (!(await goTo(note))) return talk(T().checkField, reask());
  const v = (values || []).find(x => x.key === note.key);
  if (v) { conv.mode = 'ask'; return useValues([v]); }
  conv.mode = 'ask';
  conv.askedKey = note.key;
  Web.pointAt(note.key);
  return talk(T().sure, question(fieldNow(note.key) || note));
}

async function respond(r, text) {
  // Standing by: only come back when asked; answer questions; stay quiet otherwise.
  if (conv.mode === 'standby') {
    // Anything said to her that isn't an answer or a question ("let's start again",
    // "yes", "go on", "Ayesha") means: help me again. Only "no" and chatter that
    // isn't for her keep her standing by; for chatter she says once how to call her.
    if (r.intent === 'answer' && r.values?.length) { conv.mode = 'ask'; return useValues(r.values, text); }
    if (r.intent === 'question') return talk(r.reply);
    if (r.intent === 'no') return;
    if (r.intent === 'other') { if (conv.hinted) return; conv.hinted = true; return talk(T().standbyHint); }
    return askNext(T().resume);
  }
  const f = nextField();
  // Yes/no questions on screen (cheque book, alerts…) arrive as yes/no.
  if (conv.mode === 'ask' && (r.intent === 'yes' || r.intent === 'no') && f && f.options?.includes('Yes')) {
    return useValues([{ key: f.key, value: r.intent === 'yes' ? 'Yes' : 'No' }]);
  }
  switch (r.intent) {
    case 'question': case 'other':
      return talk(r.reply || T().helpHere, conv.mode === 'final' ? '' : reask());
    case 'repeat': return talk(T().askAgain, reask());
    case 'change': return changeField(r.target, r.values);
    case 'back': conv.mode = 'ask'; await Web.back(); return askNext();
  }
  switch (conv.mode) {
    case 'confirm':
      if (r.intent === 'yes') {
        const p = conv.pending;
        const res = await fillField(p, { value: p.raw, none: p.none });
        conv.pending = null;
        if (res.error) return talk(friendlyError(p, res.error), question(p));
        if (conv.queue.length) return confirmNext();
        return askNext(ack());
      }
      if (r.intent === 'answer' && r.values?.length) return useValues(r.values, text);
      conv.mode = 'ask';
      return talk(T().sorryAbout, question(conv.pending));
    case 'review':
      if (r.intent === 'yes') { conv.mode = 'ask'; return askNext(T().great, true); }
      return talk(T().noProblemWhichDetail);
    case 'upload':
      if (f && f.kind === 'upload') return talk(T().noPhoto);
      return askNext(ack());
    case 'final':
      return talk(T().tickTerms);
    default:
      if (r.intent === 'skip' && f && !f.required) { conv.skipped.add(f.key); return askNext(T().noProblem); }
      if (r.intent === 'answer') return useValues(r.values, text);
      return talk(T().didntCatch, reask());
  }
}

// Clear-cut answers are understood instantly in code (no model call):
// a short yes/no, or exactly one of the options on screen. Anything that
// looks like a question or is ambiguous goes to the model.
const words = s => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean);
function quickUnderstand(text) {
  const w = words(text);
  if (conv.mode === 'standby') {
    if (/\?/.test(text) || w.length > 6) return null;
    if (w.some(t => /^(continue|resume|help|fill|assist|start|again|restart|ayesha|agent|proceed|ahead)$/.test(t))) return { intent: 'resume', language: 'en' };
    if (w.some(t => /^(madad|aage|bharein|bhar|bhariye|shuru|dobara|chalein|chaliye|ayesha)$/.test(t))) return { intent: 'resume', language: 'ur' };
    return null;
  }
  // A name spelled out letter by letter is put together here, not by the model
  // ("No, it's S-A-I-M-A then N-O-O-R"); a lost word break is split to match
  // the name she read back.
  const nameKey = conv.mode === 'confirm' && NAME_KEYS.includes(conv.pending?.key) ? conv.pending.key
    : conv.mode === 'ask' && NAME_KEYS.includes(conv.askedKey) ? conv.askedKey : null;
  const spelled = nameKey && spelledName(text, conv.mode === 'confirm' ? conv.pending.display : '');
  if (spelled) return { intent: 'answer', values: [{ key: nameKey, value: spelled, spelled: true }], language: languageOf(w) };
  if (!w.length || /\?/.test(text) || /^(what|how|why|which|can|could|is|are|do|does|tell|explain|kya|kaise|kyun|kaun|kab|kahan|batayein|bataiye)$/.test(w[0])) return null;
  if (w.length <= 5) {
    if (/^(yes|yeah|yep|yup|sure|correct|right|ok|okay|absolutely|exactly)$/.test(w[0]) && !w.includes('not')) return { intent: 'yes', language: 'en' };
    if (/^(haan|han|haa|ji|jee|jii|bilkul|theek|thik|sahi|acha|achha)$/.test(w[0]) && !w.some(t => /^(nahi|nahin|nai)$/.test(t))) return { intent: 'yes', language: 'ur' };
    if (/^(no|nope|nah|wrong|incorrect)$/.test(w[0]) && w.length <= 2) return { intent: 'no', language: 'en' };
    if (/^(nahi|nahin|nai|galat|ghalat)$/.test(w[0]) && w.length <= 3) return { intent: 'no', language: 'ur' };
  }
  const f = conv.mode === 'ask' ? nextField() : null;
  if (!f || !f.options || f.options.includes('Yes') || w.length > 6) return null;
  const said = new Set(w);
  const keyWords = o => words(o).filter(t => t.length > 2 && t !== 'ubl');
  let hits = f.options.filter(o => keyWords(o).some(t => said.has(t)));
  // Nothing exact: an option that clearly sounds like what was heard ("Kulberg" -> Gulberg).
  if (!hits.length) hits = f.options.filter(o => keyWords(o).some(t => w.some(h => soundsLike(h, t))));
  return hits.length === 1 ? { intent: 'answer', values: [{ key: f.key, value: hits[0] }], language: languageOf(w) } : null;
}

// Language of a short answer from its little words: "mujhe Gold chahiye" is
// Urdu, "I want Gold please" is English, a bare "Gold" is neutral.
const UR_WORDS = /^(mujhe|mujhay|mera|meri|mere|hai|hain|ka|ki|ke|ko|chahiye|chahie|wala|wali|wale|lena|leni|dena|karna|karein|hoon|hun|aap|aapka|yeh|woh|aur|bhi|se|mein|liye|haan|ji|nahi|nahin|theek|bilkul)$/;
const EN_WORDS = /^(i|i'd|want|would|like|the|please|my|is|it|a|an|one|take|choose|prefer|go|with|for|and)$/;
function languageOf(w) {
  const ur = w.filter(t => UR_WORDS.test(t)).length, en = w.filter(t => EN_WORDS.test(t)).length;
  return ur > en ? 'ur' : en > ur ? 'en' : 'neutral';
}

// One customer turn (spoken or typed) → one reply.
async function handle(text) {
  text = clean(text);
  if (!conv.active || !/[a-z0-9]/i.test(text)) return;
  if (conv.busy) { conv.waiting = text; return; }   // typed while she is busy: answer it next
  conv.busy = true;
  const turn = conv.turnId;
  try {
    const r = quickUnderstand(text) || await understand(text);
    if (turn !== conv.turnId) return;            // the customer took over meanwhile
    if (r.language === 'en' || r.language === 'ur') conv.lang = r.language;
    await respond(r, text);
  } catch (e) {
    console.error('[ayesha]', e);
    await say(T().problem);
  } finally {
    await doneSpeaking();
    becomeFree();
  }
}

// She is free to listen again; answer anything typed while she was busy.
function becomeFree() {
  conv.busy = false;
  conv.hushed = false;                         // an interruption only silences the turn it happened in
  const t = conv.waiting;
  conv.waiting = null;
  if (t) handle(t);
}

// Synthesise all fixed sentences in the background so they play instantly.
// Standard sentences: safe to save on disk (no personal data).
const fixedTexts = lang => {
  const t = TEXT[lang];
  return [t.greeting, ...t.acks, t.great, t.sure, t.noProblem, t.sorryAbout, t.didntCatch, t.problem, t.helpHere, t.whichDetail,
    t.noProblemWhichDetail, t.noPhoto, t.tickTerms, t.checkField, t.final, t.submitted, t.standby, t.resume, t.standbyHint, t.askAgain,
    ...Object.values(t.err), ...Object.values(t.q)];
};
const FIXED = new Set([...fixedTexts('en'), ...fixedTexts('ur')]);

// The clips she says most, exactly as say() voices them: each question with
// its acknowledgement, the question alone (first on a screen), and the
// stand-alone sentences.
const commonClips = lang => {
  const t = TEXT[lang], qs = Object.values(t.q);
  return [t.greeting, ...qs.flatMap(q => [spoken([ackFor(q, t), q]), q]), t.standby, t.final, t.submitted, t.problem,
    t.noProblemWhichDetail, t.whichDetail, t.noPhoto, t.tickTerms, t.checkField, spoken([t.great, t.final])];
};

// Warm up the common clips one at a time, as background work: the server only
// spends spare quota on this, so it can never delay a reply. Once saved on
// disk this costs nothing.
async function prefetchVoice() {
  // The language she is speaking first, then the other one.
  for (const t of new Set([...commonClips(conv.lang), ...commonClips(conv.lang === 'en' ? 'ur' : 'en')])) {
    if (!conv.active) return;
    try { await voiceFor(t, true, true).done; } catch { /* busy: fetched live when needed */ }
  }
}

/* ========================= Microphone ========================= */
const mic = { on: false, stream: null, src: null, node: null, workletReady: false };

async function micOn() {
  if (mic.on) return;
  try {
    mic.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch {
    note('Microphone access was blocked. Allow it in the address bar, or type your messages.');
    return;
  }
  // Now that the mic is allowed, the echo-cancelled loop can connect (if it couldn't before).
  if (!echoLoop) await echoCancelledOutput().catch(e => console.warn('[ayesha] echo cancellation loop unavailable, playing directly:', e.message || e));
  if (!mic.workletReady) { await audio().audioWorklet.addModule('assets/agent/mic-worklet.js'); mic.workletReady = true; }
  mic.src = audio().createMediaStreamSource(mic.stream);
  mic.node = new AudioWorkletNode(audio(), 'mic-capture');
  // 16 kHz PCM chunks. While she talks, only an interruption is listened for
  // (her own echo is ignored); otherwise every word is heard — also while she
  // is thinking or using the form: it is answered as soon as she is free.
  mic.node.port.onmessage = ({ data }) => {
    if (!conv.active) return;
    const pcm = new Int16Array(data.pcm);
    // Her last words reach the mic a little after she "finishes" (audio output
    // delay + room echo — measured, see learnEcho), so the echo-aware
    // listening lasts that much longer.
    sampleHer();
    if (speaking()) barge.until = performance.now() + echoTailMs();
    const herTurn = speaking() || performance.now() < barge.until;
    if (herTurn && barge.state !== 'won') return bargeFeed(pcm);
    if (!herTurn && barge.state !== 'off') barge.state = 'off';
    stt.splitter.feed(pcm);
  };
  mic.src.connect(mic.node);
  mic.on = true;
  ui.mic.classList.add('on');
  ui.mic.innerHTML = ICON.mic;
}

function micOff() {
  if (!mic.on) return;
  mic.stream.getTracks().forEach(t => t.stop());
  try { mic.src.disconnect(); mic.node.disconnect(); } catch { }
  mic.on = false;
  ui.mic.classList.remove('on');
  ui.mic.innerHTML = ICON.micOff;
}

/* =================== Interrupting her (barge-in) =================== */
// The customer may talk while Ayesha is speaking. Her own voice also reaches
// the mic from the speakers, so while she talks the mic only counts as the
// customer when it is clearly louder than her expected echo:
//   expected echo = (how loud she is in the speakers right now) × (how much
//   of it this room/mic picks up — learnt while she talks and they don't).
// - ~0.12 s of such voice that is a human voice (periodic at a voice pitch,
//   which a cough, clap, tap or click is not): she stops talking at once and
//   listens; what they say is their next turn, exactly as if she had finished;
// - if no words follow after all (her echo, a sound), she asks her question again.
// In 40 ms mic chunks: START loud chunks in a row, VOICED of them at a voice pitch.
const BARGE = { START: 3, VOICED: 2 };
// While her echo is still being learnt, or Chrome isn't cancelling it (her voice
// plays straight to the speakers), her own voice can look like the customer's:
// then ~0.2 s of voice is needed instead of ~0.12 s.
const BARGE_STRICT = { START: 5, VOICED: 4 };
let ECHO_MARGIN = 1.6;                                   // the customer must be this much louder than her expected echo
const LAGS = 20;                                          // echo delays considered: up to 0.8 s
const barge = {
  state: 'off',       // 'off' (not listening for it), 'idle' (listening for it), 'won' (she stopped)
  until: 0,           // her echo can still arrive until then (performance.now ms)
  coupling: 1,        // echo picked up per unit of her output level. Until it is measured (in her
                      // first seconds — the greeting), assume her echo is as loud as she is.
  lag: 3, learnt: 0,  // how many 40 ms chunks her echo lags behind her voice (learnt), and from how much speech
  her: [],            // her output level for each recent mic chunk, newest last
  stats: { m: 0, mm: 0, h: new Array(LAGS).fill(0), hh: new Array(LAGS).fill(0), mh: new Array(LAGS).fill(0) },
  run: 0, voiced: 0, pre: [],
  held: []            // their first words (the audio just before she stopped)
};
const levelOf = pcm => { let e = 0; for (const x of pcm) e += x * x; return Math.sqrt(e / pcm.length) / 32768; };
const meterBuf = new Float32Array(1024);
// Her loudness in the speakers, sampled once per mic chunk (kept in step with the mic).
function sampleHer() {
  let now = 0;
  if (outMeter && !muted) { outMeter.getFloatTimeDomainData(meterBuf); let e = 0; for (const x of meterBuf) e += x * x; now = Math.sqrt(e / meterBuf.length); }
  barge.her.push(now); if (barge.her.length > LAGS + 2) barge.her.shift();
}
// Her level `lag` chunks ago (±1). Until the delay is learnt, the loudest of
// the whole window is assumed: cautious, so her echo can't pass as the customer.
function herAt(lag) {
  const h = barge.her, at = i => h[h.length - 1 - i] || 0;
  if (barge.learnt < 50) return Math.max(0, ...h);
  return Math.max(at(lag - 1), at(lag), at(lag + 1));
}
// Learn the echo: its delay is the lag at which her voice and the mic rise
// and fall together (correlation of the two loudness curves); its strength
// is the slope of mic loudness against her loudness at that delay. The
// customer's voice has nothing to do with hers, so it can't bias either.
function learnEcho(micLevel) {
  const h = barge.her, st = barge.stats, k = 0.03, ema = (a, x) => a + k * (x - a);
  st.m = ema(st.m, micLevel); st.mm = ema(st.mm, micLevel * micLevel);
  let best = -2, bestL = barge.lag;
  for (let L = 0; L < LAGS; L++) {
    const x = h[h.length - 1 - L] || 0;
    st.h[L] = ema(st.h[L], x); st.hh[L] = ema(st.hh[L], x * x); st.mh[L] = ema(st.mh[L], micLevel * x);
    const corr = (st.mh[L] - st.m * st.h[L]) / Math.sqrt(Math.max(1e-12, (st.hh[L] - st.h[L] ** 2) * (st.mm - st.m ** 2)));
    if (corr > best) { best = corr; bestL = L; }
  }
  barge.lag = bestL;
  barge.learnt++;
  if (barge.learnt >= 50) {                               // strength = slope of mic level against her level
    const L = barge.lag, slope = (st.mh[L] - st.m * st.h[L]) / Math.max(1e-9, st.hh[L] - st.h[L] ** 2);
    barge.coupling = Math.min(2, Math.max(0.05, slope));
  }
}
// How long after she stops her echo may still arrive.
const echoTailMs = () => (barge.learnt < 50 ? LAGS * 40 : (barge.lag + 3) * 40) + 250;

// Is this mic chunk a voice: periodic at a human pitch (80-400 Hz)? Vowels are;
// a cough, clap, tap, click, fan or hum is not. Low rumble is filtered out first
// (pre-emphasis), or a hum would look periodic. Tested: all 55 test sentences
// and 30 real speakers trigger (median 0.12 s); noise, taps, claps, hum don't.
function voicedChunk(pcm) {
  const n = pcm.length;
  const x = new Float32Array(n); let energy = 0;
  for (let i = 1; i < n; i++) { x[i] = pcm[i] - 0.95 * pcm[i - 1]; energy += x[i] * x[i]; }
  if (energy <= 0) return false;
  for (let lag = 40; lag <= 200; lag += 2) {
    let c = 0; for (let i = 1; i + lag < n; i++) c += x[i] * x[i + lag];
    if (c / energy > 0.45) return true;
  }
  return false;
}

function bargeFeed(pcm) {
  const micLevel = levelOf(pcm), her = herAt(barge.lag);
  const loud = micLevel > Math.max(0.02, barge.coupling * her * ECHO_MARGIN + 0.005);
  if (barge.state === 'off') {
    Object.assign(barge, { state: 'idle', run: 0, voiced: 0, pre: [] });
    // A phrase still open as she starts (their last words, or stray room sound)
    // is closed and sent now — never left hanging, where later audio would be
    // stitched onto it. Noise in it is thrown out by the voicing check.
    if (stt.splitter.speaking) { console.debug('[barge] closing the open phrase as she starts'); stt.splitter.close(); }
  }
  if (!loud && Math.max(...barge.her) > 0.01) learnEcho(micLevel);   // only her echo now: learn its delay and strength
  barge.pre.push(pcm); if (barge.pre.length > 10) barge.pre.shift();
  if (loud) { barge.run++; if (voicedChunk(pcm)) barge.voiced++; }
  else { barge.run = 0; barge.voiced = 0; }
  const need = barge.learnt < 50 || !echoLoop ? BARGE_STRICT : BARGE;
  if (barge.run >= need.START && barge.voiced >= need.VOICED) {   // a person is talking over her: stop now
    console.debug('[barge] interrupted ' + JSON.stringify({ mic: +micLevel.toFixed(3), her: +her.toFixed(3), coupling: +barge.coupling.toFixed(2), lagMs: barge.lag * 40, learnt: barge.learnt }));
    conv.overlap = { said: conv.lastSaid, stopped: false };   // to recognise her own words if the mic caught them
    barge.held = barge.pre;                               // keep their first words
    barge.pre = [];
    interrupted();
  }
}

// Pass the held-back audio on to the phrase detector (it is the customer).
function hand() {
  stt.splitter.reset();                                   // a fresh phrase: never glued onto older audio
  barge.held.forEach(f => stt.splitter.feed(f));
  barge.held = [];
}

// The customer has the floor: she stops mid-sentence and says nothing more this turn.
function interrupted() {
  barge.state = 'won';
  if (speaking()) stopForCustomer();                      // first: silence her (and her lips) this instant
  hand();
}
function stopForCustomer() {
  conv.hushed = true;
  if (conv.overlap) conv.overlap.stopped = true;
  const c = clip && clip.gen === speechGen && clip.at != null
    ? { entry: clip.entry, text: clip.text, offset: Math.max(0, audioCtx.currentTime - clip.at) + clip.base } : null;
  stopAudio();
  cut = c;                                                // to carry on from here if it was a false alarm
  [...ui.chat.querySelectorAll('.ay-agent')].pop()?.classList.add('ay-cut');
}

// Did the mic just catch her own sentence (echo) rather than the customer?
// Echo is a stretch of her sentence, 3+ words in a row; answers often repeat
// one or two of her words ("UBL Gold", "Conventional banking"), which is fine.
function herOwnWords(text) {
  const mine = words(conv.overlap?.said || ''), w = words(text);
  let longest = 0;
  for (let i = 0; i < w.length; i++) for (let j = 0; j < mine.length; j++) {
    let k = 0;
    while (i + k < w.length && j + k < mine.length && w[i + k] === mine[j + k]) k++;
    longest = Math.max(longest, k);
  }
  return longest >= 3 && longest >= 0.7 * w.length;
}

/* ===================== Transcriber (hearing) ===================== */
// Gemini 3.5 Transcribe (transcriber/gemini, via /api/transcribe)
// writes each spoken phrase in English or Roman Urdu. The mic is cut into
// phrases at pauses here; once every phrase is back and the customer is
// still quiet, their words become one customer turn.
const PHRASE_FRAME = 640;                     // mic-worklet chunks: 40 ms at 16 kHz
const stt = { live: false, pending: 0, gen: 0, commitTimer: 0, chain: Promise.resolve(), warned: false };

// How long a pause ends a phrase. Numbers, dates and emails are often said in
// groups with pauses, so wait longer there; names ("Zaryab … Amin") a little.
function endSilence() {
  const f = conv.mode === 'ask' ? nextField() : null;
  if (f && ['cnic', 'tel', 'date', 'email', 'textarea'].includes(f.kind)) return 1.2;
  if (f && f.kind === 'text') return 0.9;
  return 0.7;
}

// Speech starts when the mic is clearly louder than the background (tracked
// while quiet) and ends after endSilence() of quiet, or at 25 s.
stt.splitter = (() => {
  let noise = 0.003, pre = [], buf = [], talking = false, quiet = 0;
  const reset = () => { pre = []; buf = []; talking = false; quiet = 0; };
  return {
    get speaking() { return talking; },
    reset,
    close() { for (let i = 0; i < 40 && talking; i++) this.feed(new Int16Array(PHRASE_FRAME)); },   // end the phrase now
    feed(pcm) {
      let e = 0; for (const s of pcm) e += s * s;
      const rms = Math.sqrt(e / pcm.length) / 32768;
      const loud = rms > Math.max(0.012, noise * 3.5);
      if (!talking) {
        noise = 0.95 * noise + 0.05 * Math.min(rms, 0.05);
        pre.push(pcm); if (pre.length > 8) pre.shift();          // keep 0.3 s before speech began
        if (loud) { talking = true; buf = [...pre]; quiet = 0; clearTimeout(stt.commitTimer); }
        return;
      }
      buf.push(pcm);
      quiet = loud ? 0 : quiet + 1;
      const secs = buf.length * PHRASE_FRAME / 16000, pause = quiet * PHRASE_FRAME / 16000;
      if (pause < endSilence() && secs < 25) return;
      const phrase = buf;
      reset();
      if (secs - pause >= 0.3) sendPhrase(phrase); else maybeCommit();   // a cough or click: ignore
    }
  };
})();

// Words the transcriber should spell our way: the options on screen (e.g. branch
// names). Only these: Gemini writes "UBL" and "CNIC" right by itself, and a fixed
// word list pulls similar-sounding speech towards it ("shanakhti card" -> "CNIC").
function sttVocab() {
  const f = conv.mode === 'ask' ? nextField() : null;
  const opts = (f?.options || []).map(o => o.replace(/^UBL (Ameen )?| - \d+$/g, '').replace(/,/g, ''));
  return [...new Set(opts)].slice(0, 24).join(', ');
}

// Transcribe one phrase; phrases are sent one at a time, in order.
function sendPhrase(chunks) {
  console.debug('[stt] phrase', { secs: +(chunks.length * 0.04).toFixed(2), barge: barge.state, herSpeaking: speaking(), echoWindow: performance.now() < barge.until });
  const pcm = new Int16Array(chunks.reduce((n, c) => n + c.length, 0));
  let o = 0;
  for (const c of chunks) { pcm.set(c, o); o += c.length; }
  const gen = stt.gen, vocab = sttVocab();
  stt.pending++;
  said.onInterim('…');
  stt.chain = stt.chain.then(async () => {
    let text = '';
    try {
      const r = await fetch('/api/transcribe?vocab=' + encodeURIComponent(vocab), { method: 'POST', body: pcm.buffer });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'transcribe ' + r.status);
      text = /[a-z0-9]/i.test(j.text || '') ? j.text : '';   // "!" or "..." alone is not something said
    } catch (e) {
      console.warn('[ayesha] transcribe failed:', e.message);
      if (!stt.warned) { stt.warned = true; note("I couldn't hear that: speech recognition isn't responding. You can type your answer."); }
    }
    stt.pending--;
    if (gen !== stt.gen) return;                  // reset meanwhile (customer took over, panel closed)
    if (text) said.onFinal(text);
    said.onInterim(stt.pending ? '…' : '');
    maybeCommit();
  });
}

// End the customer's turn once nothing is being transcribed and they are quiet.
function maybeCommit() {
  clearTimeout(stt.commitTimer);
  if (stt.pending || stt.splitter.speaking) return;
  stt.commitTimer = setTimeout(commitUtterance, 150);
}

function commitUtterance() {
  const text = said.text();
  said.reset();
  const o = conv.overlap;
  conv.overlap = null;
  if (!text) { if (o?.stopped) askAgainAfterFalseStop(); return; }
  if (o && herOwnWords(text)) {                         // the mic caught her own voice, not the customer
    console.info('[ayesha] ignored her own echo:', text);
    [...ui.chat.querySelectorAll('.ay-user')].pop()?.remove();
    if (o.stopped && !conv.busy) {                      // she stopped for nothing: ask again
      conv.busy = true;
      carryOn().finally(async () => { await doneSpeaking(); becomeFree(); });
    }
    return;
  }
  if (speaking()) { console.debug('[barge] interrupted (by its words)'); stopForCustomer(); }   // a short reply over her voice
  handle(text);
}

// She stopped for a voice, but no words came of it (a sound, or her own echo
// slipped through): carry on by asking her question again, never leave silence.
function askAgainAfterFalseStop() {
  console.info('[ayesha] stopped, but no words followed: asking again');
  const turn = conv.turnId;
  const go = (tries = 0) => {
    if (!conv.active || turn !== conv.turnId || stt.pending || stt.splitter.speaking || said.text()) return;   // they are talking now
    if (conv.busy || speaking()) return tries < 30 ? setTimeout(() => go(tries + 1), 100) : undefined;
    conv.busy = true;
    carryOn().finally(async () => { await doneSpeaking(); becomeFree(); });
  };
  go();
}

// After a false stop she carries on with the same sentence from the start of
// the word she was on (the last short pause in her audio before that point),
// instead of starting the question again. If she can't, she asks again.
async function carryOn() {
  const c = cut;
  cut = null;
  if (!c || !c.entry.samples) return talk(reask());
  const SR = 24000, F = 480;                              // 20 ms frames
  const flat = new Int16Array(c.entry.chunks.reduce((n, p) => n + p.length, 0));
  c.entry.chunks.reduce((o, p) => (flat.set(p, o), o + p.length), 0);
  const heard = Math.floor(c.offset * SR);
  if (c.entry.finished && heard >= flat.length - 0.4 * SR) return;   // she had already said it all
  const target = Math.max(0, heard - Math.floor(0.15 * SR));         // what really reached their ears
  let start = Math.max(0, heard - Math.floor(0.6 * SR)), quiet = 0;
  for (let i = Math.floor(target / F) * F; i >= 0 && i >= target - 1.5 * SR; i -= F) {
    let e = 0;
    for (let j = i; j < i + F && j < flat.length; j++) e += flat[j] * flat[j];
    if (Math.sqrt(e / F) / 32768 < 0.015) { if (++quiet >= 3) { start = i + 2 * F; break; } } else quiet = 0;
    if (i === 0) start = 0;
  }
  const rest = flat.slice(start);
  for (let i = 0; i < 240 && i < rest.length; i++) rest[i] = Math.round(rest[i] * i / 240);   // fade in: no click
  console.info(`[ayesha] false stop: carrying on from ${(start / SR).toFixed(2)} s of ${(flat.length / SR).toFixed(2)} s`);
  [...ui.chat.querySelectorAll('.ay-agent')].pop()?.classList.remove('ay-cut');
  const gen = speechGen;
  clip = { text: c.text, entry: c.entry, gen, at: null, base: start / SR };
  if (rest.length) play(rest);
  if (!c.entry.finished) {                                // still arriving: play the rest as it comes
    const out = pcm => { if (pcm && gen === speechGen) play(pcm); };
    c.entry.listeners.add(out);
    try { await Promise.race([c.entry.done, speechCancelled]); } catch { } finally { c.entry.listeners.delete(out); }
  }
  if (gen === speechGen && typeof bey !== 'undefined' && bey.active) { beyFlush(); sentenceEnded(); }
}

// Is the transcriber up? (start.command starts it; loading takes ~10 s.)
async function sttStart() {
  stt.gen++;
  stt.warned = false;
  for (let told = false; conv.active;) {
    try { stt.live = (await (await fetch('/api/stt-status')).json()).up; } catch { stt.live = false; }
    if (stt.live) return;
    if (!told) { told = true; note('Speech recognition is still starting (or not running). You can type meanwhile.'); }
    await new Promise(r => setTimeout(r, 3000));
  }
}

// Forget anything heard that hasn't become a turn yet.
function sttReset() {
  stt.gen++;
  clearTimeout(stt.commitTimer);
  stt.splitter.reset();
  said.reset();
}

function sttStop() {
  sttReset();
  stt.live = false;
}

/* ========================= Status chip ========================= */
setInterval(() => {
  if (!conv.active) return;
  const talking = speaking();
  ui.stage.classList.toggle('speaking', talking);
  if (talking) setStatus('speaking', 'Speaking…');
  else if (conv.busy) setStatus('connecting', 'Thinking…');
  else if (stt.pending) setStatus('connecting', 'Transcribing…');
  else if (!stt.live) setStatus('connecting', 'Starting speech recognition…');
  else if (conv.mode === 'standby') setStatus('idle', 'Standing by — say "help me"');
  else setStatus(mic.on ? 'listening' : 'idle', mic.on ? 'Listening…' : 'Mic off — tap the mic or type');
}, 150);

/* ======================= Panel controls ======================= */
async function openPanel() {
  document.body.classList.add('ay-open');
  ui.launcher.classList.add('hidden');
  if (conv.active) return;
  conv.active = true;
  clearTimeout(prewarmTimer);
  bey.prewarm = false;
  conv.busy = true;                       // don't listen during the greeting
  setStatus('connecting', 'Connecting…');
  const ctx = audio();                    // create/resume audio inside the click (browser rule)
  if (ctx.state !== 'running') ctx.resume().catch(() => { });
  Web.show();                             // her cursor appears and presses "Let's Begin"
  const begun = Web.read().kind === 'intro' ? Web.next() : null;
  // Wait for the video (up to 20 s) so she greets you on camera; if it is slower,
  // she starts by voice and the video takes over once it has joined.
  await Promise.race([connectFace(), new Promise(r => setTimeout(r, 20000))]);   // LemonSlice can take longer to join
  bey.waveDue = bey.ready;                 // wave only if she greets on camera
  prefetchVoice();
  sttStart();
  await micOn();
  await begun;
  try { await askNext(T().greeting); } finally { await doneSpeaking(); becomeFree(); }
}

function closePanel() {
  conv.active = false;
  conv.busy = false;
  conv.waiting = null;
  sttStop();
  stopAudio();
  stopBey();                              // end the realistic-face session right away (saves minutes)
  micOff();
  Web.hide();
  setStatus('idle', 'Offline');
  document.body.classList.remove('ay-open');
  ui.launcher.classList.remove('hidden');
  note('Conversation ended.');
}

function sendText(text) {
  bubble('ay-user', text);
  handle(text);
}

prewarmFace();
// An unused or closed session is gone: connect again as the pointer nears her card.
ui.launcher.addEventListener('pointerenter', prewarmFace);
$('ayOpen').onclick = openPanel;
$('ayQuickMic').onclick = openPanel;
$('ayEnd').onclick = closePanel;
ui.mic.onclick = () => (mic.on ? micOff() : micOn());
$('ayForm').onsubmit = e => {
  e.preventDefault();
  const t = ui.text.value.trim();
  ui.text.value = '';
  if (t) sendText(t);
};

// Typing in the launcher card opens the panel and sends the message.
const quick = $('ayQuickText');
$('ayQuick').onsubmit = async e => {
  e.preventDefault();
  const t = quick.value.trim();
  quick.value = '';
  await openPanel();
  if (t) sendText(t);
};
quick.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('ayQuick').requestSubmit(); }
});



