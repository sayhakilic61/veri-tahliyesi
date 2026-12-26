#!/usr/bin/env node
'use strict';
/*
 * Denetleyici: imzalı sensör ölçümlerini dinler, tehlike teyit edilince hizmetleri Ankara'ya taşır ve orada açar.
 *   TAHLIYE_ANAHTAR=... node bin/denetleyici.js --ayar tahliye.json            (prova: komutları yalnızca yazar)
 *   TAHLIYE_ANAHTAR=... node bin/denetleyici.js --ayar tahliye.json --gercek   (komutları çalıştırır)
 *   TAHLIYE_ANAHTAR=... node bin/denetleyici.js --sensor isi-B5                (o sensöre verilecek anahtarı yazar)
 * İstanbul'da değil, Ankara'da ya da üçüncü bir şehirde çalışmalıdır: yanan bina kendi tahliyesini yönetemez.
 *
 * Güvenlik: her sensörün ayrı anahtarı vardır, biri çalınırsa yalnızca onun oyu taklit edilebilir ve tek oy tahliye başlatmaz.
 * Sensörün türü ve yeri mesajdan değil ayar dosyasından okunur. Eski ve yinelenen mesaj reddedilir. Komutlar kabuk olmadan çalışır.
 */
const http = require('node:http'), crypto = require('node:crypto'), fs = require('node:fs'), { execFile } = require('node:child_process');
const T = require('../src/engine.js');

const anahtar = (ana, id) => crypto.createHmac('sha256', ana).update('sensor:' + id).digest('hex');
const imza = (gizli, govde) => crypto.createHmac('sha256', gizli).update(govde).digest('hex');
const esit = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };

function denetle(ayar) {
  const hata = [], id = /^[a-z0-9_-]{1,40}$/i, H = ayar.hizmetler || [], S = ayar.sensorler || [];
  const tek = (l, ad) => { const s = new Set(); for (const x of l) { if (!id.test(x.id || '')) hata.push(`${ad}: geçersiz kimlik "${x.id}"`); if (s.has(x.id)) hata.push(`${ad}: "${x.id}" iki kez yazılmış`); s.add(x.id); } return s; };
  const hs = tek(H, 'hizmet'); tek(S, 'sensör'); const ks = tek(ayar.kabinler || [], 'kabin');
  if (!H.length) hata.push('hizmet yok'); if (S.length < 2) hata.push('en az iki sensör gerekir');
  for (const h of H) {
    if (!ks.has(h.kabin)) hata.push(`${h.id}: kabin "${h.kabin}" tanımlı değil`); if (!(h.onem >= 1 && h.onem <= 5)) hata.push(`${h.id}: önem 1 ile 5 arasında olmalı`); if (!(h.mb >= 0)) hata.push(`${h.id}: mb eksik`);
    for (const b of h.bagli || []) if (!hs.has(b)) hata.push(`${h.id}: "${b}" adlı hizmet yok`);
    for (const k of ['kopyala', 'durdur', 'ac', 'saglik']) if (!Array.isArray(h[k]) || !h[k].length || !h[k].every((x) => typeof x === 'string')) hata.push(`${h.id}: ${k} komutu metin listesi olmalı`);
  }
  const renk = new Map(); const gez = (x) => { if (renk.get(x) === 1) return true; if (renk.get(x) === 2) return false; renk.set(x, 1); const h = H.find((y) => y.id === x); const c = (h && h.bagli || []).some(gez); renk.set(x, 2); return c; };
  if (H.some((h) => gez(h.id))) hata.push('hizmetler birbirine halka biçiminde bağlı');
  for (const s of S) if ((s.tur === 'isi' || s.tur === 'duman') && !ks.has(s.kabin)) hata.push(`${s.id}: kabin tanımlı değil`);
  if (hata.length) throw new Error('Ayar dosyası hatalı:\n- ' + hata.join('\n- '));
  return ayar;
}

class Denetleyici {
  constructor(ayar, { ana, gercek = false, yaz = () => {}, saat = () => Date.now() / 1000 } = {}) {
    if (!ana || ana.length < 32) throw new Error('TAHLIYE_ANAHTAR en az 32 karakter olmalı.');
    this.a = denetle(ayar); this.ana = ana; this.gercek = gercek; this.yaz = yaz; this.saat = saat;
    this.olcum = new Map(); this.sira = new Map(); this.d = null; this.fren = false; this.mesgul = false; this.sonKalp = saat();
    this.h = new Map(ayar.hizmetler.map((h) => [h.id, { ...h, bagli: h.bagli || [], durum: 'istanbul', deneme: 0 }]));
    if (ayar.durumDosyasi && gercek && fs.existsSync(ayar.durumDosyasi)) { const e = JSON.parse(fs.readFileSync(ayar.durumDosyasi, 'utf8')); for (const [k, v] of Object.entries(e.hizmet || {})) if (this.h.has(k)) this.h.get(k).durum = v === 'aciliyor' ? 'hazir' : v; if (e.seviye === 2) this.d = { seviye: 2, tur: e.tur, sebep: 'Yeniden başlatıldı, tahliye sürüyor', kaynak: null, t0: saat(), son: new Map(), pga: 0 }; this.fren = !!e.fren; }
  }
  sakla() {
    if (!this.a.durumDosyasi || !this.gercek) return; const f = this.a.durumDosyasi;
    fs.writeFileSync(f + '.yeni', JSON.stringify({ seviye: this.d ? this.d.seviye : 0, tur: this.d && this.d.tur, fren: this.fren, hizmet: Object.fromEntries([...this.h].map(([k, v]) => [k, v.durum])) }), { mode: 0o600 }); fs.renameSync(f + '.yeni', f);
  }
  /** Mesaj: {id, deger, zaman, sira}. Kabul edilirse null, edilmezse ret nedeni döner. */
  al(govde, gelenImza) {
    let m; try { m = JSON.parse(govde); } catch { return 'okunamadı'; }
    if (!m || typeof m.id !== 'string') return 'okunamadı';
    const s = this.a.sensorler.find((x) => x.id === m.id), ozel = m.id === 'istanbul' || m.id === 'operator';
    if (!esit(gelenImza || '', imza(anahtar(this.ana, m.id), govde)) || (!s && !ozel)) return 'imza geçersiz';
    if (!Number.isFinite(m.zaman) || Math.abs(this.saat() - m.zaman) > 30) return 'zamanı eski';
    if (!Number.isSafeInteger(m.sira) || m.sira <= (this.sira.get(m.id) ?? -1)) return 'yinelenen mesaj';
    if (s && !Number.isFinite(m.deger)) return 'ölçüm yok';
    this.sira.set(m.id, m.sira);
    if (m.id === 'istanbul') this.sonKalp = m.zaman;
    else if (m.id === 'operator') { this.fren = m.komut === 'dur' ? true : m.komut === 'devam' ? false : this.fren; this.yaz(this.fren ? 'Operatör tahliyeyi durdurdu' : 'Operatör tahliyeyi sürdürdü'); this.sakla(); }
    else this.olcum.set(s.id, { id: s.id, tur: s.tur, kabin: s.kabin, deger: m.deger, zaman: m.zaman });
    return null;
  }
  kos(h, ad) {
    const [p, ...arg] = h[ad];
    if (!this.gercek) { this.yaz(`[prova] ${h.id} ${ad}: ${JSON.stringify(h[ad])}`); return Promise.resolve(true); }
    return new Promise((ok) => { const c = execFile(p, arg, { timeout: (h.sinir || 900) * 1000, shell: false, windowsHide: true, env: { PATH: process.env.PATH, HOME: process.env.HOME } }, (e) => { if (e) this.yaz(`${h.id} ${ad} başarısız: ${String(e.message).split('\n')[0].slice(0, 200)}`); this.suren = null; ok(!e); }); this.suren = { h, ad, c }; });
  }
  plan() {
    const t = this.saat(), bant = this.a.bantMB || 100, acik = [...this.h.values()].filter((h) => h.durum === 'istanbul');
    const p = T.planla(acik.map((h) => ({ id: h.id, onem: h.onem, bagli: h.bagli, sure: (h.onKopya ? (h.farkMB ?? h.mb * 0.02) : h.mb) / bant, son: ((this.d && this.d.son && this.d.son.get(h.kabin)) ?? Infinity) - t })), [...this.h.values()].filter((h) => h.durum !== 'istanbul' && h.durum !== 'insan').map((h) => h.id));
    return [...p.sira, ...p.yetismez].map((id) => this.h.get(id)).sort((x, y) => x.deneme - y.deneme);
  }
  /** Bir adım: durumu değerlendirir, en çok bir aktarım yürütür. Dışarıdan saniyede bir çağrılır. */
  async adim() {
    const eski = this.d ? this.d.seviye : 0; this.d = T.degerlendir([...this.olcum.values()], this.a.kabinler, this.saat(), this.d, this.a.esikler);
    if (this.d.seviye !== eski) { this.yaz(['Normal: ', 'Şüphe: ', 'TAHLİYE: '][this.d.seviye] + this.d.sebep); this.sakla(); }
    if (this.d.seviye === 2) this.acilabilenler();          // İstanbul'da kapanmış hizmet fren çekilse de açılır, yoksa iki şehirde de kapalı kalır
    if (this.fren) return;
    const s = this.suren;                                   // önemsiz bir hizmetin uzun kopyası, teyitli tehlikede önemlinin yolunu kesemez
    if (this.d.seviye === 2 && s && s.ad === 'kopyala' && !s.h.kapandi) { const ilk = this.plan()[0]; if (ilk && ilk !== s.h && ilk.onem > s.h.onem) { this.yaz(`${s.h.id} kopyası kesildi, önce ${ilk.id}`); s.c.kill(); } }
    if (this.mesgul || this.d.seviye === 0) return;
    this.mesgul = true;
    try {
      if (this.d.seviye === 1) { const h = this.plan().find((x) => !x.onKopya); if (h && await this.kos(h, 'kopyala')) { h.onKopya = true; this.yaz(`${h.id} önden kopyalandı, İstanbul'da çalışmaya devam ediyor`); } else if (h) h.deneme++; return; }
      const h = this.plan()[0]; if (!h) return;
      if (!h.onKopya) { if (!await this.kos(h, 'kopyala')) { h.deneme++; if (this.sustu()) this.insan(h, 'kopyalanamadı, İstanbul yanıt vermiyor'); return; } h.onKopya = true; }
      if (this.fren) return;
      if (!await this.kos(h, 'durdur')) { h.deneme++; if (this.sustu()) this.insan(h, 'kapandığı doğrulanamadı, son yazılanlar eksik olabilir'); return; }
      h.kapandi = true;
      if (!await this.kos(h, 'kopyala')) { h.deneme++; if (this.sustu()) this.insan(h, 'son fark alınamadı'); return; }
      h.durum = 'hazir'; this.yaz(`${h.id} İstanbul'da kapandı, verisi Ankara'da`); this.sakla(); this.acilabilenler();
    } finally { this.mesgul = false; }
  }
  sustu() { return this.saat() - this.sonKalp > ((this.a.esikler && this.a.esikler.kira) || T.AYAR.kira); }
  insan(h, neden) { h.durum = 'insan'; this.yaz(`DİKKAT ${h.id}: ${neden}. Eksik veriyle kendiliğinden açılmaz, karar sizin.`); const b = [...this.h.values()].filter((x) => x.bagli.includes(h.id) && x.durum !== 'ankara').map((x) => x.id); if (b.length) this.yaz(`DİKKAT ${b.join(', ')} de ${h.id} açılmadan açılamaz`); this.sakla(); }
  acilabilenler() {
    for (const h of this.h.values()) if (h.durum === 'hazir' && h.bagli.every((b) => this.h.get(b).durum === 'ankara')) {
      if (!T.acabilirMi({ seviye: this.d.seviye, durduBildirdi: true, simdi: this.saat() }).izin) continue;
      h.durum = 'aciliyor'; this.ac(h).catch((e) => this.insan(h, e.message));
    }
  }
  async ac(h) {
    if (await this.kos(h, 'ac')) for (let i = 0; i < 20; i++) { if (await this.kos(h, 'saglik')) { h.durum = 'ankara'; this.yaz(`${h.id} Ankara'da açıldı ve yanıt veriyor`); this.sakla(); return; } await new Promise((r) => setTimeout(r, 500)); }
    this.insan(h, "Ankara'da açılamadı");
  }
  durum() { return { seviye: this.d ? this.d.seviye : 0, sebep: this.d ? this.d.sebep : '', fren: this.fren, prova: !this.gercek, hizmetler: Object.fromEntries([...this.h].map(([k, v]) => [k, v.durum])) }; }
  sunucu() {
    return http.createServer((q, s) => {
      const de = (kod, x) => { s.writeHead(kod, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); s.end(JSON.stringify(x)); };
      if (q.method === 'GET' && q.url === '/durum') return de(200, this.durum());
      if (q.method !== 'POST' || q.url !== '/olcum') return de(404, { hata: 'yok' });
      let g = '', bitti = false; q.setEncoding('utf8');
      q.on('data', (c) => { g += c; if (g.length > 2000 && !bitti) { bitti = true; de(413, { hata: 'çok büyük' }); q.destroy(); } });
      q.on('end', () => { if (bitti) return; const r = this.al(g, q.headers['x-imza']); de(r ? 403 : 200, r ? { hata: r } : { tamam: true }); }); q.on('error', () => {});
    });
  }
}
module.exports = { Denetleyici, anahtar, imza, denetle };

if (require.main === module) {
  const { values: v } = require('node:util').parseArgs({ options: { ayar: { type: 'string' }, gercek: { type: 'boolean', default: false }, sensor: { type: 'string' }, port: { type: 'string', default: '8790' }, adres: { type: 'string', default: '127.0.0.1' } } });
  const ana = process.env.TAHLIYE_ANAHTAR || '';
  try {
    if (v.sensor) { if (ana.length < 32) throw new Error('TAHLIYE_ANAHTAR en az 32 karakter olmalı.'); console.log(anahtar(ana, v.sensor)); }
    else {
      if (!v.ayar) throw new Error('Kullanım: denetleyici.js --ayar tahliye.json [--gercek] [--port 8790]');
      const d = new Denetleyici(JSON.parse(fs.readFileSync(v.ayar, 'utf8')), { ana, gercek: v.gercek, yaz: (m) => console.log(new Date().toISOString(), m) });
      d.sunucu().listen(Number(v.port), v.adres, () => console.log(`Dinliyor: ${v.adres}:${v.port}  ${v.gercek ? 'GERÇEK: komutlar çalışır' : 'PROVA: komutlar yalnızca yazılır'}`));
      setInterval(() => d.adim().catch((e) => console.error(e.message)), 1000);
    }
  } catch (e) { console.error(e.message); process.exit(1); }
}
