// Look and feel shared by all three survey apps: raised buttons, the ferry that shows progress, and the token after each save.
// Decoration only. If this file is missing or fails, the survey works the same. No library, no network, transform/opacity only.
(() => {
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

/* The token: one water metro token per survey, stamped with today's number */
#cheer{position:fixed;inset:0;z-index:40;pointer-events:none;display:grid;place-content:center;justify-items:center;perspective:700px;animation:cheerOut .35s ease-in 3.2s forwards}
#cheer .tok{position:relative;width:132px;height:132px;transform-style:preserve-3d;transform:rotateX(12deg) rotateY(-14deg);animation:drop 1.15s cubic-bezier(.2,.75,.3,1)}
#cheer .tok>*{position:absolute;inset:0;border-radius:50%}
#cheer .edge{background:#8a5a12}
#cheer .face{display:grid;place-content:center;text-align:center;color:#4a2c00;background:radial-gradient(circle at 34% 28%,#fff3c4,#f5c542 46%,#d8982a);border:7px double #a86f16;backface-visibility:hidden}
#cheer .face strong{font-size:50px;line-height:1;font-weight:800}
#cheer .face span{font-size:15px;font-weight:700}
#cheer.big .face{background:radial-gradient(circle at 34% 28%,#fff,#a9ecff 46%,#1f9fc4);border-color:#0a5f7f;color:#06384c}
#cheer.big .edge{background:#0a5f7f}
#cheer .rip{width:190px;height:190px;margin:-112px 0 -62px;transform:rotateX(76deg);border-radius:50%;border:5px solid var(--acc);opacity:0;animation:rip 1s ease-out .62s}
#cheer p{margin:0;max-width:min(320px,86vw);padding:12px 20px;border-radius:18px;background:#fff;color:#10252f;text-align:center;box-shadow:0 12px 34px #0a2a3a55;font-size:16px;line-height:1.35;animation:say .4s ease-out .45s backwards}
#cheer p strong{display:block;font-size:23px;font-weight:800;color:#0a5f7f;overflow-wrap:anywhere}
#cheer p small{display:block;font-size:14px;color:#4b626d}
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
    if (!m) return;
    f.style.setProperty('--p', Math.min(1, m[1] / (+m[2] || 1)).toFixed(3));
    f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
  };
  if (prog) { new MutationObserver(move).observe(prog, { childList: true, characterData: true, subtree: true }); move(); }

  const LINES = ['Shabash', 'Great work', 'Well done', 'Bahut badhiya', 'Excellent', 'Keep it up'];
  // One surveyor's surveys of one day, from this phone's queue (it always keeps the newest 100).
  const mine = (saved, who, date) => saved.filter(r => r.rec.date === date && String(r.rec.surveyor_name || '').trim() === who);
  const nth = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  // "3 today" pill, always in view. The app calls this whenever its own counts change.
  window.showToday = saved => {
    try {
      let p = document.getElementById('today');
      if (!p) { p = document.createElement('span'); p.id = 'today'; p.className = 'pill'; document.getElementById('stat').before(p); }
      const d = new Date(), z = x => String(x).padStart(2, '0');
      const who = String(JSON.parse(localStorage.getItem('gwm_person') || '""') || '').trim();
      p.textContent = mine(saved, who, `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`).length + ' today';
    } catch (e) { /* decoration only */ }
  };
  // Called after a survey is safely stored on the phone. rec = that record, saved = this phone's queue.
  window.cheer = (rec, saved) => {
    try {
      const who = String(rec.surveyor_name || '').trim(), day = mine(saved, who, rec.date), n = Math.max(1, day.length);
      const kinds = {};
      day.forEach(r => { kinds[r.rec.mode] = (kinds[r.rec.mode] || 0) + 1; });
      const big = n % 10 === 0;
      document.getElementById('cheer')?.remove();
      const c = document.createElement('div');
      c.id = 'cheer';
      c.setAttribute('aria-hidden', 'true'); // the status line announces the save
      if (big) c.className = 'big';
      const edge = Array.from({ length: 7 }, (_, i) => `<div class="edge" style="transform:translateZ(${i - 7}px)"></div>`).join('');
      c.innerHTML = `<div class="tok">${edge}<div class="face" style="transform:translateZ(1px)"><strong>${n}</strong><span>today</span></div><div class="face" style="transform:rotateY(180deg) translateZ(8px)"><strong>✓</strong></div></div><div class="rip"></div><p><strong></strong><span></span><small></small></p>`;
      c.querySelector('p strong').textContent = LINES[n % LINES.length] + (who ? ', ' + who.slice(0, 28) : '') + '!';
      c.querySelector('p span').textContent = `This is your ${nth(n)} survey today.`;
      if (Object.keys(kinds).length > 1) c.querySelector('p small').textContent = Object.entries(kinds).map(([k, v]) => `${k} ${v}`).join(', ');
      document.body.appendChild(c);
      navigator.vibrate?.(60);
      setTimeout(() => c.remove(), 3600);
    } catch (e) { /* decoration must never disturb a save */ }
  };
  if (typeof counts === 'function') counts(); // fills the pill now that this file has loaded
})();
