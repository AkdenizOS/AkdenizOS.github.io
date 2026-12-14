# AkdenizOS katılım API’si

Statik landing GitHub Pages’te, kayıt API’si Cloudflare Workers üzerinde çalışır. Frontend API: `https://akdenizos.org/api/`. Bağımsız API alanı: `https://api.akdenizos.org`. `akdenizos.org/api/*` route’u aynı Worker’a gider; landing GitHub Pages üzerinden sunulur. D1: `akdenizos-join`.

## Yerel kontrol

Node 22 veya üzeri gerekir. `npm ci`, `npm run check`, `npm test`, `npm run build`.

`npm run dev` API’yi 8787 portunda açar. Yerel geliştirmede de Turnstile doğrulaması zorunludur. Gizli değerleri `.dev.vars` üzerinden sağla; bu dosya git dışında tutulur. Üretim sırları `cf deploy --secrets-file <repo dışındaki JSON dosyası>` ile yüklenir. JSON anahtarları `RESEND_API_KEY` ve `TURNSTILE_SECRET_KEY`.

## API

- `GET /health`: servis durumu.
- `GET /config`: public Turnstile sitekey; aynı origin GET isteğinde Origin başlığı gerekmez.
- `POST /applications`: `name`, `email`, isteğe bağlı `phone`, `work`, `token`, boş `website`, `noticeVersion: "2026-11-17"`.
- Başarılı kayıt veya mevcut e-posta için aynı `202 {"ok":true}` yanıtı verilir. Mevcut kayıt değiştirilmez; e-posta varlığı açıklanmaz.

Turnstile action `join`, hostname izin listesi, origin, sunucu doğrulaması, 8 KiB gövde sınırı ve IP başına yaklaşık 5 istek/dakika uygulanır. Rate limit Cloudflare konumu başına kötüye kullanım korumasıdır, küresel kesin kota değildir. IP başvuru tablosuna yazılmaz. API herkese açık başvuru okuma endpoint’i sunmaz.

## Kayıt ve e-posta

`schema.sql` ilk kurulum şemasıdır. D1 prepared statements kullanılır. E-posta normalize edilir ve unique indeksle korunur. Başvurana alındı e-postası ve `contact@efekurucay.com` adresine başvuru bildirimi, Resend batch API ile birlikte gönderilir. Bildirimde ad, e-posta, telefon ve açıklama bulunur; yanıt adresi başvuranın e-postasıdır. Her iki şablon `src/emails.ts` içinde, PNG palmiye logosuyla tanımlıdır. E-postalar için pending/sent/failed durumları, altı deneme ve atomik süreli sahiplenme vardır. Beş dakikalık cron geciken gönderimleri tekrar dener. Sabit Resend idempotency anahtarı tekrar gönderimleri engeller. Başvurunun kabulü e-posta servisine bağlı değildir. Loglar ad, telefon, e-posta, serbest metin veya anahtar içermez.

Gönderici: `AkdenizOS <merhaba@akdenizos.org>`. Başvurana giden e-postanın yanıt adresi: `contact@efekurucay.com`. Grup daveti veya otomatik üyelik oluşturulmaz.

## Başvuruları görme

Cloudflare Dashboard → Workers & Pages → D1 → akdenizos-join → Studio.

```sql
SELECT name, email, phone, work, datetime(created_at, 'unixepoch') AS submitted_at,
       mail_status FROM applications ORDER BY created_at DESC;
```

Veriler kişiseldir; herkese açık dosyaya veya repoya aktarılmaz. CSV dışa aktarımında serbest metinlerin elektronik tablo formülü olarak çalıştırılmamasına dikkat edilir. `failed` e-postalar buradan takip edilir.

## Yayın

`npm run deploy -- --dry-run --secrets-file <path>` ile doğrula, ardından `npm run deploy -- --secrets-file <path>`. Üretim sırları repo dışında saklanır. Frontend `assets/js/join.js` dosyası API’yi formun action adresinden alır; test için farklı bir action yalnızca lokal DOM’da kullanılabilir. Gizlilik açıklaması `gizlilik.html` içindedir.

## Kampüs önerileri

`POST /api/campus/issues` isteği `title`, oyun içi konumu içeren `body`, `kind` (bug, world veya feature) ve Turnstile `token` alanlarını alır. İsteğe bağlı `image` alanı Base64 kodlu JPEG taşır. Oyun fotoğrafı en fazla 2560 piksel ve 1.490.000 bayta indirir. D1 satırında Base64 ve öneri metni için yer ayrılır. Kuyruk en fazla 120 kayıt alır. Bunların en fazla 48 tanesi fotoğraf içerebilir. Başlık, gövde ve görsel aynıysa bekleyen kaydın kimliği döner. Kapasite dolduğunda yeni istek 503 alır. İzinli alan adı, IP hız sınırı ve `campus` eylemi doğrulanır. Öneri D1 içinde `schema.sql` dosyasındaki `campus_issues` tablosuna yazılır. Yanıt 202 ve kayıt kimliğidir. Başvuru ve e-posta akışından ayrıdır.

Worker ve GitHub Actions aynı rastgele `KAMPUS_QUEUE_KEY` sırrını kullanır. Bu anahtar yalnızca `/api/campus/queue` için Bearer erişimi verir. Worker’da tanımlıysa `GET /api/config` yanıtı `campusIssues: true` içerir. GitHub yetkisi yalnızca yayın işinin geçici tokenındadır.

`.github/workflows/kampus-issues.yml` on dakikada bir veya elle çalışır. Yayıncı GET ile sıradaki beş öneriyi alır. Son 100 bot issue’su içinde aynı kayıt kodu bulunmazsa `AkdenizOS/AkdenizOS.github.io` deposunda issue açar. Fotoğraflar GET ile kayıt kimliğine göre alınır. Yayıncı, `contents: write` yetkisiyle `kampus-gorselleri-` etiketli GitHub ön sürümlerine fotoğraf yükler. Yükleme durumu, boyut, SHA-256 ve issue içindeki bağlantı doğrulanınca DELETE ile geçici kaydı siler. Başarısız aktarımda kayıt korunur ve aynı fotoğraf adıyla tekrar denenir. Gönderici adı, IP ve Turnstile tokenı tabloda tutulmaz. Oyuncunun yazdığı metin, bağlantı, fotoğraf ve oyun konumu herkese açık olur.
