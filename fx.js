// Look and feel shared by all three survey apps: raised buttons, the ferry that shows progress, and the token after each save.
// Decoration only. If this file is missing or fails, the survey works the same. No library, no network, transform/opacity only.
(() => {
  const FAST = 180000; // a survey quicker than 3 minutes is questioned
  const css = document.createElement('style');
  css.textContent = `
/* Raised controls: they sink when pressed, so a tap is felt even in sunlight */
.btn{box-shadow:0 3px 0 var(--line)}
.btn.pri{box-shadow:0 5px 0 color-mix(in srgb,var(--sel) 62%,#000)}
.btn:active,.btn.pri:active{transform:translateY(3px);box-shadow:0 1px 0 var(--line)}
.modes button,.opts label{box-shadow:0 3px 0 var(--line)}
.modes button:active,.opts label:active{transform:translateY(2px);box-shadow:0 1px 0 var(--line)}
.modes button[aria-pressed=true],.opts label:has(input:checked){transform:translateY(2px);box-shadow:inset 0 3px 5px #0005}

/* Ferry on the bottom edge: crosses from one ghat to the other as questions are answered */
#ferry{position:fixed;left:0;right:0;bottom:0;height:40px;z-index:4;pointer-events:none;overflow:hidden;background:linear-gradient(#0000,var(--bg) 45%)}
#ferry i{position:absolute;left:0;width:200%;bottom:0;height:12px;background:var(--sel);opacity:.9;
 -webkit-mask:radial-gradient(12px 9px at 50% 0,#0000 98%,#000) 0 0/24px 12px;mask:radial-gradient(12px 9px at 50% 0,#0000 98%,#000) 0 0/24px 12px}
#ferry b{position:absolute;left:0;bottom:5px;width:100%;transform:translateX(calc((100% - 46px)*var(--p,0)));transition:transform .7s cubic-bezier(.3,.8,.4,1)}
#ferry svg{display:block;width:46px;height:23px}
#ferry.go b svg{animation:bob .7s ease-in-out}
@keyframes bob{30%{transform:translateY(-3px) rotate(-4deg)}65%{transform:translateY(1px) rotate(2deg)}}
main{padding-bottom:84px}

/* River console: dark header with a water grid running to the horizon. The form below stays light, to be read in sunlight */
.top{position:relative;overflow:hidden;background:linear-gradient(var(--sky,#05303f),var(--hz,#0c6f8a) 46%,#0a5f7f 46%)!important;border-bottom:3px solid #35d6e8}
.top::before{content:"";position:absolute;left:-50%;right:-50%;top:46%;height:170px;transform-origin:50% 0;transform:perspective(170px) rotateX(62deg);opacity:.55;
 background:repeating-linear-gradient(90deg,#35d6e8 0 1px,#0000 1px 44px),repeating-linear-gradient(#35d6e8 0 1px,#0000 1px 26px);animation:flow 5s ease-out}
.top h1,.top p{position:relative;text-shadow:0 1px 6px #04202c}
.top h1{background:none!important;color:#fff!important;-webkit-text-fill-color:#fff;padding-right:58px} /* room for the sun */
.top p{color:#c9eef5!important}
/* Sun or moon, placed by the clock; the sky colours follow it */
.top::after{content:"";position:absolute;right:24px;top:var(--sunY,12px);width:30px;height:30px;border-radius:50%;background:var(--sun,#ffd166);box-shadow:0 0 22px var(--sun,#ffd166)}
@keyframes flow{from{background-position:0 0,0 -260px}}
@media(max-width:600px){.modes{position:static!important}} /* it used to cover half of a small screen while scrolling */

/* An answered question lights its edge; a finished section turns over like a station sign */
.q{transition:box-shadow .25s}
.q.lit{box-shadow:-10px 0 0 -6px #14b8a6}
section.sec>h2{backface-visibility:hidden}
section.sec.done>h2{background:#0b7a6f!important}
section.sec.done>h2::after{content:"✓";float:right;font-weight:800}
section.sec.flip>h2{animation:flip .6s ease-out}
@keyframes flip{from{transform:perspective(500px) rotateX(-180deg)}}
#say{position:absolute;bottom:33px;left:0;max-width:210px;padding:6px 12px;border-radius:14px 14px 14px 3px;background:#04202c;color:#fff;font-size:14px;font-weight:600;animation:say .3s ease-out}
#ferry.talk{height:84px}
/* Still water: no ferry beside the questions that ask for an opinion about it */
body.still #ferry{display:none}

/* Transitions: a new survey type turns in like a page, a fresh form rises, a follow-up question unfolds where it appears */
#f.turn{animation:turn .42s cubic-bezier(.2,.8,.3,1)}
#f.rise,#dlg[open]{animation:rise .45s cubic-bezier(.2,.8,.3,1)}
.q.new{transform-origin:50% 0;animation:unfold .4s cubic-bezier(.2,.8,.3,1)}
@keyframes turn{from{opacity:.1;transform:perspective(900px) translateX(60px) rotateY(-24deg)}}
@keyframes rise{from{opacity:.1;transform:translateY(46px)}}
@keyframes unfold{from{opacity:0;transform:perspective(700px) rotateX(-65deg)}}

/* GPS radar: the sweep and the ring show how sharp the location really is */
.radar{display:inline-block;flex:none;width:1.25em;height:1.25em;border-radius:50%;background:radial-gradient(circle,var(--c) 0 16%,#0000 17%),repeating-radial-gradient(circle,#0000 0 28%,#35d6e8aa 29% 32%),#04202c;position:relative;overflow:hidden;vertical-align:-.25em}
.radar::after{content:"";position:absolute;inset:0;background:conic-gradient(#35d6e8 0,#0000 90deg);opacity:.75;animation:sweep 1.6s linear 2}
@keyframes sweep{to{transform:rotate(-360deg)}}
button.pill{font:inherit;font-weight:600;min-height:34px;cursor:pointer}
.sheet{max-width:360px;text-align:center;background:#fff;color:#10252f}
.sheet .in{padding:18px;display:grid;gap:12px;justify-items:center}
.sheet h3{font-size:22px;font-weight:800;color:#0a5f7f}
.sheet p{margin:0;font-size:16px;line-height:1.4}
.sheet .radar{width:170px;height:170px}
.sheet .btn{width:100%;min-height:48px}
.sheet svg{width:100%;max-height:56vh}
.sheet[open] .trip{animation:trip 1.4s ease-out}
@keyframes trip{from{stroke-dashoffset:var(--len)}}

/* Boarding pass: a thank-you to turn round and show the respondent */
#pass{background:#f5a623;color:#10252f;border-color:#a86f16}
#cheer button{pointer-events:auto;margin-top:12px;width:100%}
#bpass{max-width:380px;background:#0000;box-shadow:none;border:0;overflow:visible;perspective:1100px}
#bpass .top2,#bpass .stub{background:#fff;color:#10252f;text-align:center}
#bpass .top2{border-radius:20px 20px 0 0;overflow:hidden;animation:passIn .6s cubic-bezier(.2,.8,.3,1)}
#bpass .head{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:14px 18px;background:#0a5f7f;color:#fff;font-weight:800;font-size:19px}
#bpass .river{position:relative;height:74px;background:linear-gradient(#e4f7fc 56%,#1f9fc4 56%);overflow:hidden}
#bpass .river svg{position:absolute;left:0;top:19px;width:52px;animation:cross 3.2s .5s cubic-bezier(.4,0,.4,1) both}
#bpass[dir=rtl] .river{transform:scaleX(-1)}
#bpass .way{display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:16px 18px 4px}
#bpass .way small{display:block;font-size:14px;color:#4b626d}
#bpass .way b{font-size:20px;line-height:1.2;overflow-wrap:anywhere}
#bpass .thanks{padding:12px 20px 18px;margin:0;font-size:19px;line-height:1.5}
#bpass .stub{border-radius:0 0 20px 20px;border-top:3px dashed #9fb8c2;padding:12px 18px 18px;display:grid;gap:12px;transform-origin:50% 0;animation:stub .7s .4s cubic-bezier(.2,.8,.3,1) backwards}
#bpass .stub small{font-size:14px;color:#4b626d}
#bpass .langs{display:flex;gap:8px;justify-content:center;flex-wrap:wrap}
#bpass .langs button{min-height:44px;padding:6px 14px;border-radius:22px;border:1.5px solid #0a5f7f;background:#fff;color:#0a5f7f;font:inherit;font-weight:600}
#bpass .langs [aria-pressed=true]{background:#0a5f7f;color:#fff}
@keyframes passIn{from{opacity:0;transform:translateY(60px) rotateX(-35deg)}}
@keyframes stub{from{transform:rotateX(-92deg)}}
@keyframes cross{from{transform:translateX(12px)}to{transform:translateX(min(300px,calc(100vw - 100px)))}}

/* Too fast: a speedboat races across, and the surveyor decides */
#fast{background:#fff;color:#10252f;max-width:340px;text-align:center;overflow:hidden}
#fast .sea{position:relative;height:104px;background:linear-gradient(#04202c,#0a5f7f);overflow:hidden}
#fast .sea svg{position:absolute;left:50%;bottom:20px;width:104px;margin-left:-52px;animation:race 1.1s cubic-bezier(.15,.8,.3,1)}
#fast .sea::after{content:"";position:absolute;left:0;right:0;bottom:0;height:24px;background:repeating-linear-gradient(90deg,#35d6e8 0 26px,#0000 26px 40px) 0 0/100% 3px no-repeat,#0a4a63;animation:wake 1.1s ease-out}
#fast .in{padding:16px 18px 18px;display:grid;gap:10px}
#fast h3{font-size:22px;font-weight:800;color:#0a5f7f}
#fast p{margin:0;font-size:16px;line-height:1.4}
#fast .btn{min-height:50px}
@keyframes race{from{transform:translateX(-300px) rotate(-14deg)}70%{transform:translateX(14px) rotate(-7deg)}}
@keyframes wake{from{background-position:240px 0,0 0}}

/* The token: one water metro token per survey, stamped with today's number */
#cheer{position:fixed;inset:0;z-index:40;pointer-events:none;display:grid;place-content:center;justify-items:center;perspective:700px;animation:cheerOut .35s ease-in 4.6s forwards}
#cheer .tok{position:relative;width:132px;height:132px;transform-style:preserve-3d;transform:rotateX(12deg) rotateY(-14deg);animation:drop 1.15s cubic-bezier(.2,.75,.3,1)}
#cheer .tok>*{position:absolute;inset:0;border-radius:50%}
#cheer .edge{background:#8a5a12}
#cheer.quick .face{background:radial-gradient(circle at 34% 28%,#fff,#cfd8dc 46%,#90a4ae);border-color:#607d8b;color:#263238}
#cheer.quick .edge{background:#607d8b}
#cheer .face{display:grid;place-content:center;text-align:center;color:#4a2c00;background:radial-gradient(circle at 34% 28%,#fff3c4,#f5c542 46%,#d8982a);border:7px double #a86f16;backface-visibility:hidden}
#cheer .face strong{font-size:50px;line-height:1;font-weight:800}
#cheer .face span{font-size:15px;font-weight:700}
#cheer.big .face{background:radial-gradient(circle at 34% 28%,#fff,#a9ecff 46%,#1f9fc4);border-color:#0a5f7f;color:#06384c}
#cheer.big .edge{background:#0a5f7f}
#cheer .rip{width:190px;height:190px;margin:-112px 0 -62px;transform:rotateX(76deg);border-radius:50%;border:5px solid var(--acc);opacity:0;animation:rip 1s ease-out .62s}
#cheer p{margin:0;max-width:min(320px,86vw);padding:12px 20px;border-radius:18px;background:#fff;color:#10252f;text-align:center;box-shadow:0 12px 34px #0a2a3a55;font-size:16px;line-height:1.35;animation:say .4s ease-out .45s backwards}
#cheer p strong{display:block;font-size:23px;font-weight:800;color:#0a5f7f;overflow-wrap:anywhere}
#cheer p small{display:block;font-size:14px;color:#4b626d}
#cheer p em{display:block;margin-top:8px;padding-top:8px;border-top:2px dotted #35b6cc;font-style:normal;font-weight:700;color:#0b7a6f}
@keyframes drop{0%{transform:translateY(-70vh) rotateX(50deg) rotateY(-900deg)}62%{transform:translateY(10px) rotateX(20deg) rotateY(-150deg)}100%{transform:rotateX(12deg) rotateY(-14deg)}}
@keyframes rip{0%{transform:rotateX(76deg) scale(.4);opacity:.8}100%{transform:rotateX(76deg) scale(1.7);opacity:0}}
@keyframes say{from{opacity:0;transform:translateY(14px)}}
@keyframes cheerOut{to{opacity:0}}
@media (prefers-reduced-motion:reduce){#ferry b{transition:none}}
@media print{#ferry,#cheer{display:none}}`;
  document.head.appendChild(css);

  const f = document.createElement('div');
  f.id = 'ferry';
  f.setAttribute('aria-hidden', 'true'); // the "Answered x / y" pill already says this in words
  f.innerHTML = '<b><svg viewBox="0 0 46 23"><path d="M2 13h42l-6 9H9z" fill="#0a5f7f"/><path d="M11 6h21l4 7H11z" fill="#fff" stroke="#0a5f7f" stroke-width="1.5"/><path d="M15 8.5h4v3h-4zm7 0h4v3h-4z" fill="#1f9fc4"/><path d="M26 1h5v5h-5z" fill="#f5a623"/></svg></b><i></i>';
  document.body.appendChild(f);
  const prog = document.getElementById('prog');
  const move = () => {
    const m = /(\d+) \/ (\d+)/.exec(prog.textContent);
    if (!m) { f.style.setProperty('--p', 0); document.getElementById('say')?.remove(); return; } // stopped at the screening
    f.style.setProperty('--p', Math.min(1, m[1] / (+m[2] || 1)).toFixed(3));
    f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
  };
  const say = line => {
    if (document.body.classList.contains('still')) return;
    document.getElementById('say')?.remove();
    const s = document.createElement('div');
    s.id = 'say'; s.textContent = line; s.style.left = Math.min((+f.style.getPropertyValue('--p') || 0) * 100, 40) + '%';
    f.appendChild(s); f.classList.add('talk');
    setTimeout(() => { if (s.isConnected) { s.remove(); f.classList.remove('talk'); } }, 2400);
  };
  // The ferry's captain speaks twice per form: half way and near the end.
  let last = 0;
  const talk = () => {
    const p = +f.style.getPropertyValue('--p') || 0;
    const line = last < .5 && p >= .5 && p < .9 ? 'Half way across!' : last < .9 && p >= .9 ? 'Ghat in sight!' : '';
    last = p;
    if (line) say(line);
  };
  // Questions about the ferry must look the same whatever the answer: a green section after Yes but not after No would steer people.
  const OPINION = /shift|water metro|ferry|hop.on|cruise/i;
  const opinion = sec => OPINION.test(sec.querySelector('h2')?.textContent || '');
  let waiting = 0;
  const still = () => {
    waiting = 0;
    document.body.classList.toggle('still', [...document.querySelectorAll('section.sec')].some(sec => {
      if (sec.hidden || !opinion(sec)) return false;
      const r = sec.getBoundingClientRect();
      return r.top < innerHeight && r.bottom > 0;
    }));
  };
  addEventListener('scroll', () => { waiting = waiting || requestAnimationFrame(still); }, { passive: true });
  // Looks at the questions on screen: which have an answer, and which sections are complete.
  const light = () => document.querySelectorAll('section.sec').forEach(sec => {
    let all = !sec.hidden, n = 0;
    sec.querySelectorAll('.q').forEach(q => {
      if (q.hidden) return;
      n++;
      const on = !!q.querySelector('input:checked') || [...q.querySelectorAll('input:not([type=radio]):not([type=checkbox]),select,textarea')].some(e => e.value.trim());
      q.classList.toggle('lit', on);
      all = all && on;
    });
    const done = all && n > 0 && !opinion(sec) && document.getElementById('stop')?.hidden !== false; // a No in the screening is not a finished section
    if (done && !sec.classList.contains('done') && sec.contains(document.activeElement)) sec.classList.add('flip');
    if (!done) sec.classList.remove('flip');
    sec.classList.toggle('done', done);
  });
  const step = () => { try { still(); move(); talk(); light(); } catch (e) { /* decoration only */ } };
  if (prog) { new MutationObserver(step).observe(prog, { childList: true, characterData: true, subtree: true }); step(); }

  const person = () => { try { return String(JSON.parse(localStorage.getItem('gwm_person') || '""') || '').trim(); } catch (e) { return ''; } };
  try {
    const h = new Date().getHours() + new Date().getMinutes() / 60, top = document.querySelector('.top').style;
    const [sky, hz, sun] = h >= 5 && h < 8 ? ['#1d2b53', '#a84a3f', '#ffb36b'] : h >= 8 && h < 16 ? ['#05303f', '#0c6f8a', '#ffd166'] : h >= 16 && h < 19 ? ['#2a1b45', '#9c3f4f', '#ff9a5c'] : ['#020b14', '#0a4a63', '#dfe9f2'];
    top.setProperty('--sky', sky); top.setProperty('--hz', hz); top.setProperty('--sun', sun);
    top.setProperty('--sunY', (h >= 5 && h < 19 ? 12 + 34 * Math.abs(h - 12) / 7 : 14).toFixed(0) + 'px');
    // A greeting once per visit, as soon as the surveyor is logged in
    const gate = document.getElementById('gate');
    const greet = () => { if (!gate.hidden || !person()) return false; say(`Good ${h < 12 && h >= 4 ? 'morning' : h < 17 && h >= 12 ? 'afternoon' : 'evening'}, ${person().slice(0, 18)}!`); return true; };
    if (!greet()) { const o = new MutationObserver(() => { if (greet()) o.disconnect(); }); o.observe(gate, { attributes: true, attributeFilter: ['hidden'] }); }
    const form = document.getElementById('f');
    const play = (el, c) => { el.classList.remove(c); void el.offsetWidth; el.classList.add(c); el.addEventListener('animationend', e => { if (e.target === el) el.classList.remove(c); }, { once: true }); };
    window.playForm = c => play(form, c);
    document.getElementById('modes').addEventListener('click', e => { if (e.target.closest('button[data-m]')) play(form, 'turn'); });
    // A question that was hidden and now applies unfolds in place, so it is not missed
    new MutationObserver(list => list.forEach(m => { if (m.oldValue !== null && !m.target.hidden && m.target.classList.contains('q')) play(m.target, 'new'); }))
      .observe(form, { subtree: true, attributes: true, attributeFilter: ['hidden'], attributeOldValue: true });
  } catch (e) { /* decoration only */ }

  // The day's voyage: every STOP careful surveys the ferry reaches the next terminal of this city (the app's own list).
  const STOP = 3, STOPS = window.STOPS || [];
  const quickOne = r => Date.parse(r.end_time) - Date.parse(r.start_time) < FAST;
  const voyage = careful => {
    if (!STOPS.length) return '';
    const at = i => STOPS[i % STOPS.length], left = STOP - careful % STOP;
    return careful && left === STOP ? `You have reached ${at(careful / STOP - 1)}!` : `Next stop ${at(Math.floor(careful / STOP))}: ${left} careful survey${left > 1 ? 's' : ''} away.`;
  };

  const LINES = ['Shabash', 'Great work', 'Well done', 'Bahut badhiya', 'Excellent', 'Keep it up'];
  // One surveyor's surveys of one day, from this phone's queue (it always keeps the newest 100).
  const mine = (saved, who, date) => saved.filter(r => r.rec.date === date && String(r.rec.surveyor_name || '').trim() === who);
  const nth = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  const pill = id => {
    const p = document.createElement('button');
    p.type = 'button'; p.id = id; p.className = 'pill';
    document.getElementById('stat').before(p);
    return p;
  };
  const sheet = (title, inner) => {
    const d = document.createElement('dialog');
    d.className = 'sheet';
    d.setAttribute('aria-label', title);
    d.innerHTML = `<div class="in"><h3>${title}</h3>${inner}<button class="btn pri" type="button">Close</button></div>`;
    const shut = () => { if (d.close) d.close(); d.remove(); };
    d.querySelector('.btn').addEventListener('click', shut);
    d.addEventListener('close', () => d.remove());
    document.body.appendChild(d);
    if (d.showModal) d.showModal(); else d.setAttribute('open', '');
    return d;
  };

  // GPS in words. Called by the app on every reading.
  const HOW = 'Android: Settings, Apps, Chrome, Permissions, Location, then turn on "Use precise location". iPhone: Settings, Privacy &amp; Security, Location Services, Safari Websites, Precise Location.';
  const gpsWords = g => g.status !== 'ok' ? ['#f97316', 'GPS off', 'The phone has not given a location yet. Turn on GPS and stand in the open.']
    : Date.now() - Date.parse(g.t) > 120000 ? ['#ff9a5c', 'GPS old', 'No new signal for a while. Step into the open. Saving also tries for a fresh reading.']
    : g.acc <= 20 ? ['#22e39a', 'GPS sharp', 'The survey will be pinned to the right spot.']
      : g.acc <= 100 ? ['#ffd166', 'GPS fair', 'Good enough. Away from walls and trees it gets sharper.']
        : g.acc < 1000 ? ['#ff9a5c', 'GPS weak', 'Step into the open for a few seconds before you save.']
          : ['#ff5d5d', 'Approximate only', 'The phone is hiding the exact spot. ' + HOW];
  let gps = null;
  window.showGps = g => {
    try {
      gps = g;
      let p = document.getElementById('gps');
      if (!p) {
        p = pill('gps');
        p.innerHTML = '<i class="radar"></i> <span></span>';
        p.addEventListener('click', () => {
          const [c, t, why] = gpsWords(gps);
          sheet(t, `<i class="radar" style="--c:${c}"></i><p><strong>${gps.status === 'ok' ? 'Right to within ' + Math.round(gps.acc) + ' m' : 'No location yet'}</strong></p><p>${why}</p>`);
        });
      }
      const [c, t] = gpsWords(g);
      p.firstChild.style.setProperty('--c', c);
      const words = g.status === 'ok' ? `${t} ±${Math.round(g.acc)} m` : t;
      if (p.lastChild.textContent !== words) p.lastChild.textContent = words;
    } catch (e) { /* decoration only */ }
  };

  // Tap "3 today": the day's river, with the terminals reached and the ferry where it is now.
  let queue = [];
  const river = () => {
    const d = new Date(), z = x => String(x).padStart(2, '0');
    const day = mine(queue, person(), `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`);
    const careful = day.filter(r => !quickOne(r.rec)).length, done = Math.floor(careful / STOP), from = Math.max(0, done - 2), n = 6;
    const y = i => 34 + i * 62, x = i => (i % 2 ? 104 : 36);
    let path = `M70 4 C70 20 ${x(0)} 14 ${x(0)} ${y(0)}`;
    for (let i = 1; i < n; i++) path += ` C${x(i - 1)} ${y(i - 1) + 34} ${x(i)} ${y(i) - 34} ${x(i)} ${y(i)}`;
    const s = sheet("Today's river", `<svg viewBox="0 0 320 ${y(n - 1) + 26}" role="img" aria-label="${careful} careful surveys today"><path d="${path}" fill="none" stroke="#bfe3ee" stroke-width="22" stroke-linecap="round"/><path class="trip" d="${path}" fill="none" stroke="#1f9fc4" stroke-width="10" stroke-linecap="round"/>${Array.from({ length: n }, (_, i) => `<g><circle cx="${x(i)}" cy="${y(i)}" r="11" fill="${from + i < done ? '#f5c542' : '#fff'}" stroke="${from + i < done ? '#a86f16' : '#0a5f7f'}" stroke-width="3"/><text x="138" y="${y(i) + 6}" font-size="17" font-weight="${from + i < done ? 800 : 600}" fill="#10252f"></text></g>`).join('')}<g class="boat"><path d="M-17 0h34l-6 10h-22z" fill="#0a5f7f"/><path d="M-10-8h17l4 8h-21z" fill="#fff" stroke="#0a5f7f" stroke-width="1.5"/></g></svg><p></p>`);
    s.querySelectorAll('text').forEach((t, i) => { t.textContent = STOPS.length ? STOPS[(from + i) % STOPS.length] : ''; });
    const line = s.querySelector('.trip'), total = line.getTotalLength();
    // length along the river at each terminal, found by walking the path
    const at = i => { let l = 0; while (l < total && line.getPointAtLength(l).y < y(i)) l += 2; return l; };
    const k = careful / STOP - from, a = k < 1 ? 0 : at(Math.floor(k) - 1), here = a + (at(Math.floor(k)) - a) * (k % 1), pt = line.getPointAtLength(here);
    line.style.setProperty('--len', here); line.style.strokeDasharray = `${here} ${total + 9}`;
    s.querySelector('.boat').setAttribute('transform', `translate(${pt.x} ${pt.y})`);
    s.querySelector('p').textContent = `${day.length} surveys today, ${careful} of them careful. ${voyage(careful)}`;
  };

  // Thank-you card for the respondent. It shows only the two terminals, never an address or an answer, is kept nowhere,
  // and can no longer be opened two minutes after the save, so the next respondent does not see it.
  const PASS = {
    as: { name: 'অসমীয়া', head: "ব'ৰ্ডিং পাছ", from: "ক'ৰ পৰা", to: "ক'লৈ", thanks: "সময় দিয়াৰ বাবে ধন্যবাদ। আপোনাৰ উত্তৰে ৱাটাৰ মেট্ৰ'ৰ পৰিকল্পনাত সহায় কৰিব।", note: 'এইখন ধন্যবাদ কাৰ্ড, টিকট নহয়।' },
    bn: { name: 'বাংলা', head: 'বোর্ডিং পাস', from: 'কোথা থেকে', to: 'কোথায়', thanks: 'সময় দেওয়ার জন্য ধন্যবাদ। আপনার উত্তর ওয়াটার মেট্রোর পরিকল্পনায় সাহায্য করবে।', note: 'এটি ধন্যবাদ কার্ড, টিকিট নয়।' },
    ur: { name: 'اردو', rtl: 1, head: 'بورڈنگ پاس', from: 'کہاں سے', to: 'کہاں تک', thanks: 'وقت دینے کا شکریہ۔ آپ کے جوابات واٹر میٹرو کی منصوبہ بندی میں مدد کریں گے۔', note: 'یہ شکریہ کارڈ ہے، ٹکٹ نہیں۔' },
    hi: { name: 'हिन्दी', head: 'बोर्डिंग पास', from: 'कहाँ से', to: 'कहाँ तक', thanks: 'समय देने के लिए धन्यवाद। आपके जवाब वॉटर मेट्रो की योजना बनाने में मदद करेंगे।', note: 'यह धन्यवाद कार्ड है, टिकट नहीं।' },
    en: { name: 'English', head: 'Boarding pass', from: 'From', to: 'To', thanks: 'Thank you for your time. Your answers will help plan the water metro.', note: 'This is a thank-you card, not a ticket.' },
  };
  const LOCAL = /\/kolkata\//.test(location.pathname) ? 'bn' : /\/srinagar\//.test(location.pathname) ? 'ur' : 'as';
  let passFor = null, passTimer = 0;
  const dropPass = () => { passFor = null; clearTimeout(passTimer); document.getElementById('pass')?.remove(); document.getElementById('bpass')?.close?.(); };
  const offerPass = rec => {
    dropPass();
    passFor = [rec.s1_question18_term_o || '', rec.s1_question19_term_d || ''];
    const p = pill('pass');
    p.textContent = 'Boarding pass';
    p.addEventListener('click', showPass);
    passTimer = setTimeout(dropPass, 120000);
  };
  const showPass = () => {
    if (!passFor || document.getElementById('bpass')) return;
    document.getElementById('cheer')?.remove();
    const [a, b] = passFor, d = document.createElement('dialog');
    d.id = 'bpass';
    d.innerHTML = `<div class="top2"><div class="head"><span></span><i class="radar" style="--c:#ffd166"></i></div><div class="river" aria-hidden="true"><svg viewBox="0 0 46 23"><path d="M2 13h42l-6 9H9z" fill="#0a5f7f"/><path d="M11 6h21l4 7H11z" fill="#fff" stroke="#0a5f7f" stroke-width="1.5"/><path d="M26 1h5v5h-5z" fill="#f5a623"/></svg></div><div class="way"${a && b && a !== b ? '' : ' hidden style="display:none"'}><div><small></small><b></b></div><div><small></small><b></b></div></div><p class="thanks"></p></div><div class="stub"><small></small><div class="langs">${[LOCAL, 'hi', 'en'].map(l => `<button type="button" data-l="${l}">${PASS[l].name}</button>`).join('')}</div><button class="btn pri" type="button">Close</button></div>`;
    const put = l => {
      const t = PASS[l], q = s => d.querySelector(s);
      d.dir = t.rtl ? 'rtl' : 'ltr'; d.lang = l; d.setAttribute('aria-label', t.head);
      q('.head span').textContent = t.head; q('.thanks').textContent = t.thanks; q('.stub small').textContent = t.note;
      const w = d.querySelectorAll('.way small'), n = d.querySelectorAll('.way b');
      w[0].textContent = t.from; w[1].textContent = t.to; n[0].textContent = a; n[1].textContent = b;
      d.querySelectorAll('[data-l]').forEach(x => x.setAttribute('aria-pressed', x.dataset.l === l));
    };
    put(LOCAL);
    d.addEventListener('click', e => { const x = e.target.closest('button'); if (!x) return; if (x.dataset.l) put(x.dataset.l); else if (d.close) d.close(); else d.remove(); });
    d.addEventListener('close', () => d.remove());
    document.body.appendChild(d);
    if (d.showModal) d.showModal(); else d.setAttribute('open', '');
  };

  // "3 today" pill, always in view. The app calls this whenever its own counts change.
  window.showToday = saved => {
    try {
      let p = document.getElementById('today');
      if (!p) { p = pill('today'); p.addEventListener('click', () => { try { river(); } catch (e) { /* decoration only */ } }); }
      queue = saved;
      const d = new Date(), z = x => String(x).padStart(2, '0');
      const who = person();
      p.textContent = mine(saved, who, `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`).length + ' today';
    } catch (e) { /* decoration only */ }
  };
  // Asked just before saving. Resolves true to save, false to go back. The limit itself is never shown, so nobody waits it out.
  window.tooFast = start => new Promise(done => {
    try {
      const ms = Date.now() - Date.parse(start);
      if (!(ms >= 0 && ms < FAST)) return done(true);
      const s = Math.round(ms / 1000), took = (s >= 60 ? Math.floor(s / 60) + ' min ' : '') + (s % 60) + ' sec';
      const d = document.createElement('dialog');
      if (!d.showModal) return done(confirm(`Speedboat alert! This survey took only ${took}. Did the respondent hear every question? OK = save it, Cancel = go back and check.`));
      d.id = 'fast';
      d.setAttribute('aria-labelledby', 'fastT');
      d.innerHTML = '<div class="sea" aria-hidden="true"><svg viewBox="0 0 104 46"><path d="M4 26h92L82 42H22z" fill="#f5a623"/><path d="M34 26l12-14h20l10 14z" fill="#e8fbff"/><path d="M0 34h14M2 40h18" stroke="#35d6e8" stroke-width="3" stroke-linecap="round"/></svg></div><div class="in"><h3 id="fastT">Speedboat alert!</h3><p></p><button class="btn pri" type="button" value="">Go back and check</button><button class="btn" type="button" value="1">All asked, save it</button></div>';
      d.querySelector('p').textContent = `This survey took only ${took}. Did the respondent hear every question?`;
      d.addEventListener('click', e => { const b = e.target.closest('button'); if (b) d.close(b.value); });
      d.addEventListener('close', () => { d.remove(); done(d.returnValue === '1'); }); // Back or Esc = go back
      document.body.appendChild(d);
      d.showModal();
    } catch (e) { done(true); } // never stands in the way of a save
  });

  // Called after a survey is safely stored on the phone. rec = that record, saved = this phone's queue.
  window.cheer = (rec, saved) => {
    try {
      const who = String(rec.surveyor_name || '').trim(), day = mine(saved, who, rec.date), n = Math.max(1, day.length);
      const kinds = {};
      day.forEach(r => { kinds[r.rec.mode] = (kinds[r.rec.mode] || 0) + 1; });
      const quick = quickOne(rec), trip = quick ? '' : voyage(day.filter(r => !quickOne(r.rec)).length), big = n % 10 === 0 || trip.startsWith('You');
      document.getElementById('cheer')?.remove();
      document.getElementById('say')?.remove(); f.classList.remove('talk');
      const c = document.createElement('div');
      c.id = 'cheer';
      c.setAttribute('aria-hidden', 'true'); // the status line announces the save
      if (quick || big) c.className = quick ? 'quick' : 'big';
      const edge = Array.from({ length: 7 }, (_, i) => `<div class="edge" style="transform:translateZ(${i - 7}px)"></div>`).join('');
      c.innerHTML = `<div class="tok">${edge}<div class="face" style="transform:translateZ(1px)"><strong>${n}</strong><span>today</span></div><div class="face" style="transform:rotateY(180deg) translateZ(8px)"><strong>✓</strong></div></div><div class="rip"></div><p><strong></strong><span></span><small></small><em></em></p>`;
      c.querySelector('p strong').textContent = (quick ? 'Saved' : LINES[n % LINES.length]) + (who ? ', ' + who.slice(0, 28) : '') + (quick ? '.' : '!');
      c.querySelector('p span').textContent = `This is your ${nth(n)} survey today.` + (quick ? ' Take the next one slow and steady for a gold token.' : '');
      if (Object.keys(kinds).length > 1) c.querySelector('p small').textContent = Object.entries(kinds).map(([k, v]) => `${k} ${v}`).join(', ');
      offerPass(rec);
      const see = document.createElement('button');
      see.type = 'button'; see.className = 'btn pri'; see.textContent = 'Show boarding pass'; see.tabIndex = -1; // the pill does the same for keyboards
      see.addEventListener('click', showPass);
      c.querySelector('p').after(see);
      if (trip) c.querySelector('em').textContent = trip; else c.querySelector('em').remove();
      document.body.appendChild(c);
      window.playForm?.('rise');
      navigator.vibrate?.(60);
      setTimeout(() => c.remove(), 5000);
    } catch (e) { /* decoration must never disturb a save */ }
  };
  // Both may have run before this file loaded, so ask once more to fill the pills
  if (typeof counts === 'function') counts();
  if (typeof geoPill === 'function') geoPill();
})();
