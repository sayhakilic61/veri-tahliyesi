#!/usr/bin/env bash
# ornek/tahliye-izin.conf dosyasını gerçek systemd ile dener. Yalnızca atılabilir makinede (CI) çalıştır.
set -euo pipefail
cd "$(dirname "$0")/.."
K=$(mktemp -d); D=/etc/systemd/system/tahliye-deneme.service; NODE=$(command -v node); PORT=8791; PID=
export TAHLIYE_ANAHTAR=yalnizca-deneme-icin-uydurma-anahtar-0001
temizle() { [ -z "$PID" ] || kill "$PID" 2>/dev/null || true; sudo systemctl stop tahliye-deneme 2>/dev/null || true; sudo rm -rf "$D" "$D.d"; sudo systemctl daemon-reload; rm -rf "$K"; }
trap temizle EXIT
hata() { echo "HATA: $1"; sudo journalctl -u tahliye-deneme --no-pager -n 30; exit 1; }

"$NODE" -e "const a=require('./ornek/tahliye.json'),fs=require('fs');a.durumDosyasi='$K/durum.json';for(const h of a.hizmetler)delete h.olc;fs.writeFileSync('$K/ayar.json',JSON.stringify(a))"
( umask 077; echo "TAHLIYE_IZIN=$("$NODE" bin/denetleyici.js --sensor izin)" > "$K/izin.env" )
printf '[Service]\nExecStart=/bin/sleep 600\n' | sudo tee "$D" >/dev/null
sudo mkdir -p "$D.d"
sed -e "s#/usr/bin/node#$NODE#" -e "s#/opt/veri-tahliyesi#$PWD#" -e "s#https://denetleyici.ornek#http://127.0.0.1:$PORT#" -e "s#/etc/tahliye/izin.env#$K/izin.env#" -e 's#RestartSec=15#RestartSec=2#' ornek/tahliye-izin.conf | sudo tee "$D.d/tahliye-izin.conf" >/dev/null
sudo systemctl daemon-reload

denetleyici() {  # $1: durum dosyasının içeriği
  [ -z "$PID" ] || { kill "$PID"; wait "$PID" 2>/dev/null || true; }
  echo "$1" > "$K/durum.json"; "$NODE" bin/denetleyici.js --ayar "$K/ayar.json" --gercek --port $PORT >"$K/kayit" 2>&1 & PID=$!
  for _ in $(seq 50); do curl -fs "http://127.0.0.1:$PORT/durum" >/dev/null && return; sleep 0.1; done; cat "$K/kayit"; hata 'denetleyici açılmadı'
}
durum() { systemctl is-active tahliye-deneme || true; }

denetleyici '{"seviye":0,"hizmet":{"odeme":"istanbul"},"kilit":[]}'
sudo systemctl start tahliye-deneme; [ "$(durum)" = active ] || hata 'izin varken açılmadı'; echo 'tamam: izin varken açılır'
sudo systemctl stop tahliye-deneme

denetleyici '{"seviye":2,"tur":"yangin","fren":true,"hizmet":{"odeme":"ankara"},"kilit":["odeme"]}'
sudo systemctl start tahliye-deneme || true; sleep 5; [ "$(durum)" = inactive ] || hata "kilitliyken durum: $(durum)"; echo 'tamam: kilitliyken açılmaz ve yeniden denemez'

kill "$PID"; wait "$PID" 2>/dev/null || true; PID=
sudo systemctl start tahliye-deneme || true; sleep 1; [ "$(durum)" != active ] || hata 'denetleyici yokken açıldı'; echo 'tamam: denetleyici yokken açılmaz'
denetleyici '{"seviye":0,"hizmet":{"odeme":"istanbul"},"kilit":[]}'
for _ in $(seq 20); do [ "$(durum)" = active ] && break; sleep 0.5; done; [ "$(durum)" = active ] || hata 'denetleyici dönünce kendiliğinden açılmadı'; echo 'tamam: denetleyici dönünce kendiliğinden açılır'
