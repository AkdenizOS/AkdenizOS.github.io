# Optimizasyon ve düzeltme

İlk adım, sorunu aynı koşullarda tekrar edebileceğin en kısa rotayı bulmak. Dosya yolları `campus/` klasörüne göredir.

| Belirti | İncelenecek kod | Test |
| --- | --- | --- |
| Koşu, fren, dönüş, kare hızına bağlı mesafe | `game.js` → `advance`, `walkStep`, `vehicles.js` → `driveStep` | `motion.test.mjs` |
| Görüntü takılması, fazla çizim, GPU belleği | `campus.js` → `outdoor`, `world.js` → `renderer`, `mesh` | `campus.test.mjs`, Chrome performans kaydı |
| Duvar, basamak, kamera | `campus.js` → `slide`, `canDrive`, `cameraGap` ve ilgili model | `campus.test.mjs` |
| Diğer oyuncuların hareketi veya bağlantısı | `game.js` → `transmit`, `drawActors`, `fleet.js` | `fleet.test.mjs`, çok oyunculu tarayıcı testi |

Yavaşlıkta aynı cihaz, pencere, grafik ayarı ve kamerayla karşılaştır. İlk yüklemeyi ısınmış sahneden ayrı ölç. Örneğin Mühendislik avlusunda kamerayı döndür, sonra Olbia vitrinleri boyunca yürü. Kare süresinin ortanca ve 95. yüzdelik değerlerini karşılaştır. Görüntü kalitesini aynı kadrajda kontrol et.

Davranış hatasında bozulan kuralı test et. Örneğin sabit hızla gidilen yol geçen süreyle orantılı olmalı. `frameTime` uzun duraklamayı sınırlar, `advance` çarpışmaları küçük adımlarda kontrol eder. Bu sınırları test koşullarında belirt.

**Örnek istek** — “Olbia’ya araçla yaklaşırken oluşan takılmayı ölç. Aynı rotada vitrin ayrıntılarını koruyarak iyileştir ve kare sürelerini karşılaştır.”
