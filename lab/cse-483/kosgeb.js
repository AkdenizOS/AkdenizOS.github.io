/* KOSGEB: the list of the 16 handbook chapters, and with ?bolum=<number> the note of one chapter,
   rendered from its Markdown file in the course repo. */
(() => {
  "use strict";
  const el = (id) => document.getElementById(id);
  const wanted = Number(new URLSearchParams(location.search).get("bolum"));

  function link(className, href, ...content) {
    const a = document.createElement("a");
    a.className = className;
    a.href = href;
    a.append(...content);
    return a;
  }
  function text(tag, content) {
    const n = document.createElement(tag);
    n.textContent = content;
    return n;
  }
  const slug = (title) => title.toLocaleLowerCase("tr").normalize("NFD").replace(/\p{M}/gu, "").replaceAll("ı", "i")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

  function showList(chapters) {
    for (const c of chapters) {
      const row = document.createElement("li");
      row.append(link("group", `?bolum=${c.number}`, text("strong", c.title), text("span", `${c.asked} soru quizlerde çıktı · ${c.extra} ek soru`)));
      el(c.note.split("/")[1]).append(row);
    }
    el("home").hidden = false;
  }

  function showChapter(chapter, chapters, file) {
    const note = el("note");
    note.innerHTML = marked.parse(file.text);
    note.querySelector("h1").remove();
    for (const table of note.querySelectorAll("table")) {
      const box = document.createElement("div");
      box.className = "scroll";
      table.replaceWith(box);
      box.append(table);
    }
    for (const a of note.querySelectorAll("a[href]")) {
      a.href = new URL(a.getAttribute("href"), courseRepo.page + chapter.note).href;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
    }
    for (const heading of note.querySelectorAll("h2, h3")) {
      const title = heading.textContent.split(" · ")[0].replace(/^[^\p{L}\p{N}]+/u, "");
      heading.id = slug(title);
      const video = heading.tagName === "H3" && title.startsWith("Video ");
      if (heading.tagName === "H2" || video) el("contents").append(link(video ? "sub" : "", `#${heading.id}`, title));
    }

    const at = chapters.indexOf(chapter), previous = chapters[at - 1], next = chapters[at + 1];
    if (previous) el("steps").append(link("", `?bolum=${previous.number}`, `‹ ${previous.title}`));
    if (next) el("steps").append(link("", `?bolum=${next.number}`, `${next.title} ›`));
    el("title").textContent = chapter.title;
    el("crumb").textContent = ` / Bölüm ${chapter.number}`;
    document.title = `${chapter.title} · CSE 483 · AkdenizOS Lab`;
    el("solve").textContent = `Bu bölümün ${chapter.asked + chapter.extra} sorusunu çöz`;
    el("solve").href = `quiz-havuzu.html#${chapter.id}`;
    el("solve").hidden = false;
    el("source").href = courseRepo.page + chapter.note;
    el("sidebar").open = !matchMedia("(max-width: 860px)").matches;
    el("layout").hidden = false;
    if (location.hash) el(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
  }

  courseRepo.questions().then(async ([pool, extra]) => {
    const count = (questions, id) => questions.filter((q) => q.topic === id).length;
    const chapters = pool.topics.filter((t) => t.group === "kosgeb").map((t) => ({ ...t, number: Number(t.id.slice(-2)),
      asked: count(pool.questions, t.id), extra: count(extra.questions, t.id) }));
    const chapter = chapters.find((c) => c.number === wanted);
    if (chapter) showChapter(chapter, chapters, await courseRepo.read(chapter.note));
    else showList(chapters);
    el("load-status").hidden = true;
  }).catch(() => {
    el("load-status").textContent = "Notlar yüklenemedi. Bağlantını kontrol edip sayfayı yenile.";
  });
})();
