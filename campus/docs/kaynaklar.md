# Kampüs verisi ve model

Kampüs sınırı, bina izleri, yollar ve açık alanlar [© OpenStreetMap katkıda bulunanlar](https://www.openstreetmap.org/copyright) verisinden türetilmiştir. [Kampüs sınırı](https://www.openstreetmap.org/way/228253048) ile kırpılan veri kümesi ODbL 1.0 kapsamındadır. `tools/campus.py` dosyasının başında yeniden üretim komutları bulunur. `campus-data.js` koordinatları Mühendislik avlusu yakınındaki 36.896638, 30.6500618 noktasına göre metre cinsindendir. Bu referans `project()` içinde (9,5 m, 24 m) noktasına taşınır. X kuzeye, Z doğuya artar. Oyun çalışırken harita servisine istek gitmez.

- [Üniversitenin yerleşim planı](https://yapi.akdeniz.edu.tr/tr/kampus_vaziyet_plani-2270) ve [adres rehberi](https://oidb.akdeniz.edu.tr/tr/birim_yerleske_adresleri-3067) yapı adları için referanstır. 211 yapı poligonunun 18'inde kat veya yükseklik bilgisi var. Diğer yükseklikler, bitkiler, bazı avlular, yol genişlikleri ve dış cephe ayrıntıları yaklaşık modellenir. Arazi düzdür. Sınıflar ve koridor oyun için tasarlanmıştır.
- Olbia'da [Archnet yerleşim planı ve arşiv fotoğrafları](https://www.archnet.org/sites/4644), [AKDN](https://the.akdn/en/how-we-work/our-agencies/aga-khan-trust-culture/akaa/olbia-social-centre) ve [çarşı fotoğrafları](https://x.com/odokaancorbaci/status/1746989914925732149) kullanıldı. Dükkân isimleri dekoratiftir. Yakut'un [giriş](https://onedio.com/haber/fotograflarla-akdeniz-universitesi-556586) ve [avlu](https://antalyacityzone.com/sehrini-tani/akdeniz-universitesinin-mutlaka-bilinmesi-gereken-7-ozelligi/79) görselleri çift kemer, tabela ve su kanallarına referans oldu.
- [Üniversitenin oryantasyon planı](https://webis.akdeniz.edu.tr/uploads/1111/content/Oryantasyon/2024/2024%20ORYANTASYON.pdf#page=3) kampüs girişlerinin adlarına, yol verisi konumlarına referanstır. [Meltem’in dalgalı saçağı](https://www.buyukantalya.com/haber/Yeni-Rektor-Ozkan-in-Talimatiyla-AU-Meltem-Kapisi-Aciliyor/98635) ile [Uncalı’nın taş kapısı](https://www.akdenizmanset.com.tr/au-de-bati-kapisi-kapandi) ve [cephe süslemeleri](https://www.antalyagundem.com.tr/antalya-akdeniz-universitesinden-israrla-transit-gecisi-kullanmak-isteyenler-trafigi-kilitliyor) için fotoğraflardan yararlanıldı. Kuzey 2'nin yeri ve görünümü, Toros ve Teknokent kapılarının cepheleri yaklaşık tasarlandı.
- Teknokent cepheleri için [Ar-Ge 1](https://www.antalyateknokent.com.tr/Upload/File/2019/8/26/arge13.jpg), [Ar-Ge 2](https://www.antalyateknokent.com.tr/Upload/File/2020/2/4/arge24.jpg) ve [Ar-Ge 4](https://www.antalyateknokent.com.tr/Upload/File/2024/12/18/arge44.jpg) fotoğraflarına bakıldı. Ar-Ge 4'ün konumu tahminidir. [Hastane galerisi](https://hastane.akdeniz.edu.tr/en/photo_gallery-12351) ile [kütüphane](https://kutuphane.akdeniz.edu.tr/) de cephe çalışmalarına referans oldu.

## Ağaçlar

Ağaçların yeri, boyu ve taç genişliği Meta ile World Resources Institute'un [ağaç örtüsü yükseklik haritasından](https://registry.opendata.aws/dataforgood-fb-forestsv2/) türetilir. Lisansı CC BY 4.0. `tools/trees.py` bu haritadan `campus-trees.js` dosyasını üretir. Komutlar dosyanın başındadır.

- Kampüsün uydu görüntüleri 5 Mayıs ve 24 Kasım 2018 tarihli. Sonradan dikilen, kesilen veya büyüyen ağaçlar bu veride yoktur.
- Üç metreden kısa bitkiler alınmaz. Sık koruda bitişik taçlar tek ağaç sayılabilir.
- Harita OSM izlerine göre yaklaşık 6 metre kaydırılır. Yola veya binaya denk gelen gövde en fazla 4 metre yana alınır, yer yoksa ağaç çıkarılır.
- Veride tür bilgisi yoktur. Boyuna göre dar taçlı ağaçlar iğne yapraklı, diğerleri geniş yapraklı çizilir. Bu ayrım tahmindir. Palmiyeler yalnızca [görüntülerde palmiye görünen sıralarda](../../docs/campus-references.md#palmiyeler) çizilir.
- Ceypark halkası, Olbia ve Mühendislik avlusu kendi modellerindeki bitkileri kullanır.

## Tasarım kaynakları

Katkı formundaki GitHub, Claude Code ve Codex simgeleri [Lobe Icons](https://github.com/lobehub/lobe-icons/tree/master/packages/static-svg/icons) koleksiyonundan alınır. MIT lisansı `assets/LobeHub-LICENSE.txt` dosyasındadır.

AkdenizOS palmiye işareti ve Lora ile Manrope yazı tipleri ana projenin `assets/` dizininden alınır. Yazı tipi ve PeerJS lisansları bu uygulamanın `assets/` dizinindedir. Yelkenli SVG olarak çizilmiştir. [Forest](https://forestapp.cc/) birlikte odaklanma ve ilerleme fikrine, [Focus To-Do](https://www.focustodo.cn/) konu seçimi ve süre kaydına esin verdi.

<details>
<summary>Kıyı illüstrasyonlarının üretim metinleri</summary>

Yerleşik ImageGen aracıyla üretilen dört görsel WebP olarak saklanır. Dikey kompozisyon ve yatay gece sahnesi yatay gündüz resmini, dikey gece sahnesi dikey gündüz resmini referans alır.

**assets/kiyi.webp**

> Use case: illustration-story. Paint one exquisitely crafted wide 16:10 landscape illustration, edge to edge bleed, no text, for a relaxing Mediterranean study timer scenery. A tranquil Antalya bay in glowing warm late afternoon sun. Luxurious hand-painted anime background art meets vintage coastal travel poster, tactile dry gouache brushwork, nuanced layered shapes and subtle paper grain, beautiful natural colors. Intentional expansive and asymmetric composition. Top 65% of the frame is spacious luminous sky, a clear light powder blue at top grading to pale buttery ivory and warm apricot near horizon. Billowing sunlit soft white and pale peach clouds towards the sides only. Keep the large middle of the image completely open, bright and very quiet. Tiny graceful dark gulls soaring in a small group off center left in sky. Horizon two thirds down. Left edge and lower left have breathtaking layered blue and hazy lilac jagged Taurus mountain cliffs descending behind a tiny warm old Mediterranean harbor town with terracotta tile roofs, cypresses, palms and white stone houses. Far right edge a distinct picturesque cream lighthouse with a red top, sunlit golden rocky headland and beautiful dark pine trees, confined to rightmost quarter. Very bottom corners framed with a hint of dark teal pine branches and colorful pink bougainvillea. Bottom third is luminous turquoise and rich marine blue sea, calm with horizontal painterly ripples of light, glittering golden sun reflections. Keep middle 65% of sea completely open water. No visible sun disk. Absolutely no boats, no people, no UI, no lettering, no signs, no border. Full frame detailed professional animation background art.

**assets/kiyi-dikey.webp**

> Make a portrait 9:19.5 phone wallpaper adaptation of this exact painted scenery. Keep same gouache texture, linework, colors, light and character. Recompose the harbor so it feels natural on a tall narrow screen. Very important: the entire upper 62 percent is open empty pale powder blue sky blending to creamy apricot with clouds on the far edges, bright quiet center clear for later typography. No tree in the top left corner. Place gulls high at left edge. Keep horizon about 69% down from the top. In lower third show the layered receding blue Taurus mountains low on left, tiny red roof old town at bottom left, white and red lighthouse on pine headland at right, glistening turquoise water, colorful bougainvillea at very bottom corners. Leave plenty of open sea. No boat, no typography, no people or UI elements. Full bleed background illustration.

**assets/gece.webp**

> Relight this exact handpainted Mediterranean scenery at night, keep the exact wide aspect, all scale, details and composition. Beautiful deep sapphire and indigo clear dark night sky with scattered tiny glistening stars, a slender warm crescent moon high on the RIGHT side, luminous violet clouds near horizon. The lighthouse lantern glows, quaint golden windows of the town light up, dark shimmering blue teal water reflecting moonlight and the orange gold lights on shore, soft lavender silhouettes of mountains. No gulls. Keep the large middle part of the sky very simple dark blue, clear for white text to be added later. Same gouache style and paper grain as input. No boats, text, graphics, people or UI.

**assets/gece-dikey.webp**

> Repaint this exact portrait wallpaper as a serene deep sapphire night. Preserve composition, all subjects, their exact sizes and placement and the very tall aspect. Same gouache painting as input. Brilliant deep navy and indigo sky, with a scattering of delicate stars, a little warm crescent in upper LEFT at 14% from top instead of gulls, violet clouds near horizon, keep the middle sky deep and dark. Lighthouse lantern lit, warm golden windows in town, dark blue moonlit water with shimmering gold and silvery reflections, flowers and mountains at night. No boats, no people, no letters, no UI.

</details>
