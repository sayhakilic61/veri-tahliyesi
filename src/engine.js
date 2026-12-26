/*
 * Veri Tahliyesi - karar ve plan motoru
 * Sensörleri oylar, her kabin için kalan süreyi tahmin eder, o sürede en değerli hizmetleri kurtaran sırayı bulur
 * ve Ankara'nın hizmeti ne zaman güvenle açabileceğine karar verir. Saf fonksiyonlar: ağ yok, dosya yok, bağımlılık yok.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Tahliye = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** Eşikler örnektir; gerçek tesiste yangın, elektrik ve yapı mühendisleri belirlemelidir. */
  const AYAR = {
    bayat: 10,                        // bu kadar saniyedir susan sensör oy kullanamaz
    isi: { uyari: 40, alarm: 57 },    // santigrat derece
    duman: { uyari: 0.1, alarm: 0.6 },// %/m kararma
    sarsinti: { uyari: 0.05, alarm: 0.18 }, // g, en büyük yer ivmesi
    ups: { alarm: 600 },              // UPS'te kalan saniye
    komsu: 2.3,                       // bu uzaklıktaki iki kabin birbirini doğrular
    tutusma: 75, yayilma: 55,         // ilk kabinin süresi ve her kabin adımı için saniye
    depremSure: 420,                  // eşikteki depremde bina ve enerji için varsayılan süre
    sakin: 60,                        // şüphenin kalkması için gereken sessizlik
    kira: 15,                         // İstanbul'un "hâlâ çalışıyorum" kirası
  };
  const AGIRLIK = [0, 1, 3, 10, 30, 100];
  const uzak = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const orta = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

  /* ---------- 1. Tehlike var mı? ---------- */
  /**
   * okumalar: her sensörün son ölçümü [{id, tur: isi|duman|sarsinti|ups, kabin, deger, zaman}]
   * Tek sensör hiçbir zaman devretme başlatmaz; iki bağımsız sensör aynı şeyi söylemelidir.
   * seviye 0 normal, 1 şüphe (kopyala, hiçbir şeyi kapatma), 2 teyitli (taşı ve devret).
   */
  function degerlendir(okumalar, kabinler, simdi, onceki, ayar) {
    const A = { ...AYAR, ...ayar }, yer = new Map(kabinler.map((k) => [k.id, k]));
    const taze = okumalar.filter((o) => Number.isFinite(o.deger) && Number.isFinite(o.zaman) && simdi - o.zaman <= A.bayat && o.zaman <= simdi + 2);
    const d = onceki ? { ...onceki, sebep: '' } : { seviye: 0, tur: '', sebep: '', kaynak: null, t0: null, son: null, pga: 0, ups: null };
    const yangin = taze.filter((o) => (o.tur === 'isi' || o.tur === 'duman') && yer.has(o.kabin));
    const alarm = yangin.filter((o) => o.deger >= A[o.tur].alarm), uyari = yangin.filter((o) => o.deger >= A[o.tur].uyari);
    const sar = taze.filter((o) => o.tur === 'sarsinti'), ups = taze.filter((o) => o.tur === 'ups' && o.deger >= 0);
    const pga = sar.length >= 2 ? orta(sar.map((o) => o.deger)) : 0;
    let kaynak = null;
    for (const a of alarm) if (uyari.some((b) => b !== a && b.id !== a.id && (b.tur !== a.tur || b.kabin !== a.kabin) && uzak(yer.get(a.kabin), yer.get(b.kabin)) <= A.komsu)) {
      if (!kaynak || a.deger / A[a.tur].alarm > kaynak.guc) kaynak = { kabin: a.kabin, guc: a.deger / A[a.tur].alarm };
    }
    const kur = (tur, sebep) => { if (d.seviye < 2) { d.seviye = 2; d.tur = tur; d.t0 = simdi; d.sebep = sebep; } };
    if (kaynak) { if (!d.kaynak) d.kaynak = kaynak.kabin; if (d.yanginT0 === undefined) d.yanginT0 = simdi; kur('yangin', `${kaynak.kabin} kabininde iki sensör aynı şeyi söylüyor: yangın`); }
    if (sar.length >= 2 && pga >= A.sarsinti.alarm) { if (pga > d.pga) d.pga = pga; if (d.depremT0 === undefined) d.depremT0 = simdi; kur('deprem', `Sarsıntı sensörleri ${pga.toFixed(2)} g ölçtü`); }
    const kalan = ups.length ? orta(ups.map((o) => o.deger)) : null;
    if (kalan !== null) d.upsBiter = simdi + kalan; else if (taze.some((o) => o.tur === 'ups' && o.deger < 0)) d.upsBiter = null;
    if (ups.length >= 2 && kalan <= A.ups.alarm) kur('elektrik', `Şebeke yok, UPS'te ${Math.round(kalan)} saniye kaldı`);
    if (d.seviye < 2) {
      const supheli = alarm.length + uyari.length > 0 || sar.some((o) => o.deger >= A.sarsinti.uyari) || ups.length > 0;
      if (supheli) { if (d.seviye === 0) { d.sebep = alarm.length || uyari.length ? `${(alarm[0] || uyari[0]).kabin} kabininde tek sensör uyardı` : ups.length ? 'Şebeke gitti, UPS devrede' : 'Hafif sarsıntı'; d.t0 = simdi; } d.seviye = 1; d.sonSuphe = simdi; }
      else if (d.seviye === 1 && simdi - d.sonSuphe >= A.sakin) { d.seviye = 0; d.t0 = null; d.sebep = 'Şüphe doğrulanmadı, normale dönüldü'; }
    }
    d.son = sureler(d, taze, kabinler, simdi, A);
    return d;
  }

  /** Her kabin için tahmini kayıp anı (saniye). Tehlike yoksa Infinity. */
  function sureler(d, taze, kabinler, simdi, A) {
    const son = new Map(), k0 = d.kaynak && kabinler.find((k) => k.id === d.kaynak);
    for (const k of kabinler) {
      let s = Infinity;
      if (k0) s = Math.min(s, d.yanginT0 + A.tutusma + uzak(k0, k) * A.yayilma);
      if (d.depremT0 !== undefined) s = Math.min(s, d.depremT0 + A.depremSure * Math.min(1, A.sarsinti.alarm / d.pga));
      if (d.upsBiter !== undefined && d.upsBiter !== null) s = Math.min(s, d.upsBiter);
      if (d.seviye === 2 && k0 && taze.some((o) => o.tur === 'isi' && o.kabin === k.id && o.deger >= A.isi.alarm)) s = Math.min(s, simdi + A.tutusma);
      son.set(k.id, s);
    }
    return son;
  }

  /* ---------- 2. Neyi, hangi sırayla taşıyalım? ---------- */
  /**
   * isler: [{id, sure (kalan aktarım saniyesi), son (kaybolmadan önceki saniye), onem 1-5, bagli: [id]}]
   * Süresi yetmeyecek işler elenir; kalanlardan toplam değeri en yüksek, bağımlılıkları tam küme seçilir.
   * 14 hizmete kadar kesin en iyi, fazlasında iyi bir yaklaşık çözüm.
   */
  function planla(isler, hazir) {
    const n = isler.length, no = new Map(isler.map((j, i) => [j.id, i])), var_ = new Set(hazir || []);
    const bag = isler.map((j) => (j.bagli || []).map((b) => no.has(b) ? no.get(b) : var_.has(b) ? null : -1).filter((b) => b !== null));
    const edf = isler.map((_, i) => i).sort((a, b) => isler[a].son - isler[b].son || isler[a].sure - isler[b].sure);
    const olur = (icinde, basta) => { let t = basta === undefined ? 0 : isler[basta].sure; if (basta !== undefined && t > isler[basta].son) return false; for (const i of edf) if (i !== basta && icinde(i)) { t += isler[i].sure; if (t > isler[i].son) return false; } return true; };
    const deger = isler.map((j) => AGIRLIK[j.onem] || 1);
    let secim = new Set();
    if (n <= 14) {
      let iyi = -1, yuk = Infinity;
      for (let m = 0; m < 1 << n; m++) {
        let v = 0, s = 0, tam = true;
        for (let i = 0; i < n && tam; i++) if (m >> i & 1) { v += deger[i]; s += isler[i].sure; for (const b of bag[i]) if (b < 0 || !(m >> b & 1)) tam = false; }
        if (!tam || v < iyi || (v === iyi && s >= yuk) || !olur((i) => m >> i & 1)) continue;
        iyi = v; yuk = s; secim = new Set(isler.map((_, i) => i).filter((i) => m >> i & 1));
      }
    } else {
      const kapanis = (i, g = new Set()) => { if (g.has(i)) return g; g.add(i); for (const b of bag[i]) { if (b < 0) return null; if (!kapanis(b, g)) return null; } return g; };
      const sira = isler.map((_, i) => i).sort((a, b) => deger[b] / (isler[b].sure + 1) - deger[a] / (isler[a].sure + 1));
      for (const once of [sira, [...sira].sort((a, b) => deger[b] - deger[a])]) {
        const s = new Set(); for (const i of once) { const g = kapanis(i); if (!g) continue; const y = new Set([...s, ...g]); if (olur((k) => y.has(k))) y.forEach((k) => s.add(k)); }
        const top = (x) => [...x].reduce((t, i) => t + deger[i], 0); if (top(s) > top(secim)) secim = s;
      }
    }
    // Sıra: hepsi yetişmeye devam ettiği sürece en önemli olan öne alınır; tahmin yanılırsa en değerlisi çoktan gitmiş olur.
    // Bir hizmet, ona bağlı olanların önemini devralır ve onlardan önce gider; yoksa bağlı olan kapanıp Ankara'da boş yere bekler.
    const kalan = new Set(secim), sira = [], etkin = isler.map((j) => j.onem); let gecen = 0;
    for (let d = true; d;) { d = false; for (const i of secim) for (const b of bag[i]) if (etkin[b] < etkin[i]) { etkin[b] = etkin[i]; d = true; } }
    const bekler = (i) => bag[i].some((b) => kalan.has(b)) ? 1 : 0;
    const oncelik = (a, b) => isler[b].onem - isler[a].onem || isler[a].sure - isler[b].sure || a - b;
    while (kalan.size) {
      const uygun = [...kalan].sort((a, b) => etkin[b] - etkin[a] || bekler(a) - bekler(b) || oncelik(a, b)).find((i) => {
        let t = gecen + isler[i].sure; if (t > isler[i].son) return false;
        for (const k of edf) if (k !== i && kalan.has(k)) { t += isler[k].sure; if (t > isler[k].son) return false; } return true;
      });
      const i = uygun === undefined ? edf.find((k) => kalan.has(k)) : uygun;
      sira.push(isler[i].id); gecen += isler[i].sure; kalan.delete(i);
    }
    const disarida = isler.map((_, i) => i).filter((i) => !secim.has(i)).sort(oncelik).map((i) => isler[i].id);
    return { sira, yetismez: disarida, deger: [...secim].reduce((t, i) => t + deger[i], 0) };
  }

  /* ---------- 3. Ankara açabilir mi? ---------- */
  /** İki şehirde aynı anda çalışan veritabanı, yangından beterdir. Ya İstanbul kapandığını bildirir ya da kirası biter ve üçüncü şehirdeki tanık onaylar. */
  function acabilirMi({ seviye, durduBildirdi, sonKira, simdi, tanik, kira }) {
    if (seviye < 2) return { izin: false, neden: 'Tehlike teyitli değil' };
    if (durduBildirdi) return { izin: true, neden: 'İstanbul kapandığını bildirdi' };
    if (simdi - sonKira <= (kira || AYAR.kira)) return { izin: false, neden: 'İstanbul hâlâ çalışıyor olabilir' };
    return tanik ? { izin: true, neden: 'İstanbul sustu, tanık onayladı' } : { izin: false, neden: 'İstanbul sustu ama tanık da görmüyor' };
  }

  /* ---------- 4. Benzetim ---------- */
  const KABIN = []; for (let y = 0; y < 3; y++) for (let x = 0; x < 6; x++) KABIN.push({ id: 'ABC'[y] + (x + 1), x, y: y * 1.6 });
  /** veri: Ankara'da henüz olmayan kısım (MB); yazma: saniyede oluşan yeni veri (MB). Kurum ve sayılar uydurmadır. */
  const HIZMET = [
    { id: 'kimlik', ad: 'Kimlik ve anahtar', kabin: 'A2', veri: 1500, yazma: 1, onem: 5, bagli: [], acilis: 6 },
    { id: 'odeme', ad: 'Ödeme', kabin: 'B4', veri: 42000, yazma: 20, onem: 5, bagli: ['kimlik'], acilis: 14 },
    { id: 'hasta', ad: 'Hastane kayıtları', kabin: 'C5', veri: 60000, yazma: 9, onem: 5, bagli: ['kimlik'], acilis: 16 },
    { id: 'cagri', ad: 'Acil çağrı', kabin: 'B5', veri: 9000, yazma: 6, onem: 4, bagli: ['kimlik'], acilis: 8 },
    { id: 'mesaj', ad: 'Mesaj kuyruğu', kabin: 'A5', veri: 12000, yazma: 25, onem: 3, bagli: [], acilis: 7 },
    { id: 'site', ad: 'Web sitesi', kabin: 'A6', veri: 7000, yazma: 1, onem: 3, bagli: ['mesaj'], acilis: 5 },
    { id: 'fatura', ad: 'Fatura arşivi', kabin: 'C2', veri: 90000, yazma: 2, onem: 2, bagli: [], acilis: 9 },
    { id: 'rapor', ad: 'Raporlama', kabin: 'C1', veri: 240000, yazma: 4, onem: 1, bagli: ['fatura'], acilis: 20 },
    { id: 'kayit', ad: 'Eski günlükler', kabin: 'B1', veri: 380000, yazma: 3, onem: 1, bagli: [], acilis: 4 },
  ];
  const SENARYO = {
    yangin: { ad: 'Yangın', baslar: 64, kabin: 'B5', yayilma: 48, tutusma: 85 },
    deprem: { ad: 'Deprem', baslar: 8, pga: 0.31, biter: 250 },
    elektrik: { ad: 'Elektrik kesintisi', baslar: 8, ups: 360 },
    yanlis: { ad: 'Bozuk sensör', baslar: 8, kabin: 'A3', yanlis: true },
  };
  function rastgele(tohum) { let a = tohum >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  /** Dünyanın gerçek hali. Motor bunu görmez, yalnızca sensörleri okur; tahmini yanılabilir. */
  function dunya(sen, t, r) {
    const s = t - sen.baslar, k0 = sen.kabin && KABIN.find((k) => k.id === sen.kabin), oku = [], yandi = new Set();
    for (const k of KABIN) {
      const yer = k0 && !sen.yanlis ? s - uzak(k0, k) * sen.yayilma : -Infinity;     // bu kabine alevin geldiği andan beri geçen süre
      if (k0 && !sen.yanlis && yer > sen.tutusma) { yandi.add(k.id); continue; }     // yanan kabinin sensörü de susar
      const isi = 23 + r() * 1.5 + (yer > -40 ? Math.min(420, Math.exp((yer + 40) / 17) * 2) : 0) + (sen.yanlis && k.id === sen.kabin && s >= 0 ? 60 : 0);
      const duman = 0.01 + r() * 0.02 + (yer > -55 ? Math.min(20, Math.exp((yer + 55) / 16) * 0.03) : 0);
      oku.push({ id: 'isi-' + k.id, tur: 'isi', kabin: k.id, deger: isi, zaman: t }, { id: 'dmn-' + k.id, tur: 'duman', kabin: k.id, deger: duman, zaman: t });
    }
    for (let i = 0; i < 3; i++) oku.push({ id: 'sar-' + i, tur: 'sarsinti', deger: sen.pga && s >= 0 && s < 35 ? sen.pga * (0.9 + r() * 0.2) * Math.min(1, (s + 1) / 4) : r() * 0.004, zaman: t });
    if (sen.biter && s > sen.biter) KABIN.forEach((k) => yandi.add(k.id));
    if (sen.ups && s > sen.ups) KABIN.forEach((k) => yandi.add(k.id));
    if (sen.ups && s >= 0) for (let i = 0; i < 2; i++) oku.push({ id: 'ups-' + i, tur: 'ups', deger: Math.max(0, sen.ups - s), zaman: t });
    return { oku: yandi.size === KABIN.length ? [] : oku, yandi };
  }

  /** bant: MB/s. akilli=false: aynı anda başlar ama önem ve süreye bakmadan kabin sırasıyla gönderir. */
  function benzet({ senaryo = 'yangin', bant = 1250, akilli = true, tohum = 1, sure = 700, hizmetler = HIZMET } = {}) {
    const sen = SENARYO[senaryo], r = rastgele(tohum), kare = [], olay = [];
    const H = hizmetler.map((h) => ({ ...h, kalan: h.veri, gitti: 0, durum: 'istanbul', acilir: null, sonKira: 0 }));
    const al = (id) => H.find((h) => h.id === id); let d = null, plan = { sira: [], yetismez: [] };
    const yaz = (t, m, renk) => olay.push({ t, m, renk: renk || '' });
    for (let t = 0; t <= sure; t++) {
      const w = dunya(sen, t, r), eski = d ? d.seviye : 0; d = degerlendir(w.oku, KABIN, t, d);
      if (d.seviye !== eski) yaz(t, d.sebep + (d.seviye === 2 ? '. Tahliye başladı.' : d.seviye === 1 ? '. Kopyalama başladı, hiçbir şey kapatılmadı.' : '.'), d.seviye === 2 ? 'kirmizi' : 'sari');
      for (const h of H) {
        const yok = w.yandi.has(h.kabin);
        if (!yok && (h.durum === 'istanbul' || h.durum === 'gidiyor')) { h.kalan += h.yazma; h.sonKira = t; }
        if (yok && (h.durum === 'istanbul' || h.durum === 'gidiyor')) {
          h.durum = 'yandi'; h.kayipMB = h.kalan; yaz(t, `${h.ad}: kabin kaybedildi, ${gb(h.kalan)} yetişmedi`, 'kirmizi');
        }
      }
      if (d.seviye > 0) {
        let butce = bant; const acik = () => H.filter((h) => h.durum === 'istanbul' || h.durum === 'gidiyor');
        for (let tur = 0; tur < 20 && butce > 0 && acik().length; tur++) {
          const isler = acik().map((h) => ({ id: h.id, onem: h.onem, bagli: h.bagli, sure: h.kalan / Math.max(1, bant - h.yazma), son: (d.son.get(h.kabin) ?? Infinity) - t })), hazir = H.filter((h) => h.durum === 'aciliyor' || h.durum === 'ankara' || h.durum === 'bekliyor').map((h) => h.id);
          if (akilli) plan = planla(isler, hazir); else plan = { sira: acik().sort((a, b) => a.kabin < b.kabin ? -1 : 1).map((h) => h.id), yetismez: [] };
          const h = al([...plan.sira, ...plan.yetismez].find((id) => !(d.seviye === 1 && al(id).kalan <= al(id).yazma + 1e-9))); if (!h) break;
          if (h.durum === 'istanbul') h.durum = 'gidiyor';
          const g = Math.min(butce, h.kalan); h.kalan -= g; h.gitti += g; butce -= g;
          if (h.kalan > 1e-9) break;
          h.kalan = 0;
          if (d.seviye === 2) { h.durum = 'bekliyor'; h.durdu = true; h.hazirT = t; }
          else break;
        }
      }
      for (const h of H) {
        if (h.durum === 'bekliyor' && h.bagli.every((b) => al(b).durum === 'ankara')) {
          const k = acabilirMi({ seviye: d.seviye, durduBildirdi: h.durdu, sonKira: h.sonKira, simdi: t, tanik: true });
          if (k.izin) { h.durum = 'aciliyor'; h.acilir = t + h.acilis; }
        }
        if (h.durum === 'aciliyor' && t >= h.acilir) { h.durum = 'ankara'; h.acildi = t; yaz(t, `${h.ad} Ankara'da açıldı`, 'yesil'); }
      }
      kare.push({ t, seviye: d.seviye, sira: [...plan.sira], yandi: [...w.yandi], isi: Object.fromEntries(w.oku.filter((o) => o.tur === 'isi').map((o) => [o.kabin, Math.round(o.deger)])), sarsinti: Math.max(0, ...w.oku.filter((o) => o.tur === 'sarsinti').map((o) => o.deger)), h: H.map((h) => ({ id: h.id, durum: h.durum, oran: h.gitti / (h.gitti + h.kalan) })) });
    }
    const kurtulan = H.filter((h) => h.durum === 'ankara');
    return { kare, olay, hizmet: H, kurtulan: kurtulan.map((h) => h.id), kayip: H.filter((h) => h.durum === 'yandi').map((h) => h.id), deger: kurtulan.reduce((s, h) => s + AGIRLIK[h.onem], 0), toplam: H.reduce((s, h) => s + AGIRLIK[h.onem], 0) };
  }
  const gb = (mb) => mb >= 1000 ? (mb / 1000).toLocaleString('tr', { maximumFractionDigits: 1 }) + ' GB' : Math.round(mb) + ' MB';

  return { AYAR, AGIRLIK, KABIN, HIZMET, SENARYO, degerlendir, planla, acabilirMi, benzet, gb };
});
