(function () {
  'use strict';
  const $ = (id) => document.getElementById(id), T = window.Tahliye, BANT = [60, 125, 250, 500, 1250, 2500, 5000], AD = ['0,5', '1', '2', '4', '10', '20', '40'];
  const RENK = { kimlik: '#5b3fd6', odeme: '#0b7fc4', hasta: '#c2187a', cagri: '#0a8f6a', mesaj: '#8a6d00', site: '#1d4ed8', fatura: '#7a4b2a', rapor: '#6b7280', kayit: '#94a3b8' };
  const DURUM = { istanbul: "İstanbul'da çalışıyor", gidiyor: 'Kopyalanıyor', bekliyor: 'Verisi ulaştı', aciliyor: 'Ankara\'da açılıyor', ankara: "Ankara'da çalışıyor", yandi: 'Kaybedildi' };
  const cv = $('c'), g = cv.getContext('2d'), az = window.matchMedia('(prefers-reduced-motion: reduce)');
  let sen = 'yangin', akilli = true, sim, t = 0, oynat = !az.matches, son = 0, W = 0, H = 0, eskiT = -1;

  function hesapla() {
    const o = { senaryo: sen, bant: BANT[+$('bw').value], sure: 420 }; sim = T.benzet({ ...o, akilli }); const diger = T.benzet({ ...o, akilli: !akilli });
    $('bwo').textContent = AD[+$('bw').value] + ' Gbit/sn'; $('o1').setAttribute('aria-pressed', String(akilli)); $('o0').setAttribute('aria-pressed', String(!akilli));
    const k = sim.kurtulan.length, n = sim.hizmet.length, d = diger.kurtulan.length;
    $('res').textContent = sen === 'yanlis' ? 'Tek sensör bozuldu. Hiçbir hizmet kapatılmadı.' : `${n} hizmetin ${k} tanesi Ankara'da açılıyor. ${akilli ? 'Kabin sırasıyla taşınsaydı' : 'Önem ve süreye göre taşınsaydı'} ${d} olurdu.`;
    const l = $('log'); l.replaceChildren(...sim.olay.map((e) => { const li = document.createElement('li'), a = document.createElement('time'), b = document.createElement('span'); a.textContent = sa(e.t); b.textContent = e.m; b.className = e.renk; li.append(a, b); return li; }));
    $('list').replaceChildren(...sim.hizmet.map((h) => { const li = document.createElement('li'), b = document.createElement('b'), s = document.createElement('span'), i = document.createElement('i'); b.textContent = h.ad; i.style.setProperty('--r', RENK[h.id]); li.append(b, s, i); return li; })); eskiT = -1;
  }
  const sa = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  /* ---------- sahne ---------- */
  let B = 30, IST, ANK, dik = false;
  function boy() {
    const w = cv.clientWidth, dpr = Math.min(2, window.devicePixelRatio || 1); if (!w) return; dik = w < 760; W = w; B = dik ? w / 11.5 : Math.min(w / 24.2, 60); H = Math.round((dik ? 16.6 : 8.3) * B);
    cv.width = W * dpr; cv.height = H * dpr; cv.style.height = H + 'px'; g.setTransform(dpr, 0, 0, dpr, 0, 0);
    IST = { x: dik ? 4.9 * B : (w - 23.4 * B) / 2 + 4.8 * B, y: 2.3 * B }; ANK = dik ? { x: IST.x, y: 10.6 * B } : { x: IST.x + 12.2 * B, y: 2.3 * B };
  }
  const iz = (o, x, y, z) => [o.x + (x - y) * B * 0.82, o.y + (x + y) * B * 0.44 - (z || 0) * B];
  const cok = (p, r) => { g.beginPath(); p.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); g.fillStyle = r; g.fill(); };
  const kar = (a, b, k) => { const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), x = p(a), y = p(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, '0')).join(''); };
  function kutu(o, x, y, w, d, z0, h, r) {
    cok([iz(o, x, y + d, z0), iz(o, x + w, y + d, z0), iz(o, x + w, y + d, z0 + h), iz(o, x, y + d, z0 + h)], kar(r, '#000000', 0.12));
    cok([iz(o, x + w, y, z0), iz(o, x + w, y + d, z0), iz(o, x + w, y + d, z0 + h), iz(o, x + w, y, z0 + h)], kar(r, '#000000', 0.3));
    cok([iz(o, x, y, z0 + h), iz(o, x + w, y, z0 + h), iz(o, x + w, y + d, z0 + h), iz(o, x, y + d, z0 + h)], kar(r, '#ffffff', 0.25));
  }
  function alev(p, s, f) { for (const [r, c] of [[1, '#ff5a1f'], [0.62, '#ffb21f'], [0.3, '#fff0b3']]) { const h = s * r * (1.5 + 0.35 * Math.sin(f * 7 + p[0])), w = s * r * 0.55, e = Math.sin(f * 5 + p[1]) * w * 0.4; g.beginPath(); g.moveTo(p[0] - w, p[1]); g.quadraticCurveTo(p[0] - w, p[1] - h * 0.5, p[0] + e, p[1] - h); g.quadraticCurveTo(p[0] + w, p[1] - h * 0.5, p[0] + w, p[1]); g.quadraticCurveTo(p[0], p[1] + w * 0.6, p[0] - w, p[1]); g.fillStyle = c; g.fill(); } }
  function salon(o, ad, k, ist, f) {
    kutu(o, -0.9, -0.9, 7.7, 5.7, -0.28, 0.28, '#f3f8fb');
    for (const r of T.KABIN) {
      const h = sim.hizmet.find((x) => x.kabin === r.id), d = h && k.h.find((x) => x.id === h.id), yan = ist && k.yandi.includes(r.id), isi = ist ? k.isi[r.id] ?? 24 : 23, sicak = Math.min(1, Math.max(0, (isi - 30) / 90)), alt = iz(o, r.x + 0.4, r.y + 0.45, 0);
      let renk = '#b9ccd8'; if (yan) renk = '#3a2f2b'; else if (sicak) renk = kar('#b9ccd8', '#ff5a1f', sicak);
      const acik = ist ? d && (d.durum === 'istanbul' || d.durum === 'gidiyor') : d && d.durum === 'ankara', boyu = yan ? 0.7 : 1.35;
      kutu(o, r.x, r.y, 0.78, 0.8, 0, boyu, renk);
      if (h && !yan && (ist || d.durum !== 'istanbul' && d.durum !== 'yandi')) {
        const a = iz(o, r.x, r.y + 0.8, 0.1), b = iz(o, r.x + 0.78, r.y + 0.8, 0.1), c = iz(o, r.x + 0.78, r.y + 0.8, 1.25), e = iz(o, r.x, r.y + 0.8, 1.25), p = ist ? 1 : Math.min(1, d.oran);
        const m = (u, v) => [u[0] + (v[0] - u[0]) * p, u[1] + (v[1] - u[1]) * p]; g.globalAlpha = acik ? 1 : 0.42; cok([a, b, m(b, c), m(a, e)], RENK[h.id]); g.globalAlpha = 1;
        if (acik) { const q = iz(o, r.x + 0.39, r.y + 0.8, 1.08); g.beginPath(); g.arc(q[0], q[1], Math.max(1.6, B * 0.075), 0, 7); g.fillStyle = Math.sin(f * 6 + r.x * 2) > -0.4 ? '#eaffc2' : '#ffffff'; g.fill(); }
      }
      if (ist && (yan || isi > 90) && !(sen === 'elektrik') && !(sen === 'deprem')) alev([alt[0], alt[1] - boyu * B * 0.8], B * (yan ? 0.62 : 0.4), f + r.x);
    }
    const q = iz(o, -0.9, 4.8, -0.28); g.fillStyle = '#0d2433'; g.font = `800 ${Math.max(17, B * 0.72)}px system-ui,"Segoe UI",Roboto,sans-serif`; g.textAlign = 'left'; g.textBaseline = 'top'; const z = iz(o, 3.2, 4.8, -0.28); g.textAlign = 'center'; g.fillText(ad, (q[0] + z[0]) / 2 - B * 0.15, (q[1] + z[1]) / 2 + B * 0.95);
  }
  function ciz(f) {
    const k = sim.kare[Math.min(sim.kare.length - 1, Math.floor(t))]; g.clearRect(0, 0, W, H);
    const sal = k.sarsinti > 0.05 && !az.matches && oynat ? k.sarsinti * B * 0.9 : 0, o = { x: IST.x + Math.sin(f * 47) * sal, y: IST.y + Math.cos(f * 39) * sal * 0.6 };
    const a = dik ? iz(IST, 6.8, 2.6, -0.1) : iz(IST, 6.9, 0.6, 0.1), b = dik ? iz(ANK, 3.2, -0.9, 0) : iz(ANK, -0.9, 1.6, 0.1), m = dik ? [W * 0.99, (a[1] + b[1]) / 2] : [(a[0] + b[0]) / 2, Math.min(a[1], b[1]) - B * 1.5];
    const yer = (u) => [(1 - u) ** 2 * a[0] + 2 * u * (1 - u) * m[0] + u * u * b[0], (1 - u) ** 2 * a[1] + 2 * u * (1 - u) * m[1] + u * u * b[1]];
    g.beginPath(); g.moveTo(...a); g.quadraticCurveTo(m[0], m[1], b[0], b[1]); g.lineWidth = Math.max(5, B * 0.24); g.strokeStyle = '#9dbccd'; g.lineCap = 'round'; g.stroke();
    salon(o, 'İstanbul', k, true, f); salon(ANK, 'Ankara', k, false, f);
    const e = sim.kare[Math.max(0, Math.floor(t) - 1)], giden = k.h.filter((h, i) => h.oran - e.h[i].oran > 1e-6 && k.seviye > 0);
    if (giden.length) for (let i = 0; i < 9; i++) { const u = (i / 9 + f * 0.45) % 1, p = yer(u), s = B * 0.3, h = giden[i % giden.length]; g.fillStyle = RENK[h.id]; g.fillRect(p[0] - s / 2, p[1] - s / 2, s, s); }
    if (sen === 'elektrik' && k.t >= 8 && k.yandi.length < 18) { const p = iz(IST, 3, -0.9, 2.4); g.fillStyle = '#0d2433'; g.font = `700 ${Math.max(14, B * 0.42)}px system-ui,sans-serif`; g.textAlign = 'center'; g.fillText(`UPS ${sa(Math.max(0, 368 - k.t))}`, p[0], p[1]); }
    if (Math.floor(t) !== eskiT) yazi(k);
  }
  function yazi(k) {
    eskiT = Math.floor(t); $('clock').textContent = sa(t); if (document.activeElement !== $('time') || oynat) $('time').value = Math.floor(t);
    const e = [...sim.olay].reverse().find((x) => x.t <= t), n = $('now'), m = e ? e.m : 'Her şey yolunda, hizmetler İstanbul\'da çalışıyor.'; if (n.textContent !== m) { n.textContent = m; n.className = e ? e.renk : ''; }
    [...$('list').children].forEach((li, i) => { const h = k.h[i], s = li.children[1]; s.textContent = h.durum === 'gidiyor' && k.seviye === 1 ? 'Önden kopyalanıyor' : DURUM[h.durum]; s.className = 's-' + h.durum; li.children[2].style.setProperty('--p', h.durum === 'istanbul' ? 0 : h.oran.toFixed(3)); });
  }
  function dongu(z) { const dt = Math.min(0.1, (z - son) / 1000 || 0); son = z; if (oynat) { t += dt * 9; if (t >= 400) t = 0; } if (W) ciz(z / 1000); requestAnimationFrame(dongu); }
  const oyna = (x) => { oynat = x; $('pp').textContent = x ? '❚❚' : '▶'; $('pp').setAttribute('aria-label', x ? 'Duraklat' : 'Oynat'); };
  for (const [id, s] of Object.entries(T.SENARYO)) { const b = document.createElement('button'); b.type = 'button'; b.textContent = s.ad; b.addEventListener('click', () => { sen = id; [...$('tabs').children].forEach((x) => x.setAttribute('aria-pressed', String(x === b))); t = 0; hesapla(); oyna(!az.matches); }); $('tabs').append(b); }
  $('bw').addEventListener('input', hesapla); $('o1').addEventListener('click', () => { akilli = true; hesapla(); }); $('o0').addEventListener('click', () => { akilli = false; hesapla(); });
  $('time').addEventListener('input', () => { t = +$('time').value; oyna(false); eskiT = -1; }); $('pp').addEventListener('click', () => oyna(!oynat)); window.addEventListener('resize', boy);
  boy(); $('tabs').firstChild.click(); oyna(!az.matches); requestAnimationFrame(dongu);
})();
