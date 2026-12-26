'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), T = require('../src/engine.js');
const rng = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const K = T.KABIN, oku = (id, tur, kabin, deger, zaman = 100) => ({ id, tur, kabin, deger, zaman });

test('tek sensör, ne kadar yüksek ölçerse ölçsün tahliye başlatmaz', () => {
  for (const o of [oku('a', 'isi', 'B2', 900), oku('a', 'duman', 'B2', 50), oku('a', 'sarsinti', undefined, 2), oku('a', 'ups', undefined, 5)]) assert.equal(T.degerlendir([o, oku('n', 'isi', 'A1', 24)], K, 100, null).seviye, 1, o.tur);
  assert.equal(T.degerlendir([oku('a', 'isi', 'A1', 90), oku('b', 'isi', 'C6', 90)], K, 100, null).seviye, 1, 'uzak iki kabin birbirini doğrulamaz');
  assert.equal(T.degerlendir([oku('a', 'isi', 'B2', 90), oku('a', 'duman', 'B2', 9)], K, 100, null).seviye, 1, 'aynı sensör iki oy veremez');
  assert.equal(T.degerlendir([oku('a', 'sarsinti', undefined, 0.9), oku('b', 'sarsinti', undefined, 0.001), oku('c', 'sarsinti', undefined, 0.002)], K, 100, null).seviye, 1, 'üç sensörden biri');
});
test('iki sensör teyit eder; bayat, bozuk ve gelecekten gelen ölçüm sayılmaz; tehlike kendiliğinden kalkmaz', () => {
  const y = [oku('a', 'isi', 'B2', 90), oku('b', 'duman', 'B2', 3)], d = T.degerlendir(y, K, 100, null);
  assert.deepEqual([d.seviye, d.tur, d.kaynak], [2, 'yangin', 'B2']); assert.ok(d.son.get('B2') < d.son.get('B3') && d.son.get('B3') < d.son.get('A6'));
  assert.equal(T.degerlendir(y, K, 111, null).seviye, 0); assert.equal(T.degerlendir([y[0], { ...y[1], deger: NaN }], K, 100, null).seviye, 1); assert.equal(T.degerlendir([y[0], { ...y[1], zaman: 200 }], K, 100, null).seviye, 1);
  assert.equal(T.degerlendir([], K, 5000, d).seviye, 2, 'sensörler yanınca tahliye durmaz');
  const s = T.degerlendir([y[0]], K, 100, null); assert.equal(T.degerlendir([], K, 150, s).seviye, 1); assert.equal(T.degerlendir([], K, 161, s).seviye, 0);
});
test('deprem ve elektrik eşikleri', () => {
  const s = (g) => [0, 1, 2].map((i) => oku('s' + i, 'sarsinti', undefined, g + i * 0.01));
  assert.equal(T.degerlendir(s(0.01), K, 100, null).seviye, 0); assert.equal(T.degerlendir(s(0.08), K, 100, null).seviye, 1);
  const a = T.degerlendir(s(0.2), K, 100, null), b = T.degerlendir(s(0.5), K, 100, null); assert.equal(a.seviye, 2); assert.ok(b.son.get('A1') < a.son.get('A1'), 'güçlü depremde süre kısalır');
  assert.equal(T.degerlendir([oku('u', 'ups', undefined, 300), oku('v', 'ups', undefined, 310)], K, 100, null).tur, 'elektrik');
});

test('plan kaba kuvvetle aynı değeri bulur, sırası süreye uyar, bağımlılığı tamdır: 400 rastgele durum', () => {
  const r = rng(11); let zor = 0;
  for (let q = 0; q < 400; q++) {
    const n = 1 + Math.floor(r() * 7), J = Array.from({ length: n }, (_, i) => ({ id: 'h' + i, sure: 1 + Math.floor(r() * 30), son: Math.floor(r() * 90), onem: 1 + Math.floor(r() * 5), bagli: i && r() < 0.4 ? ['h' + Math.floor(r() * i)] : [] }));
    const p = T.planla(J), al = (id) => J.find((j) => j.id === id), deger = (l) => l.reduce((s, id) => s + T.AGIRLIK[al(id).onem], 0);
    let t = 0; for (const id of p.sira) { t += al(id).sure; assert.ok(t <= al(id).son, 'yetişmeyen iş seçildi'); for (const b of al(id).bagli) assert.ok(p.sira.includes(b)); }
    let en = 0; const dene = (l, t) => { const s = new Set(l); if (l.every((id) => al(id).bagli.every((b) => s.has(b)))) en = Math.max(en, deger(l)); for (const j of J) if (!s.has(j.id) && t + j.sure <= j.son) dene([...l, j.id], t + j.sure); }; dene([], 0);
    assert.equal(deger(p.sira), en); assert.equal(p.sira.length + p.yetismez.length, n); if (p.yetismez.length) zor++;
  }
  assert.ok(zor > 100);
});
test('bağlı olunan hizmet önce gider ve bağlı olanın önemini devralır; süre yetmiyorsa kurtarmak önceliklidir', () => {
  const j = (id, sure, son, onem, bagli = []) => ({ id, sure, son, onem, bagli });
  assert.deepEqual(T.planla([j('kimlik', 2, 130, 5), j('odeme', 0, 75, 5, ['kimlik']), j('arsiv', 0, 130, 1)]).sira, ['kimlik', 'odeme', 'arsiv']);
  assert.deepEqual(T.planla([j('site', 1, 99, 4), j('odeme', 1, 99, 5, ['ara']), j('ara', 1, 99, 2, ['dns']), j('dns', 1, 99, 1)]).sira, ['dns', 'ara', 'odeme', 'site']);
  assert.deepEqual(T.planla([j('kimlik', 50, 130, 5), j('odeme', 10, 20, 5, ['kimlik'])]).sira, ['odeme', 'kimlik']);
});
test('süre bolken en önemli olan önce gider; çok hizmette de plan geçerlidir', () => {
  assert.deepEqual(T.planla([{ id: 'a', sure: 5, son: 1e9, onem: 1 }, { id: 'b', sure: 50, son: 1e9, onem: 5 }, { id: 'c', sure: 5, son: 1e9, onem: 3 }]).sira, ['b', 'c', 'a']);
  const r = rng(5), J = Array.from({ length: 60 }, (_, i) => ({ id: 'h' + i, sure: 1 + r() * 20, son: r() * 400, onem: 1 + Math.floor(r() * 5), bagli: i > 5 && r() < 0.3 ? ['h' + Math.floor(r() * i)] : [] })), t0 = performance.now(), p = T.planla(J);
  assert.ok(performance.now() - t0 < 1500); let t = 0; for (const id of p.sira) { const j = J.find((x) => x.id === id); t += j.sure; assert.ok(t <= j.son); j.bagli.forEach((b) => assert.ok(p.sira.includes(b))); } assert.ok(p.sira.length > 8);
});
test('Ankara, İstanbul kapanmadan ya da sustuğu doğrulanmadan açmaz', () => {
  const f = (x) => T.acabilirMi({ seviye: 2, durduBildirdi: false, sonKira: 100, simdi: 105, tanik: true, ...x }).izin;
  assert.equal(f({}), false); assert.equal(f({ simdi: 116 }), true); assert.equal(f({ simdi: 116, tanik: false }), false); assert.equal(f({ durduBildirdi: true }), true); assert.equal(f({ durduBildirdi: true, seviye: 1 }), false);
});

test('benzetim: 40 farklı günde bozuk sensör hiçbir hizmeti kapatmaz', () => { for (let i = 1; i <= 40; i++) { const b = T.benzet({ senaryo: 'yanlis', tohum: i, sure: 300 }); assert.ok(b.kare.every((k) => k.seviye < 2)); assert.ok(b.hizmet.every((h) => h.durum === 'istanbul' || h.durum === 'gidiyor')); } });
test('benzetim: hizmet iki şehirde birden çalışmaz, eksik veriyle açılmaz, bağımlısından önce açılmaz', () => {
  for (const senaryo of ['yangin', 'deprem', 'elektrik']) for (const bant of [60, 125, 400, 1250, 5000]) for (const akilli of [true, false]) {
    const b = T.benzet({ senaryo, bant, akilli, tohum: bant });
    for (const h of b.hizmet) { if (h.durum === 'ankara') { assert.equal(h.kalan, 0); assert.ok(h.durdu && h.hazirT <= h.acildi); for (const x of h.bagli) assert.ok(b.hizmet.find((y) => y.id === x).acildi <= h.acildi); } if (h.durum === 'yandi') assert.ok(h.kayipMB > 0); }
  }
});
test('benzetim: önem sırası çoğu durumda belirgin daha iyidir, tahmin yanıldığında kayıp küçüktür', () => {
  let iyi = 0, kotu = 0, a = 0, b = 0; for (const senaryo of ['yangin', 'deprem', 'elektrik']) for (const bant of [60, 125, 250, 500, 1250, 2500, 5000]) for (const tohum of [1, 2, 3]) { const x = T.benzet({ senaryo, bant, tohum }).deger, y = T.benzet({ senaryo, bant, tohum, akilli: false }).deger; a += x; b += y; if (x > y) iyi++; if (x < y) { kotu++; assert.ok(x >= y * 0.85, `${senaryo} ${bant}: ${x} < ${y}`); } }
  assert.ok(iyi >= 45, 'iyi ' + iyi); assert.ok(kotu <= 6, 'kötü ' + kotu); assert.ok(a > b * 1.5);
});
