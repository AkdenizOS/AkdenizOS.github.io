/* Shows the video notes of the course repo: resources/videos/ in English, resources/videos/tr/ in Turkish.
   ?sayfa=<path under resources/videos/> picks the page; without it the Turkish index opens. */
(() => {
  const REPO = "AkdenizOS/CSE-483-Entrepreneurship";
  const FOLDER = "resources/videos/";
  const HOSTS = [`https://raw.githubusercontent.com/${REPO}/main/`, `https://cdn.jsdelivr.net/gh/${REPO}@main/`];
  const PAGE = /^(tr\/)?[\w-]+\.html$/;

  const asked = new URLSearchParams(location.search).get("sayfa") || "";
  const page = PAGE.test(asked) ? asked : "tr/index.html";
  const load = document.getElementById("load");

  async function read(file) {
    for (const host of HOSTS) {
      try {
        const response = await fetch(host + FOLDER + file, { cache: "no-cache" });
        if (response.ok) return { text: await response.text(), root: host + FOLDER };
      } catch (e) { /* try the next source */ }
    }
    throw new Error("no source answered");
  }

  // Images point at the repo; links between the notes stay on this page.
  function relink(notes, root) {
    const base = root + page;
    for (const img of notes.querySelectorAll("img")) img.src = new URL(img.getAttribute("src"), base).href;
    for (const a of notes.querySelectorAll("a[href]:not([href^='#'])")) {
      const url = new URL(a.getAttribute("href"), base);
      const target = url.href.startsWith(root) ? url.pathname.slice(new URL(root).pathname.length) : "";
      a.href = PAGE.test(target) ? `?sayfa=${target}${url.hash}` : url.href;
    }
  }

  Promise.all([read(page), read("style.css")]).then(([html, css]) => {
    const source = new DOMParser().parseFromString(html.text, "text/html");
    const notes = source.querySelector(".wrap");
    relink(notes, html.root);
    document.getElementById("notes-style").textContent = css.text;
    document.documentElement.lang = source.documentElement.lang;
    document.title = `${source.title} · AkdenizOS Lab`;
    load.replaceWith(document.adoptNode(notes));
    if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
  }).catch(() => {
    load.textContent = "Notlar yüklenemedi. Bağlantını kontrol edip sayfayı yenile.";
  });
})();
