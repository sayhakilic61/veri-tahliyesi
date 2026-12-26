#!/usr/bin/env node
'use strict';
/* Ankara'da eksik olan veriyi MB olarak yazar:  node olc-rsync.js yedek@istanbul.ornek:/srv/odeme/ /srv/odeme/
   rsync'i deneme kipinde çalıştırır, hiçbir şey kopyalamaz. Değişen dosyanın tamamını sayar; büyük dosyada küçük değişiklikte gerçekten yüksek çıkar. */
const { execFile } = require('node:child_process');
const oku = (s) => { const m = /^Total transferred file size: ([\d,]+)/m.exec(s); if (!m) throw new Error('rsync çıktısı tanınmadı'); return Number(m[1].replace(/,/g, '')) / 1e6; };
module.exports = { oku };
if (require.main === module) {
  const [k, h] = process.argv.slice(2); if (!k || !h) { console.error('Kullanım: olc-rsync.js KAYNAK HEDEF'); process.exit(1); }
  execFile('rsync', ['-an', '--no-human-readable', '--stats', '--', k, h], { env: { ...process.env, LC_ALL: 'C' }, maxBuffer: 1 << 20 }, (e, o) => { try { if (e) throw e; console.log(oku(o).toFixed(3)); } catch (x) { console.error(x.message); process.exit(1); } });
}
