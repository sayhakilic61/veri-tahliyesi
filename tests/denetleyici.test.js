'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Denetleyici, anahtar, imza, denetle } = require('../bin/denetleyici.js'), { kur } = require('../ornek/dene.js');
const ana = 'test-icin-uydurma-anahtar-0000000001', N = process.execPath, bekle = (ms) => new Promise((r) => setTimeout(r, ms));
const komut = (js) => [N, '-e', js], bos = komut('0');
const ayar = (ek = {}) => ({ bantMB: 10, kabinler: [{ id: 'A1', x: 0, y: 0 }, { id: 'A2', x: 1, y: 0 }], sensorler: [{ id: 's1', tur: 'isi', kabin: 'A1' }, { id: 's2', tur: 'duman', kabin: 'A1' }], hizmetler: [{ id: 'db', kabin: 'A1', onem: 5, mb: 10, kopyala: bos, durdur: bos, ac: bos, saglik: bos }], ...ek });
let sira = 0; const ver = (d, id, deger, ek) => { const g = JSON.stringify({ id, deger, zaman: d.saat(), sira: ++sira, ...ek }); return d.al(g, imza(anahtar(ana, id), g)); };

test('uçtan uca: gerçek süreçler gerçek verileriyle Ankara\'ya taşınır, tek yazma bile kaybolmaz', { timeout: 60000 }, async () => {
  const olay = [], k = await kur((m) => olay.push(m));
  try {
    assert.equal(await k.gonder('isi-A2', 95, { sahte: true }), 403); assert.equal(await k.gonder('isi-A2', 95), 200);
    for (let i = 0; i < 5; i++) await k.d.adim();
    for (const h of k.H) { assert.ok(await k.sor(h.p1), h.id + ' şüphede kapatılmamalı'); assert.equal(await k.sor(h.p2), null); }
    assert.equal(await k.gonder('duman-A2', 4), 200);
    for (let i = 0; i < 100 && Object.values(k.d.durum().hizmetler).some((x) => x !== 'ankara'); i++) { await k.d.adim(); await bekle(100); }
    assert.deepEqual(k.d.durum().hizmetler, { kimlik: 'ankara', odeme: 'ankara', arsiv: 'ankara' }, olay.join('\n'));
    for (const h of k.H) {
      assert.equal(await k.sor(h.p1), null, 'İstanbul kapalı olmalı'); assert.equal((await k.sor(h.p2)).yer, 'ankara');
      const i = fs.readFileSync(path.join(h.ist, 'defter.txt'), 'utf8'), a = fs.readFileSync(path.join(h.ank, 'defter.txt'), 'utf8'); assert.ok(a.startsWith(i) && i.length > 10); assert.deepEqual(fs.readFileSync(path.join(h.ist, 'veri.bin')), fs.readFileSync(path.join(h.ank, 'veri.bin')));
    }
    const s = (x) => olay.findIndex((o) => o.startsWith(x)); assert.ok(s("kimlik İstanbul'da kapandı") < s("odeme İstanbul'da kapandı") && s("odeme İstanbul'da kapandı") < s("arsiv İstanbul'da kapandı"), olay.join('\n')); assert.ok(s("kimlik Ankara'da açıldı") < s("odeme Ankara'da açıldı"));
  } finally { k.kapat(); }
});
test('sahte, eski ve yinelenen mesaj reddedilir; bir sensörün anahtarı başkasının yerine geçmez', () => {
  const d = new Denetleyici(ayar(), { ana }); const g = JSON.stringify({ id: 's1', deger: 90, zaman: d.saat(), sira: 10 ** 6 }), i = imza(anahtar(ana, 's1'), g);
  assert.equal(d.al(g, i), null); assert.equal(d.al(g, i), 'yinelenen mesaj'); assert.equal(d.al(g.replace('90', '20'), i), 'imza geçersiz'); assert.equal(d.al(g, undefined), 'imza geçersiz');
  const b = g.replace('s1', 's2'); assert.equal(d.al(b, imza(anahtar(ana, 's1'), b)), 'imza geçersiz'); assert.equal(ver(d, 's1', 90, { zaman: d.saat() - 60, sira: 10 ** 7 }), 'zamanı eski'); assert.equal(ver(d, 'yok', 1), 'imza geçersiz');
  for (const x of ['', 'null', '[]', '{"id":5}', '{"id":"__proto__"}']) assert.ok(d.al(x, 'x')); assert.throws(() => new Denetleyici(ayar(), { ana: 'kisa' }));
});
test('prova kipinde hiçbir komut çalışmaz', async () => {
  const f = path.join(os.tmpdir(), 'tahliye-prova-' + process.pid), k = komut(`require('fs').writeFileSync(${JSON.stringify(f)},'x')`), y = [];
  const a = ayar(); Object.assign(a.hizmetler[0], { kopyala: k, durdur: k, ac: k, saglik: k }); const d = new Denetleyici(a, { ana, yaz: (m) => y.push(m) }); ver(d, 's1', 90); ver(d, 's2', 5);
  for (let i = 0; i < 4; i++) { await d.adim(); await bekle(10); } assert.equal(fs.existsSync(f), false); assert.ok(y.some((m) => m.startsWith('[prova] db durdur')));
});
test('operatör freni tahliyeyi durdurur, sonra sürdürür', async () => {
  const d = new Denetleyici(ayar(), { ana, gercek: true }); ver(d, 's1', 90); ver(d, 's2', 5); ver(d, 'operator', 0, { komut: 'dur' });
  for (let i = 0; i < 3; i++) await d.adim(); assert.equal(d.durum().hizmetler.db, 'istanbul'); ver(d, 'operator', 0, { komut: 'devam' });
  for (let i = 0; i < 40 && d.durum().hizmetler.db !== 'ankara'; i++) { await d.adim(); await bekle(50); } assert.equal(d.durum().hizmetler.db, 'ankara');
});
test('İstanbul susarsa ve son veri alınamazsa eksik veriyle kendiliğinden açmaz', async () => {
  let t = 1000; const a = ayar(), y = []; a.hizmetler[0].durdur = komut('process.exit(1)'); const d = new Denetleyici(a, { ana, gercek: true, saat: () => t, yaz: (m) => y.push(m) }); ver(d, 's1', 90); ver(d, 's2', 5);
  await d.adim(); assert.equal(d.durum().hizmetler.db, 'istanbul'); t += 40; await d.adim(); assert.equal(d.durum().hizmetler.db, 'insan'); assert.ok(y.some((m) => m.startsWith('DİKKAT db')));
});
test('önemsiz hizmetin uzun kopyası, teyitli yangında önemlinin yolunu kesmez', { timeout: 20000 }, async () => {
  const a = ayar(); a.hizmetler.push({ ...a.hizmetler[0], id: 'arsiv', kabin: 'A2', onem: 1, mb: 1, kopyala: komut('setTimeout(()=>{},15000)') });
  const d = new Denetleyici(a, { ana, gercek: true }); ver(d, 's1', 90); await d.adim(); const uzun = d.adim(); await bekle(150); assert.equal(d.suren.h.id, 'arsiv'); ver(d, 's2', 5);
  const t0 = Date.now(); await d.adim(); await uzun; for (let i = 0; i < 60 && d.durum().hizmetler.db !== 'ankara'; i++) { d.adim(); await bekle(50); } assert.equal(d.durum().hizmetler.db, 'ankara'); assert.ok(Date.now() - t0 < 8000); if (d.suren) d.suren.c.kill();
});
test('yeniden başlayınca kaldığı yerden sürer', async () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tahliye-')), 'durum.json'), a = ayar({ durumDosyasi: f }), d = new Denetleyici(a, { ana, gercek: true }); ver(d, 's1', 90); ver(d, 's2', 5);
  for (let i = 0; i < 40 && d.durum().hizmetler.db !== 'ankara'; i++) { await d.adim(); await bekle(50); } const e = new Denetleyici(a, { ana, gercek: true }); assert.deepEqual([e.durum().seviye, e.durum().hizmetler.db], [2, 'ankara']); await e.adim(); assert.equal(e.durum().seviye, 2); fs.rmSync(path.dirname(f), { recursive: true });
});
test('hatalı ayar dosyası çalışmadan reddedilir', () => {
  const kotu = (f, re) => { const a = structuredClone(ayar()); f(a); assert.throws(() => denetle(a), re); };
  kotu((a) => { a.hizmetler[0].kabin = 'Z9'; }, /tanımlı değil/); kotu((a) => { a.hizmetler[0].kopyala = 'rm -rf /'; }, /metin listesi/); kotu((a) => { a.hizmetler[0].bagli = ['db']; }, /halka/); kotu((a) => { a.hizmetler[0].onem = 9; }, /önem/); kotu((a) => { a.sensorler.pop(); }, /iki sensör/); kotu((a) => { a.hizmetler[0].id = '../x'; }, /geçersiz/);
});
