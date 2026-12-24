/* KOSGEB: the note of one handbook chapter (?bolum=<number>), rendered from its Markdown file in the course repo.
   Without a number the first chapter of the menu opens. */
document.addEventListener("DOMContentLoaded", () => {
  "use strict";
  const el = (id) => document.getElementById(id);
  const wanted = new URLSearchParams(location.search).get("bolum");
  const repo = Lab.repo("cse-483");

  function link(className, href, text) {
    const a = document.createElement("a");
    a.className = className;
    a.href = href;
    a.textContent = text;
    return a;
  }
  const slug = (title) => title.toLocaleLowerCase("tr").normalize("NFD").replace(/\p{M}/gu, "").replaceAll("ı", "i")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

  function show(chapter, chapters, markdown) {
    const note = el("note"), headings = [];
    note.innerHTML = marked.parse(markdown);
    const title = note.querySelector("h1").textContent;
    note.querySelector("h1").remove();
    for (const table of note.querySelectorAll("table")) {
      const box = document.createElement("div");
      box.className = "table-wrap";
      table.replaceWith(box);
      box.append(table);
    }
    for (const a of note.querySelectorAll("a[href]")) {
      a.href = new URL(a.getAttribute("href"), repo.page + chapter.file).href;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
    }
    for (const heading of note.querySelectorAll("h2, h3")) {
      const text = heading.textContent.split(" · ")[0].replace(/^[^\p{L}\p{N}]+/u, "");
      heading.id = slug(text);
      const video = heading.tagName === "H3" && text.startsWith("Video ");
      if (heading.tagName === "H2" || video) headings.push({ id: heading.id, title: text, sub: video });
    }
    Lab.here(chapter.page, Lab.outline(headings));

    el("title").textContent = title;
    document.title = `${title} · CSE 483 · AkdenizOS Lab`;
    const here = link("", chapter.page, "Not");
    here.setAttribute("aria-current", "page");
    el("tabs").append(here, link("", chapter.questions.page, `Sorular (${chapter.questions.count})`));
    el("tabs").hidden = false;
    el("source").href = repo.page + chapter.file;
    const at = chapters.indexOf(chapter), previous = chapters[at - 1], next = chapters[at + 1];
    if (previous) el("foot").append(link("btn", previous.page, `◀ ${previous.title}`));
    if (next) el("foot").append(link("btn", next.page, `${next.title} ▶`));
    el("load-status").remove();
    if (location.hash) el(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
  }

  Lab.menu().then(async ({ parts }) => {
    const all = parts.map((part) => part.items.filter((item) => item.file?.startsWith("kosgeb/"))).filter((items) => items.length);
    const chapters = all.find((items) => items.some((c) => c.page === `kosgeb.html?bolum=${wanted}`)) || all[0];
    const chapter = chapters.find((c) => c.page === `kosgeb.html?bolum=${wanted}`) || chapters[0];
    show(chapter, chapters, (await repo.read(chapter.file)).text);
  }).catch(() => {
    el("load-status").textContent = "Not yüklenemedi. Bağlantını kontrol edip sayfayı yenile.";
  });
});
