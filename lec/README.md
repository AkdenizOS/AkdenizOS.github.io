# AkdenizOS Lec (`akdenizos.org/lec/`)

Akdeniz Üniversitesi Bilgisayar Mühendisliği dersleri için etkileşimli konu anlatımları, not okuyucu, birleşik soru bankası (`mcq` + `open` + ham sınav PDF arşivi) ve tekrar kuyruğu. Build adımı olmayan saf statik HTML/CSS/JS mimarisi.

**Tek kaynak dersin kendi GitHub reposudur.** Repo düzeni, `course.json`, `exams/questions.json`, `lessons/*.html` kuralları ve merkezi doğrulayıcı CLI (`akdenizos_lec.py`) için tam şartname:

→ [`AkdenizOS/.github/docs/COURSE-STANDARD.md`](https://github.com/AkdenizOS/.github/blob/main/docs/COURSE-STANDARD.md)

## Klasör Yapısı

```text
lec/
  index.html              Tüm dersler, sınıf ve programa göre
  courses.json            Aktif ders kataloğu (akdenizos_lec.py sync-site ile üretilir)
  assets/lec.css          Tasarım token'ları ve tüm bileşenler (dersler, sorular, video notları)
  assets/lec.js           Ortak menü, ilerleme, quiz, stepper, pratik ve repo okuyucu
  assets/reader.js        Tek ders okuyucusu (?konu, ?not, ?sorular, ?pratik ve ana sayfa)
  assets/questions.js     Birleşik soru bankası & sınav arşivi motoru (lazy-load)
  assets/search.js        ⌘K / Ctrl+K arama penceresi (lazy-load)
  assets/sayac.js         Odak sayacı (/campus/#sayac ile ortak localStorage)
  <course>/index.html     Her ders için tek şablon kabuk (~45 satır)
```

## URL Şeması

- `/lec/<ders>/` — Ders ana sayfası (ünite kartları, kaynaklar, ödevler, hızlı aksiyonlar)
- `/lec/<ders>/?konu=<slug>` — Etkileşimli konu anlatımı (`lessons/<slug>.html` + `data-exam-ref` + konu sonu çıkmışlar)
- `/lec/<ders>/?not=<dosya>` — Markdown veya bağımsız HTML not okuyucu (`lessons/...md`, `resources/videos/...html`)
- `/lec/<ders>/?sorular` — Birleşik soru bankası ve sınav PDF arşivi (`#havuz`, `#<konu>`, `#<soru-id>`)
- `/lec/<ders>/?pratik=queue` & `?pratik=mixed` — Tekrar kuyruğu ve karışık test

Eski `/lab/...` adresleri geri uyumluluk için `/lec/...` karşılıklarına yönlendirilir.

## Yerel Geliştirme / Test

Yerel ders repolarını GitHub'a push atmadan test etmek için üst dizinden bir HTTP sunucusu açıp `?local=1` kullanabilirsiniz (`localStorage.setItem("lec:localBase", "/_repos/")` veya `/lec/cse-301/?local=1`).
