# Akdeniz Kampüsü

Akdeniz Üniversitesi yerleşkesinde yürüyebilir, araçla gezebilir ve arkadaşlarınla aynı araca binebilirsin. Mühendislik Fakültesi’nde derslikler ve odak sayacı bulunur.

## Başlat

Mac’te `Kampus.command` dosyasına çift tıkla. Python 3 ile çalışan yerel sunucu [kampüsü](http://127.0.0.1:48173/campus/) Comet’te açar. Tarayıcı açmadan başlatmak için `./Kampus.command --no-open` çalıştır. Sunucuyu durdurmak için başlattığın terminalde Control+C kullan.

- [Oyun rehberi](docs/oyun.md) kontrolleri, ortak sürüşü ve derslikleri anlatır.
- [Topluluk katkısı](docs/topluluk.md) oyun içi öneri ve agent ile PR akışını anlatır.
- [AGENTS.md](AGENTS.md) optimizasyon ve düzeltme, dünya detaylandırma veya özellik geliştirme için ilgili kod ve testlere yönlendirir.
- [Mimari](docs/mimari.md) çizim, yerel kayıtlar, ses ve çok oyunculu veri akışını açıklar.
- [Kaynaklar](docs/kaynaklar.md) harita verisinin nasıl üretildiğini, görsel referansları ve tahmini ölçüleri açıklar.

## Testler

Bu klasörde Node.js 22 ile çalıştır.

```sh
node --experimental-default-type=module --test 'tests/*.test.mjs'
```

Tarayıcı testleri için Chrome ve çalışan yerel sunucu gerekir. Playwright ve PeerServer’ı geçici bir dizine kur. `TEST_ROOM=local` çok oyunculu senaryolarda eşleştirme sunucusunu yerelde başlatır. WebRTC kanalları gerçektir. `TEST_ROOM=1` ile dış eşleştirme servisini deneyebilirsin. 20 istemcili test daima yerel eşleştirme kullanır.

```sh
test_dir=$(mktemp -d)
npm install --prefix "$test_dir" playwright peer
NODE_PATH="$test_dir/node_modules" node --test tests/browser.cjs
NODE_PATH="$test_dir/node_modules" TEST_ROOM=local node --test tests/browser.cjs
```

## Yayın

Yayın hedefi `https://akdenizos.org/campus/`. Oyun bu klasörden doğrudan yayınlanır, `main` dalına gönderilen değişiklik siteye çıkar. Derleme gerekmez. Çevrimdışı dosya listesi `sw.js` içindedir.
