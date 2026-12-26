'use strict';
/* Örnek hizmet araçları. Gerçek kurulumda bunların yerine kendi komutların gelir: rsync, pg_basebackup, kubectl, systemctl, DNS aracı... 
   node arac.js sunucu <klasör> <port> | kopyala <kaynak> <hedef> | durdur <klasör> | ac <klasör> <port> | saglik <port> | olc <kaynak> <hedef> */
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), crypto = require('node:crypto'), { spawn } = require('node:child_process');
const [is, a, b] = process.argv.slice(2), bekle = (ms) => new Promise((r) => setTimeout(r, ms));
const canli = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const ozet = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const isler = {
  sunucu() {                                       // yazmayı hiç bırakmayan küçük bir uygulama
    const f = path.join(a, 'defter.txt'), g = path.join(a, 'pid'); fs.writeFileSync(g, String(process.pid));
    let n = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n').length : 0;
    const z = setInterval(() => fs.appendFileSync(f, `kayit ${++n}\n`), 15);
    const s = http.createServer((q, r) => r.end(JSON.stringify({ yer: path.basename(path.dirname(a)), kayit: n }))).listen(Number(b), '127.0.0.1');
    process.on('SIGTERM', () => { clearInterval(z); s.close(); s.closeAllConnections(); fs.rmSync(g, { force: true }); process.exit(0); });
  },
  kopyala() {
    fs.mkdirSync(b, { recursive: true });
    for (const f of fs.readdirSync(a)) { if (f === 'pid') continue; const k = path.join(a, f), h = path.join(b, f); fs.copyFileSync(k, h + '.gelen'); if (!fs.existsSync(path.join(a, 'pid')) && ozet(k) !== ozet(h + '.gelen')) throw new Error('özet tutmadı: ' + f); fs.renameSync(h + '.gelen', h); }
  },
  async durdur() { const g = path.join(a, 'pid'); if (!fs.existsSync(g)) return; const p = Number(fs.readFileSync(g, 'utf8')); if (canli(p)) process.kill(p, 'SIGTERM'); for (let i = 0; i < 100; i++) { if (!canli(p)) return; await bekle(50); } throw new Error('kapanmadı'); },
  ac() { spawn(process.execPath, [__filename, 'sunucu', a, b], { detached: true, stdio: 'ignore' }).unref(); },
  olc() {                                          // Ankara'da eksik olan MB
    const boy = (f) => { try { return fs.statSync(f).size; } catch { return 0; } };
    console.log((fs.readdirSync(a).filter((f) => f !== 'pid').reduce((t, f) => t + Math.max(0, boy(path.join(a, f)) - boy(path.join(b, f))), 0) / 1e6).toFixed(6));
  },
  async saglik() { const r = await fetch(`http://127.0.0.1:${a}/`, { signal: AbortSignal.timeout(2000) }); if (!r.ok) throw new Error('yanıt yok'); },
};
Promise.resolve().then(() => { if (!isler[is]) throw new Error('bilinmeyen iş'); return isler[is](); }).catch((e) => { console.error(e.message); process.exit(1); });
