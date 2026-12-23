# Dünya detaylandırma

Çalışılacak konumu ve bakış açısını belirle. [Harita ve görsel kaynakları](kaynaklar.md) içinden o bölümü seç. Plan, fotoğraf ve tahmini ölçüleri ayır. Dosya yolları `campus/` klasörüne göredir.

| Bölge | Model ve davranış |
| --- | --- |
| Mühendislik avlusu, basamaklar, kantin | `faculty.js` içinde `staircase`, `courtHeight`, `constrainCourt`, `tables`, `seats`. Avlu eşyaları ayrıca `campus-models.js` içinde. |
| Koridor ve derslik | `interior.js` görünümü, `classrooms.js` kapıları ve yürünebilir alanı belirler. |
| Olbia, Yakut | `olbia.js` içinde `olbiaModel`, `storefronts`, `cafeBlocked`. Yakut için `campus-models.js` içinde `yakut`. |
| Teknokent, giriş kapıları | `teknokent.js`, `gates.js` ve `campus.js` içindeki varış noktaları |
| Çatılar ve iç avlular | `roofs.js` içinde `roofDeck`, `courtyards`. Kaynaklar `docs/campus-references.md` içinde. |
| Genel binalar, bitki ve yollar | `campus-models.js` → `buildingModel` ve `campus.js` → `vegetation`, `roadSurface` |
| Karakterler | `students.js` modeli, `game.js` içindeki `followRoute` yürüyüşü belirler. |

- Metre kullan. +X kuzey, +Z doğu, Y yükseklik. `campus-map.js` haritaya yansıtır. OSM kimliğini veya etiketi arayarak ilgili tek kaydı bul.
- Geometri ile `slide`, `canDrive`, `cameraGap` ve gerekiyorsa `stops` uyumunu kontrol et. Ayrıntılı çizimi yakın mesafeyle sınırla.
- Ağaçlar `campus-trees.js` içindeki uydu verisinden gelir, elle veya rastgele ağaç ekleme. Harita verisi veya otobüs güzergâhı değişirse `tools/trees.py` ile yeniden üret.
- Harita verisi değişiyorsa `tools/campus.py` üretimini `campus/` klasöründen çalıştır. Mühendislik kanatları belirli poligon köşelerine bağlıdır. Üretimden sonra şekli ve kapı erişimini doğrula.
- `tests/campus.test.mjs` ile kontrol et. Haritadan bölgeye git, yaya ve araçla yaklaş. Uzak silüeti, yakın cepheyi ve ters açıdaki kamerayı incele.

**Örnek istek** — “Yakut Çarşısı’nın giriş kemerlerini verdiğim fotoğrafa göre detaylandır. Dükkânlara erişimi ve uzaktan görünümü kontrol et.”
