#!/usr/bin/env node
'use strict';
/* İki klasör birebir aynıysa 0, değilse 1 ile çıkar:  node dogrula-rsync.js yedek@istanbul.ornek:/srv/odeme/ /srv/odeme/
   rsync'i deneme kipinde ve dosya özetleriyle (-c) çalıştırır; hiçbir şeyi değiştirmez. Ankara'da fazladan kalan dosya da fark sayılır. */
const { execFile } = require('node:child_process');
const [k, h] = process.argv.slice(2); if (!k || !h) { console.error('Kullanım: dogrula-rsync.js KAYNAK HEDEF'); process.exit(1); }
execFile('rsync', ['-rlnc', '--delete', '--itemize-changes', '--', k, h], { env: { ...process.env, LC_ALL: 'C' }, maxBuffer: 1 << 24 }, (e, o) => {
  if (e) { console.error(e.message); process.exit(1); }
  const fark = o.split('\n').filter((s) => s && !s.startsWith('.')); if (fark.length) { console.error(`${fark.length} fark var, ilki: ${fark[0]}`); process.exit(1); } console.log('aynı');
});
