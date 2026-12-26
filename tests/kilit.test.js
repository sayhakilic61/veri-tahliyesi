'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http'), { spawnSync, execFile } = require('node:child_process');
const { Denetleyici, anahtar, imza, denetle } = require('../bin/denetleyici.js'), { izinSor } = require('../bin/izin.js'), { kur } = require('../ornek/dene.js'), { oku } = require('../ornek/olc-rsync.js');
const ana = 'test-icin-uydurma-anahtar-0000000001', N = process.execPath, bekle = (ms) => new Promise((r) => setTimeout(r, ms)), komut = (js) => [N, '-e', js], bos = komut('0');
const klasor = (t) => { const k = fs.mkdtempSync(path.join(os.tmpdir(), 'tahliye-kilit-')); t.after(() => fs.rmSync(k, { recursive: true, force: true })); return k; };
const ayar = (k, h = {}, ek = {}) => ({ bantMB: 10, durumDosyasi: path.join(k, 'durum.json'), kabinler: [{ id: 'A1', x: 0, y: 0 }, { id: 'A2', x: 1, y: 0 }], sensorler: [{ id: 's1', tur: 'isi', kabin: 'A1' }, { id: 's2', tur: 'duman', kabin: 'A1' }], hizmetler: [{ id: 'db', kabin: 'A1', onem: 5, mb: 10, kopyala: bos, durdur: bos, ac: bos, saglik: bos, ...h }], ...ek });
let sira = 0; const ver = (d, id, deger, ek) => { const g = JSON.stringify({ id, deger, zaman: d.saat(), sira: ++sira, ...ek }); return d.al(g, imza(anahtar(ana, id), g)); };
const yak = (d) => { ver(d, 's1', 90); ver(d, 's2', 5); }, sondur = (d) => { ver(d, 's1', 20); ver(d, 's2', 0); };
const git = async (d, hedef = 'ankara') => { for (let i = 0; i < 80 && d.durum().hizmetler.db !== hedef; i++) { await d.adim(); await bekle(25); } assert.equal(d.durum().hizmetler.db, hedef); };
const ist = (d) => d.izinVar('db', 'istanbul').izin, ank = (d) => d.izinVar('db', 'ankara').izin;

test('uçtan uca: taşınan hizmet İstanbul\'da yeniden açılamaz, denetleyici yeniden başlasa da', { timeout: 60000 }, async () => {
  const k = await kur(() => {});
  try {
    for (const h of k.H) { assert.equal((await k.izin(h.id, 'istanbul')).izin, true); assert.equal((await k.izin(h.id, 'ankara')).izin, false); }
    await k.gonder('isi-A2', 95); await k.gonder('duman-A2', 4);
    for (let i = 0; i < 100 && Object.values(k.d.durum().hizmetler).some((x) => x !== 'ankara'); i++) { await k.d.adim(); await bekle(100); }
    for (const h of k.H) { assert.equal((await k.izin(h.id, 'istanbul')).izin, false); assert.equal((await k.izin(h.id, 'ankara')).izin, true); }
    const e = new Denetleyici(k.d.a, { ana: k.d.ana, gercek: true }); for (const h of k.H) assert.equal(e.izinVar(h.id, 'istanbul').izin, false);
  } finally { k.kapat(); }
});
test('kilit, durdurma komutundan önce diskte olur ve hiçbir anda iki şehre birden izin çıkmaz', async (t) => {
  const k = klasor(t), f = path.join(k, 'durum.json'), g = path.join(k, 'gorulen');
  const d = new Denetleyici(ayar(k, { durdur: komut(`const fs=require('fs');fs.writeFileSync(${JSON.stringify(g)},fs.readFileSync(${JSON.stringify(f)}))`), ac: komut('setTimeout(()=>{},150)') }), { ana, gercek: true });
  assert.equal(ist(d), true); yak(d); let iki = 0; const z = setInterval(() => { if (ist(d) && ank(d)) iki++; }, 1); await git(d); clearInterval(z);
  assert.deepEqual(JSON.parse(fs.readFileSync(g, 'utf8')).kilit, ['db']); assert.equal(iki, 0); assert.deepEqual([ist(d), ank(d)], [false, true]);
});
test('kilit diske yazılamazsa hizmet durdurulmaz', async (t) => {
  const k = klasor(t), g = path.join(k, 'durdu'), d = new Denetleyici(ayar(k, { durdur: komut(`require('fs').writeFileSync(${JSON.stringify(g)},'x')`) }), { ana, gercek: true });
  yak(d); const eski = d.sakla; d.sakla = function () { if (this.kilitli().length) throw new Error('disk dolu'); return eski.call(this); };
  await assert.rejects(d.adim(), /disk dolu/); assert.equal(fs.existsSync(g), false); assert.equal(ist(d), true);
});
test('durdurma başarısızken denetleyici çökerse kilit yine de durur', async (t) => {
  const a = ayar(klasor(t), { durdur: komut('process.exit(1)') }), d = new Denetleyici(a, { ana, gercek: true }); yak(d); await d.adim(); assert.equal(d.durum().hizmetler.db, 'istanbul');
  const e = new Denetleyici(a, { ana, gercek: true }); assert.deepEqual([ist(e), ank(e)], [false, false]);
});
test('insana kalan hizmeti yalnızca açık onayla operatör Ankara\'da açar', async (t) => {
  let z = 1000; const d = new Denetleyici(ayar(klasor(t), { durdur: komut('process.exit(1)') }), { ana, gercek: true, saat: () => z }); yak(d); z += 40; yak(d); await d.adim(); assert.equal(d.durum().hizmetler.db, 'insan'); assert.deepEqual([ist(d), ank(d)], [false, false]);
  assert.match(ver(d, 'operator', 0, { komut: 'ankarada-ac', hizmet: 'db' }), /onayı/); assert.match(ver(d, 'operator', 0, { komut: 'ankarada-ac', hizmet: 'yok', istanbulKapali: true }), /beklemiyor/);
  assert.equal(ver(d, 'operator', 0, { komut: 'ankarada-ac', hizmet: 'db', istanbulKapali: true }), null); await git(d); assert.equal(ank(d), true);
});
test('normale dönüş: tehlike sürerken ve onaysız olmaz; sonra İstanbul açılır ve yeni yangında yine taşınır', async (t) => {
  const d = new Denetleyici(ayar(klasor(t)), { ana, gercek: true }); yak(d); await git(d);
  assert.match(ver(d, 'operator', 0, { komut: 'normale-don' }), /onayı/); assert.match(ver(d, 'operator', 0, { komut: 'normale-don', ankaraKapali: true }), /tehlike/); assert.equal(ist(d), false);
  sondur(d); assert.equal(ver(d, 'operator', 0, { komut: 'normale-don', ankaraKapali: true }), null); assert.deepEqual([ist(d), ank(d)], [true, false]); await d.adim(); assert.equal(d.durum().hizmetler.db, 'istanbul');
  const e = new Denetleyici(d.a, { ana, gercek: true }); assert.equal(ist(e), true); yak(d); await git(d); assert.equal(ist(d), false);
});
test('prova kipi çalışan sistemi engellemez; durum dosyası yoksa gerçek kipte izin çıkmaz', async (t) => {
  const p = new Denetleyici(ayar(klasor(t)), { ana }); yak(p); await git(p); assert.deepEqual([ist(p), ank(p)], [true, false]);
  const a = ayar(klasor(t)); delete a.durumDosyasi; assert.equal(ist(new Denetleyici(a, { ana, gercek: true })), false);
});
test('izin.js: sahte, eski ve yarım yanıtta hizmeti kapalı tutar', async (t) => {
  const gizli = anahtar(ana, 'izin'), d = new Denetleyici(ayar(klasor(t)), { ana, gercek: true }), s = d.sunucu(); let cevap = null, eski = null;
  const sahte = http.createServer((q, r) => { let g = ''; q.on('data', (c) => { g += c; }).on('end', () => cevap(JSON.parse(g), r)); }); for (const x of [s, sahte]) await new Promise((ok) => x.listen(0, '127.0.0.1', ok)); t.after(() => { for (const x of [s, sahte]) { x.close(); x.closeAllConnections(); } });
  const adr = (x) => `http://127.0.0.1:${x.address().port}`, sor = (x, ek) => izinSor({ adres: adr(x), hizmet: 'db', yer: 'istanbul', gizli, sure: 1000, ...ek });
  assert.equal((await sor(s)).izin, true); await assert.rejects(sor(s, { gizli: anahtar(ana, 's1') }), /imza/);
  const yolla = (r, g, k = gizli) => { r.setHeader('x-imza', imza(k, g)); r.end(g); };
  cevap = (m, r) => { eski = JSON.stringify({ ...m, izin: true, neden: '' }); yolla(r, eski); }; assert.equal((await sor(sahte)).izin, true);
  cevap = (m, r) => yolla(r, eski); await assert.rejects(sor(sahte), /ait değil/);
  cevap = (m, r) => yolla(r, JSON.stringify({ ...m, yer: 'ankara', izin: true })); await assert.rejects(sor(sahte), /ait değil/);
  cevap = (m, r) => r.end(JSON.stringify({ ...m, izin: true })); await assert.rejects(sor(sahte), /imza/); cevap = () => {}; await assert.rejects(sor(sahte));
  for (const g of ['', 'null', '{}', '{"hizmet":"db","yer":"istanbul","tek":"x"}']) assert.equal((await fetch(adr(s) + '/izin', { method: 'POST', body: g })).status, 400);
  const cli = (yer, adres) => new Promise((ok) => { const c = execFile(N, [path.join(__dirname, '../bin/izin.js'), '--adres', adres, '--hizmet', 'db', '--yer', yer], { env: { TAHLIYE_IZIN: gizli } }, () => ok(c.exitCode)); });
  assert.deepEqual([await cli('istanbul', adr(s)), await cli('ankara', adr(s)), await cli('istanbul', 'http://127.0.0.1:9')], [0, 1, 255]);
});
test('durum dosyası kaybolduysa denetleyici gerçek kipte sessizce başlamaz', (t) => {
  const k = klasor(t), f = path.join(k, 'ayar.json'); fs.writeFileSync(f, JSON.stringify(ayar(k)));
  const r = spawnSync(N, [path.join(__dirname, '../bin/denetleyici.js'), '--ayar', f, '--gercek', '--port', '0'], { env: { TAHLIYE_ANAHTAR: ana }, encoding: 'utf8', timeout: 5000 }); assert.equal(r.status, 1); assert.match(r.stderr, /Durum dosyası bulunamadı/);
});

test('kopya doğrulanmadan ve eski tarafın erişimi kesilmeden Ankara açılmaz; sıra: kopyala, doğrula, kes, aç', async (t) => {
  const k = klasor(t), f = path.join(k, 'sira'), yaz = (x, kod = 0) => komut(`require('fs').appendFileSync(${JSON.stringify(f)},'${x} ');process.exit(${kod})`);
  const d = new Denetleyici(ayar(k, { kopyala: yaz('kopyala'), durdur: yaz('durdur'), dogrula: yaz('dogrula'), kes: yaz('kes'), ac: yaz('ac') }), { ana, gercek: true }); yak(d); await git(d);
  assert.equal(fs.readFileSync(f, 'utf8').trim(), 'kopyala durdur kopyala dogrula kes ac');
  for (const [ad, re] of [['dogrula', /aynı çıkmadı/], ['kes', /erişimi kesilemedi/]]) {
    const y = [], e = new Denetleyici(ayar(klasor(t), { [ad]: komut('process.exit(1)') }), { ana, gercek: true, yaz: (m) => y.push(m) }); yak(e); await git(e, 'insan');
    assert.ok(y.some((m) => m.startsWith('DİKKAT db') && re.test(m)), ad); assert.deepEqual([ist(e), ank(e)], [false, false]);
  }
  assert.throws(() => denetle(ayar(k, { kes: 'iptables -F' })), /kes komutu/);
});
test('denetleyici yeniden başlayınca eski operatör mesajı tekrar oynatılamaz', (t) => {
  let z = 1000; const a = ayar(klasor(t)), s = { ana, gercek: true, saat: () => z }, d = new Denetleyici(a, s), g = JSON.stringify({ id: 'operator', komut: 'devam', zaman: 1001, sira: 10 ** 9 }), i = imza(anahtar(ana, 'operator'), g);
  z = 1001; assert.equal(d.al(g, i), null); z = 1005; assert.equal(new Denetleyici(a, s).al(g, i), 'zamanı eski');
});

/* ---------- veri farkı ölçümü ---------- */
const olcen = (t, ek) => { const k = klasor(t), f = path.join(k, 'fark'); let z = 1000; const y = [], d = new Denetleyici(ayar(k, { mb: 1000, olc: komut(`process.stdout.write(require('fs').readFileSync(${JSON.stringify(f)},'utf8'))`), ...ek }), { ana, gercek: true, saat: () => z, yaz: (m) => y.push(m) }); return { d, y, h: d.h.get('db'), yaz: (x) => fs.writeFileSync(f, String(x)), ileri: (s) => { z += s; } }; };
test('fark ölçülür, yazma hızı çıkarılır ve taşıma süresine katılır', async (t) => {
  const o = olcen(t); assert.equal(o.d.kalan(o.h), 1000); o.yaz('100\n'); await o.d.olc(); assert.equal(o.d.kalan(o.h), 100); assert.equal(o.d.tasima(o.h), 10);
  o.ileri(10); o.yaz(500); await o.d.olc(); assert.equal(o.d.kalan(o.h), 100, 'aralık dolmadan ölçülmez');
  o.ileri(20); o.yaz(250); await o.d.olc(); assert.equal(o.h.hiz, 5); assert.equal(o.d.tasima(o.h), 50); o.ileri(10); assert.equal(o.d.kalan(o.h), 300);
  assert.deepEqual(o.d.durum().kalanMB.db, { mb: 300, olculdu: true, saniyedeMB: 5 });
  await o.d.kopya(o.h); assert.equal(o.d.kalan(o.h), 0); o.yaz(8); await o.d.olc(); assert.equal(o.d.kalan(o.h), 8); assert.equal(o.h.hiz, 5, 'kopyadan sonraki düşüş hız sayılmaz');
});
test('ölçüm bozulursa ya da eskirse plan ayardaki tahminden iyimser olmaz, hattan hızlı yazan hizmet bildirilir', async (t) => {
  const o = olcen(t); o.yaz(5); await o.d.olc(); assert.equal(o.d.kalan(o.h), 5);
  for (const x of ['', 'yok', '-3', 'NaN', '1e999', '5 MB']) { o.ileri(30); o.yaz(x); await o.d.olc(); assert.equal(o.d.kalan(o.h), 1000, x); } assert.equal(o.y.filter((m) => /ölçülemiyor/.test(m)).length, 1);
  o.ileri(30); o.yaz(5); await o.d.olc(); assert.equal(o.d.kalan(o.h), 5); o.ileri(151); assert.equal(o.d.kalan(o.h), 1000);
  o.yaz(5); await o.d.olc(); o.ileri(30); o.yaz(605); await o.d.olc(); assert.equal(o.h.hiz, 20); assert.ok(o.y.some((m) => /hat bu farkı kapatamaz/.test(m))); assert.ok(Number.isFinite(o.d.tasima(o.h)));
});
test('ölçülen fark planı değiştirir: yetişmeyecek hizmet yetişecek olanın önünü kesmez', () => {
  const a = ayar(os.tmpdir()); delete a.durumDosyasi; a.hizmetler = ['a', 'b'].map((id) => ({ ...a.hizmetler[0], id, onem: 3, mb: 1000, farkMB: 1 }));
  const d = new Denetleyici(a, { ana }); d.d = { son: new Map([['A1', d.saat() + 60]]) }; for (const h of d.h.values()) h.onKopya = true; assert.equal(d.plan()[0].id, 'a');
  d.h.get('a').olculen = { mb: 5000, t: d.saat(), no: 0 }; assert.equal(d.plan()[0].id, 'b');
});
test('ölçüm prova kipinde çalışmaz; ayar ve rsync çıktısı denetlenir', async (t) => {
  const k = klasor(t), f = path.join(k, 'x'), d = new Denetleyici(ayar(k, { olc: komut(`require('fs').writeFileSync(${JSON.stringify(f)},'x')`) }), { ana }); await d.olc(); assert.equal(fs.existsSync(f), false);
  assert.throws(() => denetle(ayar(k, { olc: 'du -s' })), /olc komutu/); assert.throws(() => denetle(ayar(k, {}, { olcAralik: 0 })), /olcAralik/); assert.throws(() => denetle(ayar(k, {}, { sensorler: [{ id: 'izin', tur: 'ups' }, { id: 's', tur: 'ups' }] })), /ayrılmış/);
  denetle(JSON.parse(fs.readFileSync(path.join(__dirname, '../ornek/tahliye.json'), 'utf8')));
  assert.equal(oku('Number of files: 3\nTotal file size: 9 bytes\nTotal transferred file size: 1,234,567 bytes\n'), 1.234567); assert.throws(() => oku('hata'));
});
