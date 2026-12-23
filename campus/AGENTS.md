# Akdeniz Kampüsü

Kullanıcının isteğinden bir ana iş türü seç. İlgili satırdan başla. İkinci alanı yalnızca değişiklik onu etkiliyorsa aç. Çalışma dizini bu dosyanın bulunduğu klasördür.

| İş | İlk bakılacak yer | Doğrulama |
| --- | --- | --- |
| [Optimizasyon ve düzeltme](docs/optimizasyon.md) | Belirtiyi tekrar et. Hareket için `game.js`, çizim için `world.js`. | Aynı koşulda ölçüm veya hatayı yakalayan test |
| [Dünya detaylandırma](docs/dunya.md) | İlgili bölgenin modelini ve geçiş sınırlarını bul. | Yakın ve uzak görünüm, yaya ve araç geçişi |
| [Özellik geliştirme](docs/ozellik.md) | Kullanıcı eylemini, durumun sahibini ve kimlerin göreceğini belirle. | Başarı, iptal ve yeniden giriş |

## Kapsam

- Oyunun tek kopyası bu klasördür ve doğrudan yayınlanır. `tests/`, `tools/` ve `docs/` oyuna yüklenmez. Yayın istendiğinde [yayın sınırını](README.md#yayın) kontrol et.
- Kodu önce simge veya bölge adıyla ara. `campus-data.js` üretilir. Tamamını, `assets/` altındaki kütüphaneleri veya tüm belgeleri bağlama alma.
- Kampüste serbest dolaşım, fakültede derslikler ve odak kontrolleri var. Dışarı çıkınca çalışan sayaç sürer. Ders isimleri kişiseldir. Değişiklik ilgiliyse [veri akışına](docs/mimari.md) bak.
- Çalışmalar arasında kalan kararları ait oldukları rehberde tut. Görev günlüğü, sohbet özeti veya ikinci bir kural dosyası üretme.

## Kontrol

Önce ilgili testi, sonra `node --experimental-default-type=module --test 'tests/*.test.mjs'` komutunu çalıştır. Görsel veya etkileşim değişikliklerinde [tarayıcı testlerini](README.md#testler) kullan. Sonuçta değişikliği, kanıtı ve kontrol edilemeyen noktaları kısaca yaz.
