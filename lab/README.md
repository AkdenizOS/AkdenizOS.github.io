# AkdenizOS Lab

Interactive course pages served at `akdenizos.org/lab/`. Plain static HTML: no build step, no framework.

```
lab/
  index.html              every course, by year
  assets/lab.css          the home page's colours and type, and the lab components
  assets/lab.js           list of courses, menu, search button, progress, quizzes, stepper, array/code views
  assets/reader.js        opens a course's lessons, notes and home from its own repo
  assets/search.js        the search dialog, loaded on first use
../assets/js/search-data.js   every repo of the organisation: the courses without lessons link to theirs
```

**The course's own repo is the source of truth.** A course keeps its menu, lessons and notes there and only has a reader page here:

```
<course repo>/lab/menu.json     menu: parts and their pages
<course repo>/lab/<slug>.html   one lesson
<course repo>/lab/arama.json    search index, written by lab/dizin.py
lab/<course>/index.html         reader: ?konu=<slug> is a lesson, ?not=<file>.md a note, otherwise the course home
lab/<course>/<slug>.html        redirect for shared links
```

GitHub Pages caches assets for 4 hours, so every page loads `lab.css`, `lab.js` and `reader.js` with a `?v=N` query (`search.js` takes the one of `lab.js`). Raise N in all pages whenever one of those files changes.

Progress is kept in `localStorage` under `lab:<course>/<slug>/…`. No accounts, nothing leaves the browser.

## Colours, type and dark mode

The lab looks like the home page: warm paper, deep sea ink, one teal for links, Lora headings and Manrope text. The source of those values is `design-system/tokens.css`; the top of `lab.css` gives them the token names the lessons use (`--bg`, `--fg`, `--accent`, and the raw ramps `--stone-*`, `--blue-*`, `--ink-*`). `--blue-*` is the teal ramp. Orange marks past exam questions, pointers and final topics; violet marks midterm topics.

Every page carries a one-line script in `<head>`, right after the `lab.css` link, that sets `data-theme` on `<html>` before paint: the saved choice in `localStorage` `lab:theme` (`"dark"` / `"light"`), otherwise the system setting. `lab.js` adds the toggle to the navbar. `lab.css` redefines the tokens under `:root[data-theme="dark"]` with the home page's night colours (screen only, prints stay light), so widgets follow the theme as long as they use tokens.

In lessons write colours as `var(--…)`, never hex: status colours are `--ok`, `--bad`, `--warn`, `--violet`, `--info`, `--hot` with `-bg` tints, and code blocks use `--code-bg`. Text on an `--accent`, `--blue-600`, `--ok` or `--bad` fill uses `var(--fg-on-accent)` (white in light, dark in dark mode, because those fills turn pastel). A colour with no token takes `light-dark(<light>, <dark pastel>)`. Canvas drawings cannot use `var()`: read tokens with `getComputedStyle(…).getPropertyValue("--token")` or keep a light/dark colour set, and redraw on `document.addEventListener("lab:theme", draw)`, which `lab.js` fires when the theme changes.

## Lesson navigation and study features

Every page has the same shell, drawn by `lab.js`:

- **Left, the menu:** one line at the top that opens the choice of program (CSE / AIE) and year, their courses, and inside each course its parts and their items as accordions. The list of courses is `COURSES` in `lab.js`; the first digit of the code is the year, and a slug starting with `aie-` belongs to AI. Another course's menu loads when its accordion opens. Courses without lessons link to their repos on GitHub, those with an empty repo under "Henüz boş"; add a repo or clear its `empty` flag in `assets/js/search-data.js`.
- **The button before the logo** closes that menu and opens it again; "Bu sayfada" then has its place on the right from 901 px up; the choice is kept in `lab:sidebar`.
- **Middle, the page.**
- **Right, "Bu sayfada":** the sections or question numbers of the open page. Under 1200 px they move into the menu, under the page's own item. Lessons and notes fill it by themselves; another page calls `Lab.here(page, Lab.outline([{ id, title, sub }]))`.

Under 900 px the menu is a bar that opens over the page.

- **Search (⌘K / Ctrl+K):** the page titles of every course, the repo names, and the full text and questions of the open course from its `lab/arama.json`. The Lab page searches the text of every course.
- **Odaklan (focus timer):** `sayac.js`, a button in the bar. It shares its rules (`campus/timer.js`) and its record (`localStorage` `akdenizos-odak`) with the campus timer at `/campus/#sayac`. A focus round started on a course page counts for that course.
- **Lab page:** the courses with lessons, the course repos updated last (GitHub API, kept for half an hour, hidden when it does not answer), every other repo and the student projects from `showcase.json`.
- **Katkıda bulun:** a button in the bar. Outside a course it leads to `contribute.html`, which uses the same shell. In a course it opens an issue in the course's repo with the page and its source file filled in. A page names what is on screen in `data-about` on `<main>`, as the quiz does with the open question.
- **Tekrar kuyruğu (review queue):** a wrong answer puts the quiz in `lab:<course>/queue`, due at once. It leaves after two correct answers in separate sittings, the second due 6 hours after the first. Items cannot be removed by hand. `practice.html?mode=queue`.
- **Karışık test (mixed test):** 10 random quizzes fetched from every open lesson. `practice.html?mode=mixed`. Needs a web server (fetch), not `file://`.
- **Kendini dene özeti:** a table at the end of the page counts answered and first-try-correct quizzes per section.
- **Past exam boxes:** `<div class="box box--exam" data-exam="<id>">` marks a past exam question placed in the section that teaches what it needs, with hints and a worked solution.

## Adding a course

1. Copy `lab/README.md` and `lab/dizin.py` from [CSE-321](https://github.com/AkdenizOS/CSE-321-Statistical-Inference-and-Computation/tree/main/lab) into the course repo's `lab/`. Write the lessons as `lab/<slug>.html` and the menu as `lab/menu.json`, run `python3 lab/dizin.py` and push.
2. Here: add the course to `COURSES` (its repo link gives way to it) in `lab.js` and copy `index.html` and `practice.html` of CSE 321 into `lab/<course>/`.

Order the parts as the term ran: midterm topics, the midterm, final topics, the final. Link the instructor's slides in the header of the lesson they belong to. A part with `"exam": "vize"` or `"exam": "final"` carries that exam's colour and label in the menu and on the course home; its lessons use `chip--vize` or `chip--final` in their header.

A lesson file holds only its `<style>`, `<header class="lesson-head">`, `<article class="lesson">` and `<script>`, plus its images beside it. Its slug never changes, because progress is stored under it. Links between lessons are `<slug>.html`; the reader rewrites them. A script that needs the quizzes set up listens for `lab:ready` on the article.

`Lab.repo("<course>")` reads any file of the repo's `main` branch (`read`, `json`), with jsDelivr as the fallback, so a push there needs no commit here. `Lab.menu()` resolves to the course's menu; call it after `DOMContentLoaded`.

## CSE 483 pages

| Part | Page | Read from the course repo |
|------|------|---------------------------|
| Sorular | `quiz-havuzu.html` | `exams/2026-2027-quiz-havuzu/sorular.json`, `exams/2026-2027-ek-sorular/sorular.json` |
| KOSGEB | `kosgeb.html?bolum=9`, a note with a second tab for its questions | `kosgeb/geleneksel/*.md`, `kosgeb/ileri/*.md` |
| Ders videoları | `video-notlari.html` | `resources/videos/` (English), `resources/videos/tr/` (Turkish) |
| Konu dersleri | the reader, `?konu=<slug>` | `lab/<slug>.html` |

`exams/olustur.py` there writes `lab/menu.json` and the search index from the questions, chapters and video pages.

- **Sorular:** the quiz pool holds only questions known to have appeared in a quiz; extra questions stay in their own groups below it. `#kosgeb-09` opens all questions of one chapter, the second tab of that chapter's note, and `#q12` one question. Progress is stored by question id, so it survives a question moving to the pool.
- **`kosgeb-*.html`:** redirects for shared links to the chapter in `kosgeb.html`.

## Writing a lesson

Copy a lesson from a course repo's `lab/` and add it to `menu.json`.

### Teaching and visual style

- Open with one concrete question the student can try on a small input. Show the input and give them a moment to predict what happens. Introduce the general idea once they can point to it in the example.
- Write in plain Turkish with short, direct sentences. Introduce the English exam term alongside its Turkish explanation the first time it matters. Use the same vocabulary throughout. Put formal notation next to the concrete values it describes.
- Carry one small example across the lesson. At each step show what the algorithm reads, changes or leaves in place, and why that change is valid. Add a second input only when it exposes a boundary or misconception. Move from the worked example to the correctness argument and cost.
- Keep the opening short and make the explanation complete. Show how the rule follows from the problem, name the assumption that makes it work, and explain why a plausible alternative fails. For calculations, derive the expression from the example, give the meaning and units of each term, and interpret the result. For a proof, connect each claim to the corresponding decision in the example. A student should be able to solve a changed input and explain the decision without memorizing the demonstration.
- Give each screen one task. Show the current graph, table or sequence and highlight only the information used in that step. Use the shared lab components and theme tokens, label changes in text as well as by color, and provide a readable fallback. A short working trace helps more than a decorative diagram.
- Put a prediction or self-check where it helps the student reason. Explain each answer in terms of the example. Give each verified Akdeniz question a `box--exam` and `data-exam`. Use a sentence to connect the worked example to the exam task. Show the relevant question from the original paper directly in a readable figure with its year and number. Link the full paper when a public source is available. Give the image alternative text and restate the task in HTML. Credit practice sources and label authored questions accurately. Put the hint and worked solution behind separate disclosure controls.
- Check that all named algorithm steps appear in the worked trace, that every numeric result can be reproduced, and that counterexamples obey the stated assumptions. A final self-check should ask the student to apply the method to a fresh small input.

Put all inputs needed for a quiz inside the quiz so it can be reused on the practice page. Keep automatic quizzes in a different section from an original exam image so students can read the paper immediately. Give each image a `figure` with a caption that identifies the source. Keep the image within the content column and let students open it at full size.

### Sections

Each section is one idea that takes 3–6 minutes:

```html
<section class="lsec" id="short-id" data-min="4">
  <h2>Title</h2>
  …
</section>
```

The script numbers the heading, adds the minutes, the "Anladım" button, focus-mode navigation and the TOC entry. Aim for 7–11 sections a lesson.

### Maths

KaTeX auto-render: `$…$` inline, `$$…$$` display. Inside JavaScript strings escape backslashes (`"$\\Theta(n)$"`). Use `&lt;` / `&gt;` for < and > inside HTML text.

### Boxes

```html
<div class="box box--rule"><span class="box__label">Kural</span>…</div>       definitions, theorems, recipes
<div class="box box--intuition"><span class="box__label">Sezgi</span>…</div>  the picture before the formula
<div class="box box--example"><span class="box__label">Örnek · source</span>…</div>
<div class="box box--trap"><span class="box__label">Tuzak</span>…</div>       common mistakes
<div class="box box--exam"><span class="box__label">2020-21 vizesi S2</span>…</div>  how exams ask it
<!-- Kaynak: … -->                                                             where it comes from (kept out of sight)
<p class="src">Not: …</p>                                                      only notes the student needs, e.g. a wrong answer key
```

### Self-check questions

```html
<div class="quiz" id="q-unique-id">
  <p class="quiz__q">Question</p>
  <button class="quiz__opt" data-correct>Right answer<span class="why">Why it is right.</span></button>
  <button class="quiz__opt">Wrong answer<span class="why">Why it is wrong: name the misconception.</span></button>
</div>
```

Every option carries a `why`. At least one quiz per section where it makes sense, and a final "Son kontrol" section.

### Hints and solutions

```html
<details class="hint"><summary>İpucu 1</summary><div>…</div></details>
<details class="reveal"><summary>Çözümü göster</summary><div>…</div></details>
```

### Animations

`Lab.stepper(el, { title, interval, frames, render(frame, index, stageEl) })` adds play / step / reset controls and shows `frame.caption` (HTML, KaTeX allowed) under the stage. Helpers for `render`:

- `Lab.arrayView(values, { marks: { 3: "pivot", 4: "cmp" }, pointers: { i: 2, j: 5 }, base: 0 })` returns HTML boxes. Marks: `cmp`, `swap`, `pivot`, `done`, `dim`, `small`, `big` (several separated by spaces).
- `Lab.codeView(lines, highlightedIndex)` returns a code block with one highlighted line.

Generate frames from a real run of the algorithm in JavaScript rather than typing them by hand, so the animation cannot disagree with the algorithm. Trees and diagrams: inline SVG built in the render function, colours from the CSS variables.
