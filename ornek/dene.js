'use strict';
/* Bu bilgisayarda küçük bir "İstanbul" ve "Ankara" kurar, sahte yangın verir ve hizmetlerin gerçekten taşınmasını izletir:  node ornek/dene.js */
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net'), { spawn } = require('node:child_process');
const { Denetleyici, anahtar, imza } = require('../bin/denetleyici.js');
const { izinSor } = require('../bin/izin.js');
const ARAC = path.join(__dirname, 'arac.js'), N = process.execPath, bekle = (ms) => new Promise((r) => setTimeout(r, ms));
const bosPort = () => new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const sor = async (p) => { try { return await (await fetch(`http://127.0.0.1:${p}/`, { signal: AbortSignal.timeout(1500) })).json(); } catch { return null; } };

async function kur(yaz) {
  const kok = fs.mkdtempSync(path.join(os.tmpdir(), 'tahliye-')), ana = 'yalnizca-deneme-icin-uydurma-anahtar-0001', H = [];
  for (const [id, onem, bagli, mb, kabin] of [['kimlik', 5, [], 10, 'A1'], ['odeme', 5, ['kimlik'], 40, 'A2'], ['arsiv', 1, [], 400, 'A3']]) {
    const ist = path.join(kok, 'istanbul', id), ank = path.join(kok, 'ankara', id), p1 = await bosPort(), p2 = await bosPort();
    fs.mkdirSync(ist, { recursive: true }); fs.writeFileSync(path.join(ist, 'veri.bin'), Buffer.alloc(200000, id));
    H.push({ id, onem, bagli, mb, kabin, ist, ank, p1, p2, kopyala: [N, ARAC, 'kopyala', ist, ank], olc: [N, ARAC, 'olc', ist, ank], durdur: [N, ARAC, 'durdur', ist], ac: [N, ARAC, 'ac', ank, String(p2)], saglik: [N, ARAC, 'saglik', String(p2)] });
    spawn(N, [ARAC, 'sunucu', ist, String(p1)], { stdio: 'ignore' });
  }
  for (const h of H) for (let i = 0; i < 100 && !await sor(h.p1); i++) await bekle(50);
  const ayar = { bantMB: 10, olcAralik: 1, durumDosyasi: path.join(kok, 'durum.json'), kabinler: [{ id: 'A1', x: 0, y: 0 }, { id: 'A2', x: 1, y: 0 }, { id: 'A3', x: 2, y: 0 }], sensorler: [{ id: 'isi-A2', tur: 'isi', kabin: 'A2' }, { id: 'duman-A2', tur: 'duman', kabin: 'A2' }], hizmetler: H };
  const d = new Denetleyici(ayar, { ana, gercek: true, yaz }), s = d.sunucu(); await new Promise((r) => s.listen(0, '127.0.0.1', r));
  let sira = 0; const gonder = async (id, deger, ek = {}) => { const g = JSON.stringify({ id, deger, zaman: Date.now() / 1000, sira: ++sira, ...ek }); const c = await fetch(`http://127.0.0.1:${s.address().port}/olcum`, { method: 'POST', body: g, headers: { 'x-imza': ek.sahte ? 'a'.repeat(64) : imza(anahtar(ana, id), g) } }); return c.status; };
  const izin = (hizmet, yer) => izinSor({ adres: `http://127.0.0.1:${s.address().port}`, hizmet, yer, gizli: anahtar(ana, 'izin') });
  const kapat = () => { s.close(); s.closeAllConnections(); for (const h of H) for (const k of [h.ist, h.ank]) try { process.kill(Number(fs.readFileSync(path.join(k, 'pid'), 'utf8')), 'SIGKILL'); } catch { /* zaten kapalı */ } fs.rmSync(kok, { recursive: true, force: true }); };
  return { d, H, gonder, izin, sor, bekle, kapat };
}
module.exports = { kur };

if (require.main === module) (async () => {
  const t0 = Date.now(), k = await kur((m) => console.log(`${((Date.now() - t0) / 1000).toFixed(1).padStart(5)} sn  ${m}`));
  try {
    console.log('İstanbul çalışıyor:', (await Promise.all(k.H.map((h) => k.sor(h.p1)))).map((x, i) => `${k.H[i].id} ${x.kayit} kayıt`).join(', '));
    await k.gonder('isi-A2', 95); await k.d.adim(); await k.gonder('duman-A2', 4);
    for (let i = 0; i < 60 && Object.values(k.d.durum().hizmetler).some((x) => x !== 'ankara'); i++) { await k.d.adim(); await k.bekle(200); }
    console.log('Ankara çalışıyor:  ', (await Promise.all(k.H.map((h) => k.sor(h.p2)))).map((x, i) => `${k.H[i].id} ${x ? x.kayit + ' kayıt' : 'yok'}`).join(', '));
    for (const h of k.H) { const i = await k.izin(h.id, 'istanbul'); console.log(`İstanbul'daki sunucu geri geldi, ${h.id} açılmak istedi: ${i.izin ? 'izin verildi' : 'izin verilmedi'}`); }
  } finally { k.kapat(); }
})();
