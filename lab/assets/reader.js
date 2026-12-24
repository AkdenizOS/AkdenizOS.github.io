/* The page of a course whose content is in its own repo: ?konu=<slug> opens a lesson, a note's address its Markdown
   file, anything else the course home. Runs after lab.js. */
document.addEventListener("DOMContentLoaded", async () => {
  "use strict";
  const MARKED = "https://cdnjs.cloudflare.com/ajax/libs/marked/18.4.4/lib/marked.umd.min.js";
  const MARKED_HASH = "sha512-lB5oj7Vo/G23bdihXGOAnixBiOY9ZTkr/VZXpXxnT4zSprXdCpXW0H3XBCgkTTmNeLFCACmVL788vXImtGTAKw==";
  const main = document.querySelector("[data-reader]");
  const course = main.dataset.course, repo = Lab.repo(course);
  const params = new URLSearchParams(location.search);

  const node = (tag, props, ...children) => {
    const n = Object.assign(document.createElement(tag), props);
    n.append(...children);
    return n;
  };
  const link = (className, href, text) => node("a", { className, href, textContent: text });
  // Must give the same ids as anchor() in the course repo's lab/dizin.py.
  const slug = (title) => title.toLocaleLowerCase("tr").normalize("NFD").replace(/\p{M}/gu, "").replaceAll("ı", "i")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

  function scrollToHash() {
    if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
  }

  function showLesson(item, items, { text, host }) {
    const page = node("template", { innerHTML: text }).content;
    for (const n of page.querySelectorAll("[src], a[href]")) {
      const name = n.hasAttribute("src") ? "src" : "href", value = n.getAttribute(name);
      if (/^(#|\w+:)/.test(value)) continue;
      const lesson = items.find((it) => it.slug && value.split("#")[0] === `${it.slug}.html`);
      if (lesson) n.href = Lab.pageOf(course, lesson) + (value.includes("#") ? value.slice(value.indexOf("#")) : "");
      else if (!/\.html\b/.test(value) && value !== "./") n[name] = `${host}lab/${value}`;
    }
    const scripts = [...page.querySelectorAll("script")];
    scripts.forEach((s) => s.remove());
    const article = page.querySelector("article.lesson");
    article.dataset.course = course;
    article.dataset.lesson = item.slug;
    main.replaceChildren(page, node("nav", { className: "lesson-foot" }));
    // A lesson's own script builds its widgets first; lab:ready tells it that the shared parts are in place.
    for (const s of scripts) document.body.append(node("script", { type: s.type, id: s.id, textContent: s.textContent }));
    Lab.initLesson(article);
    article.dispatchEvent(new Event("lab:ready"));
  }

  async function showNote(item, part, items) {
    const [{ text }] = await Promise.all([repo.read(item.file), new Promise((resolve, reject) => {
      document.head.append(node("script", { src: MARKED, integrity: MARKED_HASH, crossOrigin: "anonymous", onload: resolve, onerror: reject }));
    })]);
    // Leaves out the "## Notes" templates that nobody has filled in.
    const filled = text.replace(/<!--[^]*?-->/g, "").split(/^(?=## )/m).filter((s, k) => !k || s.replace(/^#.*$/gm, "").trim()).join("");
    const article = node("article", { className: "lesson", innerHTML: marked.parse(filled) });
    const h1 = article.querySelector("h1");
    const head = node("header", { className: "lesson-head" }, node("h1", { textContent: h1 ? h1.textContent : item.title }));
    h1?.remove();
    for (const table of article.querySelectorAll("table")) {
      const box = node("div", { className: "table-wrap" });
      table.replaceWith(box);
      box.append(table);
    }
    for (const a of article.querySelectorAll("a[href]")) {
      const url = new URL(a.getAttribute("href"), repo.page + item.file);
      const note = items.find((it) => it.file?.endsWith(".md") && url.href.split("#")[0] === repo.page + it.file);
      if (note) a.href = Lab.pageOf(course, note) + url.hash;
      else Object.assign(a, { href: url.href, target: "_blank", rel: "noopener noreferrer" });
    }
    const headings = [];
    for (const heading of article.querySelectorAll("h2, h3")) {
      const title = heading.textContent.split(" · ")[0].replace(/^[^\p{L}\p{N}]+/u, "");
      const video = heading.tagName === "H3" && title.startsWith("Video ");
      heading.id = slug(title);
      if (heading.tagName === "H2" || video) headings.push({ id: heading.id, title, sub: video });
    }
    if (item.questions) {
      const here = link("", Lab.pageOf(course, item), "Not");
      here.setAttribute("aria-current", "page");
      const tabs = node("nav", { className: "tabs" }, here, link("", item.questions.page, `Sorular (${item.questions.count})`));
      tabs.setAttribute("aria-label", "Bölümün görünümleri");
      head.append(tabs);
    }
    const notes = part.items.filter((it) => it.file?.endsWith(".md")), at = notes.indexOf(item);
    const foot = node("nav", { className: "lesson-foot" });
    if (notes[at - 1]) foot.append(link("btn", Lab.pageOf(course, notes[at - 1]), `◀ ${notes[at - 1].title}`));
    if (notes[at + 1]) foot.append(link("btn", Lab.pageOf(course, notes[at + 1]), `${notes[at + 1].title} ▶`));
    main.replaceChildren(head, article, foot);
    Lab.here(Lab.pageOf(course, item), Lab.outline(headings));
  }

  try {
    const lesson = params.has("konu") ? repo.read(`lab/${params.get("konu").replace(/[^\w-]/g, "")}.html`).catch(() => null) : null;
    const { parts } = await Lab.menu();
    const items = parts.flatMap((p) => p.items);
    const key = ["konu", "not", "bolum"].find((k) => params.has(k));
    const address = Lab.pageOf(course, { page: location.pathname.split("/").pop().replace("index.html", "") + (key ? `?${key}=${params.get(key)}` : "") || "./" });
    const item = items.find((it) => Lab.pageOf(course, it) === address);
    if (!item) return Lab.initHome(main);
    document.title = `${item.title} · ${Lab.codeOf(course)} · AkdenizOS Lab`;
    if (item.slug) {
      const file = await lesson;
      if (!file) throw new Error("lesson not loaded");
      showLesson(item, items, file);
    } else await showNote(item, parts.find((p) => p.items.includes(item)), items);
    scrollToHash();
  } catch (e) {
    console.error(e);
    main.replaceChildren(node("p", { textContent: "Sayfa yüklenemedi. Bağlantını kontrol edip sayfayı yenile." }));
  }
});
