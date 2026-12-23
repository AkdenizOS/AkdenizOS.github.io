# Özellik geliştirme

Yeni davranışı oyuncunun gözünden tek cümlede tarif et. Mevcut özellikte değişiklik yaparken korunacak davranışı da belirt. Dosya yolları `campus/` klasörüne göredir.

| Davranış | Başlangıç noktası |
| --- | --- |
| Tuş, dokunma, etkileşim | `game.js` → `gameKey`, `action`, `interact` |
| Kampüs menüleri ve isim kartı | `index.html`, `cove.css`, `cove.js` → `setupCove` |
| Harita ve hızlı seyahat | `campus-map.js`, `game.js` → `travel`, `moveTo` |
| Araç, sürücü ve yolcu pozları | `vehicles.js` → `rigs`, `controls` ve `students.js` |
| Ortak sürüş ve korna | `game.js` → `nearbyDriver`, `roster`, `updatePeers` ve `fleet.js` → `harbor` |
| Öğrenciler | `campus.js` → `walkingRoutes`, `courtyardRoutes`, `studentGreeting`. Tüm öğrenciler `game.js` içinde `followRoute` ile yürür, rastgele durur, etrafa bakar, el sallar veya yön değiştirir. `drawWalkers` yakındaki öğrenciyi seçer ve `greet` selamı işler. NPC’ler lobiye ve haritadaki oyuncu listesine girmez. |
| Karakter görünümü | `appearance.js` → `looks`, `readLook`. Seçim ve kayıt `explore.js`, önizleme kamerası `game.js` → `frameFitting`, modeller `students.js` ve `flight.js` |
| Oyun sesleri | `audio.js` → `gameAudio`, `trafficAudio`, `hornOn`, `setGameVolume`, `engine-worklet.js`, `powertrain.js`, `horns.js` ve `cove.js` |
| Ders, odak süresi, günlük | `app.js`, `timer.js`, `classrooms.js`, `style.css` |
| Ortak durum | Kampüs için `fleet.js`, iki kişilik sayaç için `room.js`. [İletilen alanlar](mimari.md) |

1. Geçici, tarayıcıda saklanan veya diğer oyunculara gönderilen durumdan hangisinin gerektiğini belirle. Ağdan gelen alanları kabul noktasında doğrula.
2. Klavye ve dokunma aynı eyleme ulaşsın. Metin alanı ve açık pencere oyun tuşlarını tetiklemesin. İptal edince kontrol oyuncuya dönsün.
3. Yeni bir çevrimdışı bağımlılık varsa `sw.js` listesini kontrol et. Davranışı ilgili birim testine ve gerekirse `tests/browser.cjs` içine ekle. Paylaşılan bir davranışı ikinci tarayıcıyla da dene.

**Örnek istek** — “Haritada son ziyaret ettiğim yerleri göstereyim. Liste yalnızca bu tarayıcıda kalsın. Yenilemede ve boş listede davranışı doğrula.”
