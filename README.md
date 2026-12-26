# Veri Tahliyesi

![CI](https://github.com/sayhakilic61/veri-tahliyesi/actions/workflows/ci.yml/badge.svg)
![Bağımlılık](https://img.shields.io/badge/Ba%C4%9F%C4%B1ml%C4%B1l%C4%B1k-0-0d2433)
![Lisans](https://img.shields.io/badge/Kullan%C4%B1m-%C3%9Ccretsiz-2e7d32)

İstanbul'daki sunucu odasında yangın çıkar ya da deprem olursa, en önemli hizmetleri **insan eli değmeden** Ankara'ya taşır ve orada açar.

**İzle:** https://sayhakilic61.github.io/veri-tahliyesi/

> **EN:** Sensor-triggered data-centre evacuation. Votes on fire, seismic and UPS readings, estimates how long each rack has left, moves the most valuable services first, locks them at the old site and starts them in the other city. Both sites ask the controller for a signed permission before starting a service, so a rebooted old server stays closed. Includes a real controller with signed sensor input, dry-run by default, and an end-to-end test that moves live processes.

![İstanbul'daki kabinler yanarken hizmetler Ankara'da açılıyor](docs/ekran.png)

## Nasıl karar verir?

```mermaid
flowchart LR
    S[Isı, duman, sarsıntı,<br/>UPS sensörleri] --> O{Kaç sensör<br/>aynı şeyi söylüyor?}
    O -->|bir| K[Şüphe: önden kopyala,<br/>hiçbir şeyi kapatma]
    O -->|iki ya da fazla| P[Teyit: her kabinin<br/>kalan süresini tahmin et]
    P --> E[Yetişebilecek en değerli<br/>hizmetleri seç]
    E --> F[Kilitle, İstanbul'da kapat,<br/>son farkı al]
    F --> D[Kopyayı doğrula,<br/>eski erişimi kes]
    D --> A[Ankara'da aç,<br/>yanıtını doğrula]
```

- **Önem tek başına yetmez.** Çok önemli ama yetişmeyecek bir hizmet, kurtulabilecek beş hizmetin yolunu kesebilir. Plan önemi, kabinin ateşe uzaklığını, veri miktarını ve hizmetlerin birbirine bağını birlikte hesaplar. 14 hizmete kadar en iyi planı bulur; 400 rastgele durumda kaba kuvvetle karşılaştırılmıştır.
- **Bozuk sensör felaket başlatmaz.** Tek sensör ne ölçerse ölçsün yalnızca önden kopyalama başlar.
- **Ankara, İstanbul kapanmadan açılmaz.** Kapandığı doğrulanamazsa karar insana kalır.
- **Kapanan hizmet geri gelmez.** Hizmet durdurulmadan önce kilitlenir ve kilit diske yazılır. İstanbul'daki sunucu yeniden başlarsa önce denetleyiciye sorar ve "hayır" yanıtı alır. Bunun için aşağıdaki açılış iznini iki şehirde de kurmalısın.
- **Bozuk kopyayı açmaz.** `dogrula` komutu verirsen iki taraftaki veri karşılaştırılmadan Ankara açılmaz.
- **Eski tarafın erişimini keser.** `kes` komutu verirsen İstanbul'un depolama ya da ağ erişimi kesilmeden Ankara açılmaz. İkisi de beş kez başarısız olursa karar insana kalır.
- **Kalan farkı ölçer.** Her hizmetin Ankara'da eksik olan verisini 30 saniyede bir ölçer, yazma hızını çıkarır ve sıralamayı buna göre günceller. Ölçüm bozulur ya da eskirse ayardaki tahminden daha iyimser davranmaz.
- **Eksik veriyle kendiliğinden açmaz.** İstanbul susar ve son yazılanlar alınamazsa durur, kararı insana bırakır.

Benzetimdeki 63 denemede (üç olay, yedi hat hızı) bu plan, kabin sırasıyla taşımaya göre 48 kez daha çok değer kurtardı, 14 kez eşit kaldı, 1 kez geride kaldı. Geride kaldığı durumda yangın tahmin edilenden hızlı yayılmıştı.

## Gerçekten taşıdığını gör

Node.js 22 yeterli, kurulum yok:

```bash
git clone https://github.com/sayhakilic61/veri-tahliyesi && cd veri-tahliyesi
node ornek/dene.js
```

Bilgisayarında küçük bir "İstanbul" ve "Ankara" kurar, sahte yangın ölçümü yollar ve çalışan üç uygulamayı taşır. Test, taşınan dosyaların birebir aynı olduğunu ve son yazılan kaydın bile kaybolmadığını denetler.

## Kendi sistemine kur

1. `ornek/tahliye.json` dosyasını kopyala; kabinlerini, sensörlerini, hizmetlerini ve komutlarını yaz. Komutlar kendi araçların olabilir: rsync, veritabanı çoğaltma, kubectl, DNS güncelleme.
2. Denetleyiciyi **Ankara'da ya da üçüncü bir şehirde** başlat. Yanan bina kendi tahliyesini yönetemez.

```bash
export TAHLIYE_ANAHTAR=$(openssl rand -hex 32)
node bin/denetleyici.js --ayar tahliye.json            # prova: komutları yalnızca yazar
node bin/denetleyici.js --ayar tahliye.json --gercek --ilk-kurulum   # ilk kez: komutları çalıştırır
node bin/denetleyici.js --ayar tahliye.json --gercek   # sonraki açılışlar
node bin/denetleyici.js --sensor isi-A1                # sensöre verilecek anahtar
```

3. Sensör ağ geçidi `POST /olcum` adresine `{"id","deger","zaman","sira"}` yollar, gövdenin HMAC-SHA256 imzasını `x-imza` başlığına koyar.
4. `operator` kimliğiyle yollanan `"komut":"dur"` tahliyeyi durdurur, `"devam"` sürdürür. `istanbul` kimliğiyle düzenli gelen mesaj, binanın hâlâ ayakta olduğunu bildirir.

### Açılış izni (kilit)

İki şehirde de hizmet açılmadan hemen önce `bin/izin.js` çalışmalı. systemd için hazır ek dosya: [`ornek/tahliye-izin.conf`](ornek/tahliye-izin.conf).

```bash
node bin/denetleyici.js --sensor izin        # sunuculara verilecek anahtar (TAHLIYE_IZIN)
node bin/izin.js --adres https://denetleyici.ornek --hizmet odeme --yer istanbul
```

Çıkış kodu 0 ise açılabilir, 1 ise açılamaz, 255 ise yanıt alınamamıştır ve hizmet yine açılmaz. Kilidi yalnızca `operator` kaldırır:

| Komut | Ne zaman |
|---|---|
| `{"komut":"ankarada-ac","hizmet":"odeme","istanbulKapali":true}` | Karar insana kaldı ve İstanbul'un kapalı olduğundan eminsin |
| `{"komut":"normale-don","ankaraKapali":true}` | Tehlike geçti, Ankara kapatıldı, veri İstanbul'a geri alındı |

### Doğrulama ve erişimi kesme

```json
"dogrula": ["node", "ornek/dogrula-rsync.js", "yedek@istanbul.ornek:/srv/odeme/", "/srv/odeme/"],
"kes": ["/opt/araclar/istanbul-erisimini-kes", "odeme"]
```

`dogrula` dosyaların özetini karşılaştırır; büyük veride uzun sürer ve hizmet bu sırada kapalıdır. `kes` için kendi aracını yaz: depolama iznini kaldırmak, switch portunu ya da güvenlik duvarı kuralını kapatmak gibi. İşi bittiğinde 0 ile çıkmalıdır. Normale dönerken erişimi yeniden açmak insanın işidir.

### Veri farkını ölçme

Hizmete `olc` komutu ekle; Ankara'da eksik olan veriyi MB olarak tek sayı yazmalı. rsync için hazır örnek: [`ornek/olc-rsync.js`](ornek/olc-rsync.js). Veritabanında çoğaltma gecikmesini veren kendi sorgunu kullan. Aralık `olcAralik` ile değişir, sonuç `GET /durum` yanıtında görünür.

## Güvenlik

- Tahliye sistemi, kötü niyetli biri için de bir kapatma düğmesidir. Bu yüzden her sensörün ayrı anahtarı vardır; biri çalınırsa yalnızca onun oyu taklit edilir ve tek oy tahliye başlatmaz.
- Sensörün türü ve yeri mesajdan değil ayar dosyasından okunur. Eski ve yinelenen mesaj reddedilir.
- Komutlar kabuk olmadan, sabit listeyle çalışır; mesajdan komuta hiçbir şey geçmez. Varsayılan kip provadır.
- Yalnızca `127.0.0.1` dinlenir. Dışarı açacaksan önüne TLS koy.

## Sınırlar

- **Sürekli çoğaltmanın yerini tutmaz.** 10 Gbit/sn hatla 10 TB iki saatten uzun sürer. Önemli veri önceden Ankara'ya çoğaltılmış olmalı; tahliye yalnızca kalan farkı taşımalıdır.
- Gerçek sensörle, gerçek yangında ya da iki gerçek veri merkezi arasında denenmedi. Aynı bilgisayardaki süreçlerle ve benzetimle denendi.
- Eşikler ve yayılma hızı örnektir. Yangın, elektrik ve yapı uzmanları belirlemeli, düzenli tatbikat yapılmalıdır.
- Büyük depremde hat ilk saniyelerde kopabilir. O zaman yalnızca önceden çoğaltılmış veri kalır.
- **Kilit, izne uyan sunucuyu durdurur.** `izin.js` kurulmamışsa ya da biri hizmeti elle açarsa engelleyemez. Kritik veritabanında `kes` komutuyla depolama ya da ağ düzeyinde kesme (fencing) de kurulmalı.
- Denetleyici kapalıyken çalışan hizmet etkilenmez, ama kapanmış bir hizmet yeniden açılamaz. Denetleyiciyi ve durum dosyasını yedekle; denetleyicinin kendisi yedekli çalışmaz.
- systemd ek dosyası CI'da gerçek systemd ile denenir: izin varken açılır, kilitliyken ve denetleyici yokken açılmaz. Sunucunun kendisi yeniden başlatılarak denenmedi. `kes` komutu gerçek depolama ya da ağ cihazıyla denenmedi.
- rsync ölçümü değişen dosyanın tamamını sayar; büyük dosyadaki küçük değişiklikte gerçekten yüksek çıkar.
- Aynı anda tek hizmet taşınır. İstanbul'a geri dönüşte veriyi geri almak insanın işidir.
- **Can güvenliği önce gelir.** Yangın alarmı, söndürme sistemi, tahliye planı ve 112'nin yerini tutmaz.

## Test

```bash
node --test tests/*.test.js
bash tests/systemd.sh      # yalnızca atılabilir bir Linux makinesinde: sudo ile deneme servisi kurar ve siler
```

## Lisans

Ücretsiz kurabilir ve kendi sisteminde (ticari olanlar dahil) kullanabilirsin. Kopyasını ayrı bir ürün ya da depo olarak yayımlamak, satmak veya kendi eserin gibi göstermek izne bağlıdır ve 5846 sayılı FSEK kapsamında suç oluşturabilir. Ayrıntı: [LICENSE](LICENSE).
