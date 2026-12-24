/* Shows the video notes of the course repo: resources/videos/ in English, resources/videos/tr/ in Turkish.
   ?sayfa=<path under resources/videos/> picks the page; without it the Turkish index opens. */
document.addEventListener("DOMContentLoaded", () => {
  "use strict";
  const FOLDER = "resources/videos/";
  const PAGE = /^(tr\/)?[\w-]+\.html$/;
  const asked = new URLSearchParams(location.search).get("sayfa") || "";
  const page = PAGE.test(asked) ? asked : "tr/index.html";
  const file = page.replace("tr/", ""), english = page === file;
  const load = document.getElementById("load");

  // Images come from the host that served the page; links to other notes stay in this viewer.
  function relink(notes, root) {
    const base = root + page;
    for (const img of notes.querySelectorAll("img")) img.src = new URL(img.getAttribute("src"), base).href;
    for (const a of notes.querySelectorAll("a[href]:not([href^='#'])")) {
      const url = new URL(a.getAttribute("href"), base);
      const target = url.href.startsWith(root) ? url.pathname.slice(new URL(root).pathname.length) : "";
      a.href = PAGE.test(target) ? `?sayfa=${target}${url.hash}` : url.href;
    }
  }

  function languages() {
    const tabs = document.createElement("nav");
    tabs.className = "tabs";
    tabs.setAttribute("aria-label", "Dil");
    for (const [name, path, on] of [["Türkçe", `tr/${file}`, !english], ["English", file, english]]) {
      const a = document.createElement("a");
      a.href = `?sayfa=${path}`;
      a.textContent = name;
      if (on) a.setAttribute("aria-current", "page");
      tabs.append(a);
    }
    return tabs;
  }

  Lab.repo("cse-483").read(FOLDER + page).then(({ text, host }) => {
    const source = new DOMParser().parseFromString(text, "text/html");
    const notes = source.querySelector("main"), foot = source.querySelector(".foot");
    if (foot) notes.append(foot);
    relink(notes, host + FOLDER);
    // The course menu lists the sections, so the page's own list is left out.
    notes.querySelector(".toc")?.remove();
    const headings = [...notes.querySelectorAll(".notes > section[id]")].map((s) => ({ id: s.id, title: s.querySelector("h2").textContent }));
    Lab.here(`video-notlari.html?sayfa=tr/${file}`, headings.length ? Lab.outline(headings) : null);

    const box = document.createElement("div");
    box.className = "video-note";
    box.lang = source.documentElement.lang;
    box.append(...document.adoptNode(notes).childNodes);
    box.querySelector("h1").after(languages());
    document.title = `${source.title} · AkdenizOS Lab`;
    load.replaceWith(box);
    if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
  }).catch(() => {
    load.textContent = "Notlar yüklenemedi. Bağlantını kontrol edip sayfayı yenile.";
  });
});
