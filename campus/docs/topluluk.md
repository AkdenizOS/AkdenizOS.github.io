# Kampüse katkı

Oyunda **Katkıda bulun** düğmesini aç. Fakülte içindeysen sol üstteki **Akdeniz Kampüsü** menüsünü kullan. Öneri göndermek için geliştirme yapmak gerekmez.

| Seçim | Oyuncunun vereceği bilgi | Agent için kontrol |
| --- | --- | --- |
| Hata bildir | Yapılan işlem, gerçekleşen ve beklenen sonuç | [Optimizasyon ve düzeltme](optimizasyon.md) |
| Harita | Bölge ve düzeltilecek detay | [Dünya detaylandırma](dunya.md) |
| Yeni özellik | Kullanıcı eylemi ve beklenen davranış | [Özellik geliştirme](ozellik.md) |

GitHub başlıkları hata bildirimlerinde `bug:`, harita önerilerinde `map-improvements:`, yeni özelliklerde `new-feature:` ile başlar.

Kampüs önerilerinde hata için 🐞 Bug (Bug), harita için 🗺️ Map improvements (Task), özellik için ✨ New feature (Feature) kullanılır. GitHub formları etiketi ekler. `campus-category.yml` başlığa veya form etiketine göre eksik etiketi ve türü tamamlar. Misafir yayıncısı iki alanı da issue açılırken atar.

## Konum ve referanslar

Form açılırken oyun konumu sabitlenir. Issue ve prompt her seferinde bu konumu içerir. Form yeniden açılırsa yeni konum alınır. Gönderilen önerinin promptu kendi konumunu korur.

- X ve Z yatay eksenlerdir, Y yüksekliği gösterir. Birim metredir. Karakter ve kamera yönü radyandır. Dışarıda en yakın kampüs noktası, içeride koridor veya derslik numarası yer alır. Araç türü ve yolcu koltuğu da kayda dahildir.
- Konum için GPS, takma ad, sohbet veya kişisel ders adı kullanılmaz. Kullanıcının yazdığı metin ve eklediği bağlantı herkese açık olabilir.
- Her kategoride isteğe bağlı bir HTTPS bağlantısı veya fotoğraf eklenebilir. Sekme değiştirmek ekleri temizlemez. **Fotoğraf ekle** ile en fazla 10 MB boyutunda JPG, PNG veya WebP seç. **Misafir olarak gönder** görseli tarayıcıda JPEG olarak sıkıştırıp öneriyle birlikte gönderir. Fotoğraf GitHub Releases alanında herkese açık saklanır. Issue bağlantısı doğrulanınca geçici kopya D1’den silinir. Göndermeden prompt kopyalarsan asistanına fotoğrafı ayrıca ekle.

## Issue ve PR

**Misafir olarak gönder** GitHub hesabı gerektirmez. Turnstile doğrulamasının ardından öneri yayın sırasına girer. **GitHub’da takip et** kayıt koduyla arama açar. GitHub Actions on dakikada bir çalışacak şekilde ayarlanmıştır. Yayın ve arama sonuçları gecikebilir. **GitHub’da aç** kişisel hesabında kategoriye ait GitHub formunu açar. Depodaki `.github/ISSUE_TEMPLATE/` klasöründe her kategori için bir YAML dosyası bulunur. Dosya adı başlık ön ekindeki sözcüklerle eşleşir. Oyun başlığı, açıklamayı (`report`), bağlantıyı (`reference`) ve teknik bilgileri (`game-context`) doldurur. Bu seçenek misafir kuyruğuna kayıt göndermez. Fotoğrafı GitHub taslağına ayrıca ekle. İki yolda da konum adı görünür ve koordinatlar açılır bölümde yer alır.

**Claude Code** veya **Codex** düğmesi görevi panoya kopyalar. Promptu seçtiğin asistana yapıştır. İstek boşsa asistan eksikleri sorar. Sıraya alınmış öneriyi kayıt koduyla bulur. Diğer isteklerde açık issue’ları arar, eşleşme yoksa kullanıcının GitHub hesabıyla issue açar. Gerekirse fork oluşturur ve ayrı bir daldan ilgili PR’ı açar. Birleştirme ve yayın kapsam dışıdır.

Form ve prompt üretimi `contribute.js` içindedir. `tests/contribute.test.mjs` konum ve promptları, `tests/browser.cjs` kopyalama ve gönderim yollarını denetler. Tarayıcı testleri gerçek issue açmaz.
