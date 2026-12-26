# Veri Tahliyesi

![CI](https://github.com/sayhakilic61/veri-tahliyesi/actions/workflows/ci.yml/badge.svg)
![Bağımlılık](https://img.shields.io/badge/Ba%C4%9F%C4%B1ml%C4%B1l%C4%B1k-0-0d2433)
![Lisans](https://img.shields.io/badge/Kullan%C4%B1m-%C3%9Ccretsiz-2e7d32)

İstanbul'daki sunucu odasında yangın çıkar ya da deprem olursa, en önemli hizmetleri **insan eli değmeden** Ankara'ya taşır ve orada açar.

**İzle:** https://sayhakilic61.github.io/veri-tahliyesi/

> **EN:** Sensor-triggered data-centre evacuation. Votes on fire, seismic and UPS readings, estimates how long each rack has left, moves the most valuable services first, fences the old site and starts them in the other city. Includes a real controller with signed sensor input, dry-run by default, and an end-to-end test that moves live processes.

![İstanbul'daki kabinler yanarken hizmetler Ankara'da açılıyor](docs/ekran.png)

## Nasıl karar verir?

```mermaid
flowchart LR
    S[Isı, duman, sarsıntı,<br/>UPS sensörleri] --> O{Kaç sensör<br/>aynı şeyi söylüyor?}
    O -->|bir| K[Şüphe: önden kopyala,<br/>hiçbir şeyi kapatma]
    O -->|iki ya da fazla| P[Teyit: her kabinin<br/>kalan süresini tahmin et]
    P --> E[Yetişebilecek en değerli<br/>hizmetleri seç]
    E --> F[İstanbul'da kapat,<br/>son farkı al]
    F --> A[Ankara'da aç,<br/>yanıtını doğrula]
```

- **Önem tek başına yetmez.** Çok önemli ama yetişmeyecek bir hizmet, kurtulabilecek beş hizmetin yolunu kesebilir. Plan önemi, kabinin ateşe uzaklığını, veri miktarını ve hizmetlerin birbirine bağını birlikte hesaplar. 14 hizmete kadar en iyi planı bulur; 400 rastgele durumda kaba kuvvetle karşılaştırılmıştır.
- **Bozuk sensör felaket başlatmaz.** Tek sensör ne ölçerse ölçsün yalnızca önden kopyalama başlar.
- **Hizmet iki şehirde birden çalışmaz.** İstanbul'da kapandığı doğrulanmadan Ankara'da açılmaz.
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
node bin/denetleyici.js --ayar tahliye.json --gercek   # komutları çalıştırır
node bin/denetleyici.js --sensor isi-A1                # sensöre verilecek anahtar
```

3. Sensör ağ geçidi `POST /olcum` adresine `{"id","deger","zaman","sira"}` yollar, gövdenin HMAC-SHA256 imzasını `x-imza` başlığına koyar.
4. `operator` kimliğiyle yollanan `"komut":"dur"` tahliyeyi durdurur, `"devam"` sürdürür. `istanbul` kimliğiyle düzenli gelen mesaj, binanın hâlâ ayakta olduğunu bildirir.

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
- Aynı anda tek hizmet taşınır. İstanbul'a geri dönüş otomatik değildir.
- **Can güvenliği önce gelir.** Yangın alarmı, söndürme sistemi, tahliye planı ve 112'nin yerini tutmaz.

## Test

```bash
node --test tests/*.test.js
```

## Lisans

Ücretsiz kurabilir ve kendi sisteminde (ticari olanlar dahil) kullanabilirsin. Kopyasını ayrı bir ürün ya da depo olarak yayımlamak, satmak veya kendi eserin gibi göstermek izne bağlıdır ve 5846 sayılı FSEK kapsamında suç oluşturabilir. Ayrıntı: [LICENSE](LICENSE).
