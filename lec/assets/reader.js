/* Unified AkdenizOS Lec course reader (Course Standard v2).
   Routes:
     ?konu=<slug>    -> interactive lesson (lessons/<slug>.html + data-exam-ref + topic past exams)
     ?not=<path>     -> Markdown (.md) or standalone HTML (.html) note (+ auto Not|Sorular tabs & lang tabs)
     ?sorular        -> unified Question Bank & Exam Archive (lazy-loads questions.js)
     ?pratik=<mode>  -> Review Queue (queue) or Mixed Test (mixed)
     default         -> Course Home
*/
document.addEventListener("DOMContentLoaded", async () => {
  "use strict";
  const api = window.Lec || window.Lab;
  const MARKED = "https://cdnjs.cloudflare.com/ajax/libs/marked/18.4.4/lib/marked.umd.min.js";
  const MARKED_HASH = "sha512-lB5oj7Vo/G23bdihXGOAnixBiOY9ZTkr/VZXpXxnT4zSprXdCpXW0H3XBCgkTTmNeLFCACmVL788vXImtGTAKw==";
  const main = document.querySelector("[data-reader]");
  if (!main) return;
  const course = main.dataset.course;
  const repo = api.repo(course);
  const params = new URLSearchParams(location.search);

  const node = (tag, props, ...children) => {
    const n = Object.assign(document.createElement(tag), props);
    n.append(...children);
    return n;
  };
  const link = (className, href, text) => node("a", { className, href, textContent: text });
  const slug = (title) => title.toLocaleLowerCase("tr").normalize("NFD").replace(/\p{M}/gu, "").replaceAll("ı", "i")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

  function scrollToHash() {
    if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
  }

  function loadScript(src, integrity) {
    return new Promise((resolve, reject) => {
      const attrs = { src, onload: resolve, onerror: reject };
      if (integrity) { attrs.integrity = integrity; attrs.crossOrigin = "anonymous"; }
      document.head.append(node("script", attrs));
    });
  }

  /* ── Interactive HTML Lesson (?konu=<slug>) ── */
  async function showLesson(item, items, data, { text, host }) {
    const lessonDir = data._legacy ? "lab/" : "lessons/";
    const page = node("template", { innerHTML: text }).content;

    // Rewrite relative src and href attributes
    for (const n of page.querySelectorAll("[src], a[href]")) {
      const name = n.hasAttribute("src") ? "src" : "href";
      const value = n.getAttribute(name);
      if (!value || /^(#|\w+:|\?)/.test(value)) continue;
      const base = value.split("#")[0];
      const hash = value.includes("#") ? value.slice(value.indexOf("#")) : "";
      const targetLesson = items.find((it) => (it.kind === "lesson" || it.slug) && base === `${it.slug}.html`);
      if (targetLesson) {
        n.href = api.pageOf(course, targetLesson) + hash;
      } else if (!/\.html\b/.test(base) && base !== "./") {
        n[name] = new URL(value, `${host}${lessonDir}`).href;
      }
    }

    const scripts = [...page.querySelectorAll("script")];
    scripts.forEach((s) => s.remove());
    const article = page.querySelector("article.lesson");
    article.dataset.course = course;
    article.dataset.lesson = item.slug;

    // Resolve <div data-exam-ref="..."> and append remaining topic past exam questions
    const qdata = data.questions ? await api.loadQuestions(course) : null;
    if (qdata && qdata.questions) {
      const byId = Object.fromEntries(qdata.questions.map((q) => [q.id, q]));
      const shownIds = new Set();
      for (const slot of page.querySelectorAll("[data-exam-ref]")) {
        const refId = slot.dataset.examRef;
        const q = byId[refId];
        if (!q) continue;
        shownIds.add(refId);
        const extraSlot = slot.innerHTML.trim();
        slot.outerHTML = api.renderExamBox(q, repo, qdata._host || host) + (extraSlot ? `<div class="exam-extra">${extraSlot}</div>` : "");
      }
      // Also mark any inline data-exam="..." as already shown
      for (const inlineBox of page.querySelectorAll("[data-exam]")) shownIds.add(inlineBox.dataset.exam);

      const topicKey = item.topic || item.slug;
      const extraExams = qdata.questions.filter((q) =>
        q.type === "open" && (q.topics || []).includes(topicKey) && !shownIds.has(q.id)
      );
      if (extraExams.length) {
        const sec = node("section", { className: "lsec", id: "cikmis-sorular" });
        sec.dataset.min = String(Math.min(15, extraExams.length * 4));
        sec.innerHTML = `<h2>Bu konunun diğer çıkmış soruları</h2>` +
          extraExams.map((q) => api.renderExamBox(q, repo, qdata._host || host)).join("");
        article.append(sec);
      }

      // Add "Ders | Sorular (N)" tab if this lesson's topic has questions in questions.json
      const topicQs = qdata.questions.filter((q) => (q.topics || []).includes(topicKey));
      const head = page.querySelector(".lesson-head");
      if (head && topicQs.length) {
        const hereTab = link("", api.pageOf(course, item), "Ders");
        hereTab.setAttribute("aria-current", "page");
        const qTab = link("", `?sorular#${topicKey}`, `Sorular (${topicQs.length})`);
        const tabs = node("nav", { className: "tabs" }, hereTab, qTab);
        tabs.setAttribute("aria-label", "Konu görünümleri");
        head.append(tabs);
      }
    }

    main.replaceChildren(page, node("nav", { className: "lesson-foot" }));
    for (const s of scripts) document.body.append(node("script", { type: s.type, id: s.id, textContent: s.textContent }));
    api.initLesson(article);
    article.dispatchEvent(new Event("lab:ready"));
  }

  /* ── Markdown Note (?not=...md) ── */
  async function showMarkdownNote(item, part, items, data) {
    const [{ text }, qdata] = await Promise.all([
      repo.read(item.file),
      data.questions ? api.loadQuestions(course) : Promise.resolve(null),
      window.marked ? Promise.resolve() : loadScript(MARKED, MARKED_HASH),
    ]);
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
      const rawHref = a.getAttribute("href");
      if (!rawHref || rawHref.startsWith("#")) continue;
      const url = new URL(rawHref, repo.page + item.file);
      const note = items.find((it) => it.file?.endsWith(".md") && url.href.split("#")[0] === repo.page + it.file);
      if (note) a.href = api.pageOf(course, note) + url.hash;
      else Object.assign(a, { href: url.href, target: "_blank", rel: "noopener noreferrer" });
    }
    const headings = [];
    for (const heading of article.querySelectorAll("h2, h3")) {
      const title = heading.textContent.split(" · ")[0].replace(/^[^\p{L}\p{N}]+/u, "");
      const video = heading.tagName === "H3" && title.startsWith("Video ");
      heading.id = slug(title);
      if (heading.tagName === "H2" || video) headings.push({ id: heading.id, title, sub: video });
    }

    // Automatic "Not | Sorular (N)" tab if item.topic matches questions in exams/questions.json
    const topicId = item.topic;
    const qCount = topicId && qdata?.questions
      ? qdata.questions.filter((q) => (q.topics || []).includes(topicId)).length
      : (item.questions?.count || 0);
    if (qCount > 0 && topicId) {
      const hereTab = link("", api.pageOf(course, item), "Not");
      hereTab.setAttribute("aria-current", "page");
      const tabs = node("nav", { className: "tabs" }, hereTab, link("", `?sorular#${topicId}`, `Sorular (${qCount})`));
      tabs.setAttribute("aria-label", "Bölümün görünümleri");
      head.append(tabs);
    }

    const notes = (part?.items || []).filter((it) => it.kind === "note" || it.file?.endsWith(".md"));
    const at = notes.indexOf(item);
    const foot = node("nav", { className: "lesson-foot" });
    if (notes[at - 1]) foot.append(link("btn", api.pageOf(course, notes[at - 1]), `◀ ${notes[at - 1].title}`));
    if (notes[at + 1]) foot.append(link("btn", api.pageOf(course, notes[at + 1]), `${notes[at + 1].title} ▶`));
    main.replaceChildren(head, article, foot);
    api.renderMath(article);
    api.here(api.pageOf(course, item), api.outline(headings));
  }

  /* ── Standalone HTML Note (?not=...html, e.g. illustrated bilingual video notes) ── */
  async function showHtmlNote(file, item, items) {
    const { text, host } = await repo.read(file);
    const source = new DOMParser().parseFromString(text, "text/html");
    const notes = source.querySelector("main") || source.body;
    const foot = source.querySelector(".foot");
    if (foot && !notes.contains(foot)) notes.append(foot);

    const baseUrl = new URL(file, host);
    for (const img of notes.querySelectorAll("img")) {
      const src = img.getAttribute("src");
      if (src && !/^(https?:|data:)/.test(src)) img.src = new URL(src, baseUrl).href;
    }
    for (const a of notes.querySelectorAll("a[href]:not([href^='#'])")) {
      const href = a.getAttribute("href");
      if (!href || /^(https?:|mailto:)/.test(href)) {
        a.target = "_blank"; a.rel = "noopener noreferrer";
        continue;
      }
      const resolved = new URL(href, baseUrl);
      const repoRoot = new URL(host).pathname;
      const relPath = resolved.pathname.startsWith(repoRoot) ? resolved.pathname.slice(repoRoot.length) : "";
      if (relPath.endsWith(".html")) a.href = `?not=${relPath}${resolved.hash}`;
      else { a.href = resolved.href; a.target = "_blank"; a.rel = "noopener noreferrer"; }
    }
    notes.querySelector(".toc")?.remove();

    const headings = [...notes.querySelectorAll(".notes > section[id], section[id]")].map((s) => ({
      id: s.id,
      title: (s.querySelector("h2") || s).textContent.trim(),
    }));
    const box = node("div", { className: "video-note", lang: source.documentElement.lang || "tr" });
    box.append(...document.adoptNode(notes).childNodes);

    // Optional language switcher tabs from item.langs
    const langOwner = item || items.find((it) => (it.langs || []).some((l) => l.file === file));
    if (langOwner?.langs?.length) {
      const tabs = node("nav", { className: "tabs" });
      tabs.setAttribute("aria-label", "Dil");
      for (const l of langOwner.langs) {
        const a = link("", `?not=${l.file}`, l.label);
        if (l.file === file) a.setAttribute("aria-current", "page");
        tabs.append(a);
      }
      const h1 = box.querySelector("h1");
      if (h1) h1.after(tabs); else box.prepend(tabs);
    }

    document.title = `${source.title || item?.title || "Not"} · ${api.codeOf(course)} · AkdenizOS Lec`;
    main.replaceChildren(box);
    api.renderMath(box);
    api.here(langOwner ? api.pageOf(course, langOwner) : `?not=${file}`, headings.length ? api.outline(headings) : null);
  }

  /* ── Router ── */
  try {
    const data = await api.menu();
    const items = data.parts.flatMap((p) => p.items);

    // 1. Practice mode (?pratik=queue | ?pratik=mixed)
    if (params.has("pratik")) {
      await api.initPractice(main, course, params.get("pratik"));
      return;
    }

    // 2. Unified Question Bank & Exam Archive (?sorular)
    if (params.has("sorular")) {
      if (!api.initQuestionBank) await loadScript(`${api.LEC}assets/questions.js${api.VERSION}`);
      await api.initQuestionBank(main, course, data);
      return;
    }

    // 3. Interactive Lesson (?konu=<slug>)
    if (params.has("konu")) {
      const targetSlug = params.get("konu").replace(/[^\w-]/g, "");
      const item = items.find((it) => (it.kind === "lesson" || it.slug) && it.slug === targetSlug);
      if (!item) return api.initHome(main);
      const lessonPath = item.file || `${data._legacy ? "lab" : "lessons"}/${item.slug}.html`;
      const file = await repo.read(lessonPath);
      document.title = `${item.title} · ${api.codeOf(course)} · AkdenizOS Lec`;
      await showLesson(item, items, data, file);
      scrollToHash();
      return;
    }

    // 4. Note reader (?not=<path>, .md or .html)
    if (params.has("not")) {
      const targetFile = params.get("not").replace(/^\/+/, "");
      const item = items.find((it) => it.file === targetFile);
      if (targetFile.endsWith(".html")) {
        await showHtmlNote(targetFile, item, items);
      } else {
        const part = item ? data.parts.find((p) => p.items.includes(item)) : null;
        const noteItem = item || { kind: "note", file: targetFile, title: targetFile.split("/").pop() };
        document.title = `${noteItem.title} · ${api.codeOf(course)} · AkdenizOS Lec`;
        await showMarkdownNote(noteItem, part, items, data);
      }
      scrollToHash();
      return;
    }

    // 5. Course Home
    api.initHome(main);
    scrollToHash();
  } catch (e) {
    console.error(e);
    main.replaceChildren(node("p", { textContent: "Sayfa yüklenemedi. Bağlantını kontrol edip sayfayı yenile." }));
  }
});
