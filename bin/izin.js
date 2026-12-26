#!/usr/bin/env node
'use strict';
/*
 * Hizmet açılmadan hemen önce denetleyiciye sorar: "Bu hizmet bu şehirde açılabilir mi?"
 *   TAHLIYE_IZIN=... node bin/izin.js --adres https://denetleyici.ornek --hizmet odeme --yer istanbul
 * TAHLIYE_IZIN, "node bin/denetleyici.js --sensor izin" çıktısıdır.
 *
 * Çıkış kodu:  0 izin var · 1 izin yok · 255 yanıt alınamadı ya da yanıt güvenilir değil
 * Kodlar systemd ExecCondition ile uyumludur: 1'de hizmet sessizce atlanır, 255'te başarısız sayılır ve Restart ayarı yeniden dener.
 * Emin olunamayan her durumda hizmet kapalı kalır.
 */
const crypto = require('node:crypto');

async function izinSor({ adres, hizmet, yer, gizli, sure = 5000 }) {
  const tek = crypto.randomBytes(16).toString('hex');
  const c = await fetch(new URL('/izin', adres), { method: 'POST', redirect: 'error', body: JSON.stringify({ hizmet, yer, tek }), signal: AbortSignal.timeout(sure) });
  const g = await c.text(); if (c.status !== 200) throw new Error('denetleyici ' + c.status + ' döndü');
  const a = Buffer.from(c.headers.get('x-imza') || ''), b = Buffer.from(crypto.createHmac('sha256', gizli).update(g).digest('hex'));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new Error('yanıtın imzası geçersiz');
  const r = JSON.parse(g); if (r.tek !== tek || r.hizmet !== hizmet || r.yer !== yer) throw new Error('yanıt bu soruya ait değil');
  return { izin: r.izin === true, neden: String(r.neden) };
}
module.exports = { izinSor };

if (require.main === module) (async () => {
  try {
    const { values: v } = require('node:util').parseArgs({ options: { adres: { type: 'string' }, hizmet: { type: 'string' }, yer: { type: 'string' } } }), gizli = process.env.TAHLIYE_IZIN || '';
    if (!v.adres || !v.hizmet || !v.yer || gizli.length < 32) throw new Error('Kullanım: TAHLIYE_IZIN=... izin.js --adres URL --hizmet AD --yer istanbul|ankara');
    const r = await izinSor({ ...v, gizli }); console.log(`${v.hizmet} (${v.yer}): ${r.izin ? 'açılabilir' : 'AÇILAMAZ'}, ${r.neden}`); process.exitCode = r.izin ? 0 : 1;
  } catch (e) { console.error('izin alınamadı, hizmet açılmayacak: ' + e.message); process.exitCode = 255; }
})();
