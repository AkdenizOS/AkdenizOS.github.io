/* The search dialog (⌘K / Ctrl+K). Searches course page titles, repo names, student projects,
   and full text/questions from each course repo's search.json (with legacy lab/arama.json fallback). */
(() => {
  "use strict";
  const api = window.Lec || window.Lab;
  const LIMIT = 30;
  const fold = (text) => text.normalize("NFC").replace(/[^]/gu, (c) => {
    const plain = c.toLocaleLowerCase("tr").normalize("NFD").replace(/\p{M}/gu, "").replace("ı", "i");
    return plain.length === c.length ? plain : c;
  });
  const SYMBOLS = { alpha: "α", beta: "β", mu: "μ", sigma: "σ", chi: "χ", rho: "ρ", lambda: "λ", theta: "θ", Theta: "Θ", Omega: "Ω", pi: "π", epsilon: "ε", delta: "δ", Delta: "Δ", eta: "η",
    le: "≤", leq: "≤", ge: "≥", geq: "≥", ne: "≠", neq: "≠", pm: "±", times: "×", cdot: "·", sqrt: "√", sum: "Σ" };
  const clean = (text) => text.normalize("NFC").replace(/\\([a-zA-Z]+)|[$\\{}]/g, (m, name) => SYMBOLS[name] || "");
  const entries = [];
  let pending = 0, failed = false;

  const add = (course, kind, title, where, href, text, code = "") => {
    const body = clean(text), name = `${clean(title)} ${code} ${code.replace("-", "")}`;
    entries.push({ course, kind, title: clean(title), where, href, body, foldedTitle: fold(name), folded: fold(`${name} ${where} ${body}`) });
  };

  const node = (tag, className, ...children) => {
    const n = document.createElement(tag);
    if (className) n.className = className;
    n.append(...children);
    return n;
  };
  function marked(text, terms) {
    const folded = fold(text), out = document.createDocumentFragment();
    let from = 0;
    while (from < text.length) {
      const hits = terms.map((t) => [folded.indexOf(t, from), t.length]).filter(([at]) => at >= 0).sort((a, b) => a[0] - b[0] || b[1] - a[1]);
      if (!hits.length) break;
      const [at, length] = hits[0];
      out.append(text.slice(from, at), node("mark", "", text.slice(at, at + length)));
      from = at + length;
    }
    out.append(text.slice(from));
    return out;
  }
  function snippet(body, terms) {
    const folded = fold(body), at = Math.min(...terms.map((t) => folded.indexOf(t)).filter((n) => n >= 0));
    const start = Number.isFinite(at) ? Math.max(0, body.lastIndexOf(" ", Math.max(0, at - 40)) + 1) : 0;
    return (start ? "… " : "") + body.slice(start, start + 150) + (body.length > start + 150 ? " …" : "");
  }

  const input = node("input", "search__input");
  Object.assign(input, { type: "text", name: "ara", autocomplete: "off", spellcheck: false });
  input.placeholder = api.course() ? `${api.codeOf(api.course())} içinde ve tüm derslerin konularında ara` : "Tüm derslerde ara";
  for (const [name, value] of Object.entries({ role: "combobox", "aria-expanded": "true", "aria-controls": "search-list", "aria-label": "Ara" })) input.setAttribute(name, value);
  const list = node("div", "search__list");
  list.id = "search-list";
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", "Sonuçlar");
  const note = node("p", "search__note");
  note.setAttribute("role", "status");
  const close = node("button", "btn btn--sm", "Kapat");
  close.type = "button";
  const dialog = node("dialog", "search", node("div", "search__bar", input, close), note, list);
  dialog.setAttribute("aria-label", "Arama");
  document.body.append(dialog);

  let active = -1;
  function select(k) {
    const options = list.children;
    if (!options.length) { active = -1; input.removeAttribute("aria-activedescendant"); return; }
    active = (k + options.length) % options.length;
    [...options].forEach((o, i) => o.setAttribute("aria-selected", i === active));
    options[active].scrollIntoView({ block: "nearest" });
    input.setAttribute("aria-activedescendant", options[active].id);
  }

  function search() {
    const terms = fold(input.value).split(/\s+/).filter(Boolean);
    const found = [];
    if (terms.join("").length > 1) {
      for (const e of entries) {
        if (!terms.every((t) => e.folded.includes(t))) continue;
        const inTitle = terms.every((t) => e.foldedTitle.includes(t));
        found.push([(inTitle ? 0 : 4) + (e.course === api.course() ? 0 : 1) + e.kind * 2, e]);
      }
      found.sort((a, b) => a[0] - b[0]);
    }
    list.replaceChildren(...found.slice(0, LIMIT).map(([, e], k) => {
      const a = node("a", "search__item", node("strong", "", marked(e.title, terms)), node("small", "", `${api.codeOf(e.course)} · ${e.where}`));
      if (e.body) a.append(node("span", "", marked(snippet(e.body, terms), terms)));
      a.href = e.href;
      if (!e.href.startsWith(location.origin)) Object.assign(a, { target: "_blank", rel: "noopener noreferrer" });
      a.id = `search-${k}`;
      a.tabIndex = -1;
      a.setAttribute("role", "option");
      return a;
    }));
    select(0);
    list.scrollTop = 0;
    note.textContent = terms.join("").length < 2 ? "Konu, kavram ya da soru yaz."
      : `${found.length > LIMIT ? `${found.length} sonuçtan ilk ${LIMIT} tanesi` : found.length ? `${found.length} sonuç` : "Sonuç yok"}${pending ? " · dizin yükleniyor…" : failed ? " · bazı derslerin dizini yüklenemedi" : ""}`;
  }

  input.addEventListener("input", search);
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      select(active + (e.key === "ArrowDown" ? 1 : -1));
    } else if (e.key === "Enter" && active >= 0) {
      e.preventDefault();
      list.children[active].click();
    }
  });
  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (e) => { if (e.target === dialog || e.target.closest(".search__item")) dialog.close(); });

  const track = (task) => {
    pending++;
    task.catch(() => { failed = true; }).finally(() => { pending--; search(); });
  };
  for (const c of api.COURSES) {
    add(c.slug, 0, c.title, "Ders", new URL(`../${c.slug}/`, document.currentScript.src).href, c.desc, c.slug);
    track(api.loadCourse(c.slug).then(({ parts }) => parts.forEach((p) => p.items.forEach((it) =>
      add(c.slug, 0, it.title, p.title, api.pageOf(c.slug, it), it.desc || "")))));
    if (!api.course() || api.course() === c.slug) {
      track(api.repo(c.slug).json("search.json").catch(() => api.repo(c.slug).json("lab/arama.json")).then((rows) => rows.forEach(([page, title, address, text]) =>
        add(c.slug, (page === "Soru" || page === "Çıkmış Soru") ? 2 : 1, title, page, api.pageOf(c.slug, { page: address }), text))));
    }
  }

  for (const r of api.REPOS) add(r.code.toLowerCase(), 0, r.name, r.year ? `Ders reposu${r.empty ? ", henüz boş" : ""}` : "GitHub", r.url, r.alias, r.year ? r.code : "");
  track(api.loadProjects().then((all) => all.forEach((p) =>
    add("proje", 0, p.title, "Öğrenci projesi", p.url || `https://github.com/${p.repo}`, `${p.blurb} ${(p.tags || []).join(" ")}`))));

  api.openSearch = () => {
    if (dialog.open) return dialog.close();
    dialog.showModal();
    input.select();
    search();
  };
})();
