/* ============================================================
   AkdenizOS Lec — shared behaviour for course, lesson, note,
   question bank and practice pages (Course Standard v2).
   Progress lives in localStorage only (per browser, no account).
   Exposes window.Lec and window.Lab (alias for lesson scripts).
   ============================================================ */
(function () {
  "use strict";

  const store = {
    get(key, fallback) {
      try {
        const v = localStorage.getItem("lec:" + key) ?? localStorage.getItem("lab:" + key);
        return v ? JSON.parse(v) : fallback;
      } catch (e) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem("lec:" + key, JSON.stringify(value)); } catch (e) { /* private mode */ }
    }
  };

  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  /* ── Maths: KaTeX auto-render when CDN loaded ── */
  function renderMath(root) {
    if (window.renderMathInElement && root) {
      window.renderMathInElement(root, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "$", right: "$", display: false }
        ],
        ignoredTags: ["script", "noscript", "style", "textarea", "pre", "code"],
        throwOnError: false
      });
    }
  }

  /* ── Array view: boxes with marks, pointers and indices ── */
  function arrayView(values, opts) {
    opts = opts || {};
    const marks = opts.marks || {};
    const ptrs = opts.pointers || {};
    const ptrAt = {};
    Object.keys(ptrs).forEach((name) => {
      const i = ptrs[name];
      if (i === null || i === undefined) return;
      (ptrAt[i] = ptrAt[i] || []).push(name);
    });
    const cells = values.map((v, i) => {
      const m = marks[i] ? " m-" + marks[i].split(" ").join(" m-") : "";
      const p = ptrAt[i] ? `<span class="ptr">${esc(ptrAt[i].join(","))}↓</span>` : "";
      const idx = opts.hideIndex ? "" : `<small>${i + (opts.base || 0)}</small>`;
      return `<div class="arr__cell${m}">${p}${esc(v)}${idx}</div>`;
    });
    Object.keys(ptrAt).forEach((k) => {
      if (+k >= values.length || +k < 0) cells.push(`<div class="arr__cell m-dim"><span class="ptr">${esc(ptrAt[k].join(","))}↓</span>·</div>`);
    });
    return `<div class="arr-wrap"><div class="arr">${cells.join("")}</div></div>`;
  }

  /* ── Code view: one highlighted line ── */
  function codeView(lines, on) {
    return `<div class="codeview">${lines.map((l, i) => `<div class="${i === on ? "on" : ""}">${esc(l) || " "}</div>`).join("")}</div>`;
  }

  /* ── Stepper: frames + render(frame, index, stageEl) ── */
  function stepper(el, cfg) {
    const frames = cfg.frames || [];
    el.classList.add("stepper");
    el.innerHTML =
      (cfg.title ? `<div class="stepper__title">${esc(cfg.title)}</div>` : "") +
      `<div class="stepper__stage"></div><div class="stepper__caption"></div>
       <div class="stepper__controls">
         <button class="btn btn--sm" data-a="reset" title="Başa dön">⏮</button>
         <button class="btn btn--sm" data-a="prev" title="Geri">◀</button>
         <button class="btn btn--sm btn--accent" data-a="play">▶ Oynat</button>
         <button class="btn btn--sm" data-a="next" title="İleri">▶|</button>
         <span class="stepper__count"></span>
       </div>`;
    const stage = el.querySelector(".stepper__stage");
    const cap = el.querySelector(".stepper__caption");
    const cnt = el.querySelector(".stepper__count");
    const playBtn = el.querySelector('[data-a="play"]');
    let i = 0, timer = null;
    function show() {
      const f = frames[i];
      cfg.render(f, i, stage);
      cap.innerHTML = f && f.caption ? f.caption : "";
      cnt.textContent = `${i + 1} / ${frames.length}`;
      renderMath(cap);
      renderMath(stage);
    }
    function stop() { clearInterval(timer); timer = null; playBtn.textContent = "▶ Oynat"; }
    el.querySelector(".stepper__controls").addEventListener("click", (e) => {
      const a = e.target.closest("[data-a]");
      if (!a) return;
      const act = a.dataset.a;
      if (act === "reset") { stop(); i = 0; }
      if (act === "prev") { stop(); i = Math.max(0, i - 1); }
      if (act === "next") { stop(); i = Math.min(frames.length - 1, i + 1); }
      if (act === "play") {
        if (timer) { stop(); return; }
        if (i >= frames.length - 1) i = 0;
        playBtn.textContent = "❚❚ Durdur";
        timer = setInterval(() => {
          if (i >= frames.length - 1) { stop(); return; }
          i++; show();
        }, cfg.interval || 1100);
      }
      show();
    });
    show();
    return { go(n) { i = n; show(); } };
  }

  /* ── Review queue (successive relearning, 6-hour gap) ── */
  const RELEARN_GAP = 6 * 3600 * 1000;
  function queueGet(course) { return store.get(`${course}/queue`, {}); }
  function recordAnswer(course, item, ok) {
    const q = queueGet(course);
    const key = `${item.slug}#${item.id}`;
    const prev = q[key];
    if (!ok) {
      q[key] = { slug: item.slug, id: item.id, title: item.title, html: item.html, page: item.page || "", due: Date.now(), streak: 0, misses: (prev ? prev.misses : 0) + 1 };
    } else if (prev && Date.now() >= prev.due) {
      prev.streak += 1;
      if (prev.streak >= 2) delete q[key];
      else prev.due = Date.now() + RELEARN_GAP;
    }
    store.set(`${course}/queue`, q);
  }

  function mcqToQuizHtml(q) {
    const opts = q.options.map((text, idx) =>
      `<button class="quiz__opt"${idx === q.answer ? " data-correct" : ""}>${esc(text)}<span class="why">${esc(idx === q.answer ? (q.why || "Doğru seçenek.") : (q.why || ""))}</span></button>`
    ).join("");
    return `<div class="quiz" id="${esc(q.id)}"><p class="quiz__q">${esc(q.stem)}</p>${opts}</div>`;
  }

  /* ── Quiz ── */
  function initQuiz(q, course, lesson, opt) {
    opt = opt || {};
    const key = `${course}/${lesson}/quiz`;
    const id = q.id || "";
    const pristine = opt.html || q.outerHTML;
    const lessonTitle = opt.title || (document.querySelector(".lesson-head h1") || {}).textContent || lesson;
    const opts = Array.from(q.querySelectorAll(".quiz__opt"));
    if (!q.querySelector(".quiz__tag")) q.insertAdjacentHTML("afterbegin", '<div class="quiz__tag">Kendini dene</div>');
    if (!q.querySelector(".quiz__retry")) q.insertAdjacentHTML("beforeend", '<button class="btn btn--sm quiz__retry">↺ Yeniden dene</button>');
    opts.forEach((o) => {
      o.type = "button";
      o.addEventListener("click", () => {
        if (q.classList.contains("is-answered")) return;
        q.classList.add("is-answered");
        opts.forEach((x) => { if (x.hasAttribute("data-correct")) x.classList.add("is-correct"); });
        if (!o.hasAttribute("data-correct")) o.classList.add("is-wrong");
        const ok = o.hasAttribute("data-correct");
        const res = store.get(key, {});
        res[id] = ok;
        store.set(key, res);
        const first = store.get(`${course}/${lesson}/first`, {});
        if (!(id in first)) { first[id] = ok; store.set(`${course}/${lesson}/first`, first); }
        recordAnswer(course, { slug: lesson, id, title: lessonTitle.trim(), html: pristine, page: opt.page || "" }, ok);
        q.dispatchEvent(new CustomEvent("lab:answered", { bubbles: true, detail: { ok } }));
      });
    });
    q.querySelector(".quiz__retry").addEventListener("click", () => {
      q.classList.remove("is-answered");
      opts.forEach((x) => x.classList.remove("is-correct", "is-wrong"));
    });
  }

  /* ── Shared Exam Question Box renderer (used by data-exam-ref, end-of-lesson, and ?sorular) ── */
  function renderExamBox(q, repoObj, host) {
    const baseHost = host || repoObj.rawBase;
    const label = q.label || [q.number, q.points ? `${q.points} puan` : ""].filter(Boolean).join(" · ") || q.id;
    let imgHtml = "";
    if (q.image) {
      const src = /^(https?:|data:)/.test(q.image) ? q.image : baseHost + q.image;
      const dims = (q.imageWidth ? ` width="${q.imageWidth}"` : "") + (q.imageHeight ? ` height="${q.imageHeight}"` : "");
      const paperLink = q.paper
        ? ` <a href="${esc(repoObj.page + q.paper)}" target="_blank" rel="noopener noreferrer">Sınav kâğıdının tamamı ↗</a>`
        : "";
      imgHtml = `<figure class="exam-fig">
        <a href="${esc(src)}" target="_blank" rel="noopener noreferrer"><img src="${esc(src)}"${dims} loading="lazy" alt="${esc(q.imageAlt || q.summary || label)}" /></a>
        <figcaption class="src">${esc(q.number || label)} · Büyütmek için görsele tıkla.${paperLink}</figcaption>
      </figure>`;
    } else if (q.paper) {
      imgHtml = `<p class="src"><a href="${esc(repoObj.page + q.paper)}" target="_blank" rel="noopener noreferrer">Sınav kâğıdını aç ↗</a></p>`;
    }
    const stemHtml = q.stemHtml || (q.stem ? `<p>${esc(q.stem)}</p>` : (q.summary ? `<p>${esc(q.summary)}</p>` : ""));
    const hintsHtml = (q.hints || []).map((h, idx) =>
      `<details class="hint"><summary>İpucu${q.hints.length > 1 ? ` ${idx + 1}` : ""}</summary><div><p>${h}</p></div></details>`
    ).join("");
    const solBody = q.solutionHtml || (q.solution ? `<p>${esc(q.solution)}</p>` : "");
    const solHtml = solBody ? `<details class="reveal"><summary>Çözümü göster</summary><div>${solBody}</div></details>` : "";
    const noteHtml = q.note ? `<p class="src">Not: ${esc(q.note)}</p>` : "";
    return `<div class="box box--exam" data-exam="${esc(q.id)}">
      <span class="box__label">${esc(label)}</span>
      ${imgHtml}${stemHtml}${hintsHtml}${solHtml}${noteHtml}
    </div>`;
  }

  /* ── Practice view: review queue and mixed test (?pratik=queue | ?pratik=mixed) ── */
  async function initPractice(main, course, mode) {
    mode = mode === "mixed" ? "mixed" : "queue";
    await menuReady;
    const data = menu.data.get(course);
    document.title = `${mode === "mixed" ? "Karışık test" : "Tekrar kuyruğu"} · ${codeOf(course)} · AkdenizOS Lec`;
    main.innerHTML = `<header class="home-head" data-practice-head></header>
      <div class="course-actions">
        <a class="btn btn--sm" href="?pratik=queue"${mode === "queue" ? ' aria-current="page"' : ""}>Tekrar kuyruğu</a>
        <a class="btn btn--sm" href="?pratik=mixed"${mode === "mixed" ? ' aria-current="page"' : ""}>Karışık test (10 soru)</a>
        ${data.questions ? '<a class="btn btn--sm" href="?sorular">Soru bankası</a>' : ""}
        <a class="btn btn--sm" href="./">Ders sayfası</a>
      </div>
      <div data-practice-list></div>`;
    here(`?pratik=${mode}`);
    const list = main.querySelector("[data-practice-list]");
    const head = main.querySelector("[data-practice-head]");

    const render = (items) => {
      list.innerHTML = "";
      items.forEach((it, k) => {
        const wrap = document.createElement("div");
        wrap.className = "practice-item";
        const link = it.page ? it.page : (it.slug && it.slug !== "sorular" ? `?konu=${it.slug}` : `?sorular#${it.id}`);
        const linkLabel = link.startsWith("?sorular") ? "soru bankasında aç" : "derse git";
        wrap.innerHTML = `<div class="src">${k + 1}. ${esc(it.title)} · <a href="${esc(link)}">${linkLabel}</a></div>${it.html}`;
        list.appendChild(wrap);
        const q = wrap.querySelector(".quiz");
        initQuiz(q, course, it.slug || "sorular", { html: it.html, title: it.title, page: link });
        q.addEventListener("lab:answered", (e) => {
          if (!e.detail.ok && mode === "queue") {
            const again = document.createElement("div");
            again.className = "practice-item";
            again.innerHTML = `<div class="src">Tekrar · ${esc(it.title)}</div>${it.html}`;
            list.appendChild(again);
            initQuiz(again.querySelector(".quiz"), course, it.slug || "sorular", { html: it.html, title: it.title, page: link });
            renderMath(again);
          }
        });
      });
      renderMath(list);
    };

    if (mode === "queue") {
      const all = Object.values(queueGet(course));
      const due = all.filter((x) => x.due <= Date.now()).sort((a, b) => b.misses - a.misses);
      const later = all.length - due.length;
      head.innerHTML = `<h1>Tekrar kuyruğu</h1><p class="lead">Yanlış cevapladığın sorular burada. Bir soru, iki ayrı oturumda doğru cevaplanınca kuyruktan çıkar (ikinci tekrar ilk doğrudan 6 saat sonra açılır). Şu an <b>${due.length}</b> soru hazır${later ? `, ${later} soru daha sonra açılacak` : ""}.</p>`;
      if (!due.length) {
        list.innerHTML = `<div class="box box--rule"><span class="box__label">Kuyruk boş</span><p>Şu an tekrar edilecek soru yok. <a href="?pratik=mixed">Karışık test</a> çözebilir ya da <a href="./">derse dönebilirsin</a>.</p></div>`;
      } else render(due);
      return;
    }

    head.innerHTML = `<h1>Karışık test</h1><p class="lead">Ders içi kontrol sorularından ve soru bankasından rastgele 10 soru. Konular karışık geldiği için önce yöntemi kendin seçersin; yanlışlar tekrar kuyruğuna girer.</p><p><button class="btn btn--sm" data-reshuffle>⇄ Yeni 10 soru</button></p>`;
    list.innerHTML = '<p class="src">Sorular yükleniyor…</p>';
    const pool = [];
    const parser = new DOMParser();
    const r = repo(course);
    const tasks = lessonsOf(course).map(async (l) => {
      try {
        const file = l.file || `${data._legacy ? "lab" : "lessons"}/${l.slug}.html`;
        const htmlText = (await r.read(file)).text;
        const doc = parser.parseFromString(htmlText, "text/html");
        doc.querySelectorAll("article.lesson .quiz").forEach((q) => {
          if (q.id) pool.push({ slug: l.slug, id: q.id, title: l.title, html: q.outerHTML, page: `?konu=${l.slug}` });
        });
      } catch (e) { /* skip */ }
    });
    if (data.questions) {
      tasks.push(loadQuestions(course).then((qdata) => {
        if (!qdata) return;
        const topicMap = Object.fromEntries((qdata.topics || []).map((t) => [t.id, t.title]));
        for (const q of qdata.questions || []) {
          if (q.type !== "mcq") continue;
          const tname = topicMap[q.topics?.[0]] || "Soru bankası";
          pool.push({ slug: "sorular", id: q.id, title: tname, html: mcqToQuizHtml(q), page: `?sorular#${q.id}` });
        }
      }).catch(() => {}));
    }
    await Promise.all(tasks);
    const pick = () => {
      const a = pool.slice();
      for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
      render(a.slice(0, 10));
    };
    head.querySelector("[data-reshuffle]").addEventListener("click", pick);
    if (!pool.length) list.innerHTML = '<p class="src">Karışık test için çoktan seçmeli soru bulunamadı.</p>';
    else pick();
  }

  /* ── Local development helper: ?local=1 on localhost reads course repos from /_repos/<repo>/ ── */
  const isLocalHost = ["localhost", "127.0.0.1"].includes(location.hostname);
  if (isLocalHost) {
    const lp = new URLSearchParams(location.search).get("local");
    try {
      if (lp === "1") sessionStorage.setItem("lec:local", "1");
      if (lp === "0") sessionStorage.removeItem("lec:local");
    } catch (e) {}
  }
  const useLocalRepos = () => {
    if (!isLocalHost) return false;
    try { return sessionStorage.getItem("lec:local") === "1"; } catch (e) { return false; }
  };

  /* ── Course repo reader (raw.githubusercontent.com + jsDelivr fallback + optional localhost /_repos/) ── */
  function repo(course) {
    const info = courseOf(course);
    const name = `AkdenizOS/${info.repo}`;
    const hosts = [];
    if (useLocalRepos()) hosts.push(`${location.origin}/_repos/${info.repo}/`);
    hosts.push(`https://raw.githubusercontent.com/${name}/main/`, `https://cdn.jsdelivr.net/gh/${name}@main/`);
    async function read(file) {
      for (const host of hosts) {
        try {
          const response = await fetch(host + file, { cache: "no-cache" });
          if (response.ok) return { text: await response.text(), host };
        } catch (e) { /* try next host */ }
      }
      throw new Error(`not found: ${file}`);
    }
    return {
      name,
      page: `https://github.com/${name}/blob/main/`,
      rawBase: hosts[0],
      read,
      json: async (file) => JSON.parse((await read(file)).text),
    };
  }

  /* ── Active courses list (loaded from lec/courses-data.js generated by akdenizos_lec.py sync-site) ── */
  const COURSES = Array.isArray(window.AKDENIZ_COURSES) ? window.AKDENIZ_COURSES : [
    { slug: "cse-301", repo: "CSE-301-Algorithms", title: "Algorithms", desc: "Algoritma analizi, sıralama, veri yapıları, graf algoritmaları, dinamik programlama ve greedy." },
    { slug: "cse-321", repo: "CSE-321-Statistical-Inference-and-Computation", title: "Statistical Inference and Computation", desc: "Sampling distribution, hypothesis test, confidence interval, iki sample, ANOVA, regression, nonparametric." },
    { slug: "cse-413", repo: "CSE-413-Optimization-Theory-and-Applications", title: "Optimization Theory and Applications", desc: "Modelleme, gradient ve Hessian, LP ve simplex, duality, sensitivity, gradient descent, Newton, KKT." },
    { slug: "cse-427", repo: "CSE-427-Wireless-Sensor-Networks", title: "Wireless Sensor Networks", desc: "Radio propagation, link metric'leri, energy, MAC protokolleri, TSCH, 6LoWPAN ve RPL." },
    { slug: "cse-435", repo: "CSE-435-Formal-Languages-and-Automata", title: "Formal Languages and Automata", desc: "DFA, NFA, regular expression, pumping lemma, CFG, PDA ve CFL pumping lemma." },
    { slug: "cse-481", repo: "CSE-481-Engineering-Economics", title: "Engineering Economics", desc: "Nakit akışı, faiz, ekonomik alternatifler, piyasa verisi ve dönem projesi." },
    { slug: "cse-483", repo: "CSE-483-Entrepreneurship", title: "Entrepreneurship", desc: "Fırsat, customer discovery, feasibility, pazarlama, finans planı, iş modeli ve KOSGEB eğitimi." },
    { slug: "cse-491", repo: "CSE-491-Senior-Design-Project-I", title: "Senior Design Project I", desc: "Proje süreci, danışman toplantıları, proposal, requirements, design, ara rapor, test ve final teslimi." },
  ];

  const YEARS = ["1", "2", "3", "4"];
  const icon = (paths, size) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const PROGRAMS = [
    { id: "cse", name: "CSE", icon: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/>' },
    { id: "aie", name: "AIE", icon: '<path d="M11 4l1.9 5.1L18 11l-5.1 1.9L11 18l-1.9-5.1L4 11l5.1-1.9ZM19 16v5M16.5 18.5h5"/>' },
  ];
  const LEC = new URL("../", document.currentScript.src).href;
  const VERSION = new URL(document.currentScript.src).search;
  const courseOf = (course) => COURSES.find((c) => c.slug === course);
  const codeOf = (course) => course.replace("-", " ").toUpperCase();
  const yearOf = (course) => course.match(/\d/)[0];
  const programOf = (course) => course.startsWith("aie-") ? "aie" : "cse";

  const REPOS = (typeof AKDENIZ_REPOS !== "undefined" ? AKDENIZ_REPOS : [])
    .filter((r) => !COURSES.some((c) => r.url.endsWith("/" + c.repo)))
    .map((r) => ({ ...r, code: r.year ? r.url.split("/").pop().match(/^[A-Z]+-\w+/)[0] : "Proje", alias: (typeof REPO_ALIASES !== "undefined" ? REPO_ALIASES[r.code] : "") || "" }));
  const reposIn = (year) => REPOS.filter((r) => String(r.year) === year && programOf(r.code.toLowerCase()) === menu.program);
  const repoLink = (r) => `<a class="repo-link" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer"><span>${r.year ? `<small>${r.code.replace("-", " ")}</small>` : ""}${esc(r.name)}</span><small>↗</small></a>`;
  const waiting = (repos) => repos.length ? `<details class="toc__part"><summary>Henüz boş (${repos.length})</summary><div><p class="toc__note">Bu derslerden birini aldıysan ilk notu sen ekle: <a href="${LEC}../contribute.html">nasıl yapılır?</a></p>${repos.map(repoLink).join("")}</div></details>` : "";
  const inYear = (year) => COURSES.filter((c) => yearOf(c.slug) === year && programOf(c.slug) === menu.program);

  /* ── Normalize course.json (v2) or legacy lab/menu.json into unified internal shape ── */
  function normalizeCourse(raw, legacy) {
    const out = { ...raw, _legacy: Boolean(legacy) };
    if (Array.isArray(raw.questions)) out.questions = raw.questions[0];
    out.parts = (raw.parts || []).map((p) => ({
      ...p,
      items: (p.items || []).map((it) => {
        if (it.kind) return it;
        if (it.slug) return { ...it, kind: "lesson", file: it.file || `${legacy ? "lab" : "lessons"}/${it.slug}.html` };
        if (it.file && it.file.endsWith(".md")) return { ...it, kind: "note" };
        if (it.page && it.page.startsWith("?sorular")) return { ...it, kind: "questions", hash: it.page.split("#")[1] || "" };
        if (it.file) return { ...it, kind: "file" };
        return { ...it, kind: "file" };
      }),
    }));
    return out;
  }

  /* ── Navigation & menu ── */
  const menu = { year: null, program: null, course: null, data: new Map(), href: null, inside: null };
  const wide = window.matchMedia("(min-width: 1200px)"), narrow = window.matchMedia("(max-width: 900px)");
  const root = document.documentElement;
  const roomBeside = () => wide.matches || (root.dataset.menu === "closed" && !narrow.matches);
  let menuReady;

  function pageOf(course, it) {
    if (!it) return new URL("./", `${LEC}${course}/`).href;
    if (it.kind === "lesson" || (!it.kind && it.slug)) return new URL(`?konu=${it.slug}`, `${LEC}${course}/`).href;
    if (it.kind === "note" || it.kind === "html-note") return new URL(`?not=${it.file}`, `${LEC}${course}/`).href;
    if (it.kind === "questions") return new URL(`?sorular${it.hash ? "#" + it.hash : ""}`, `${LEC}${course}/`).href;
    if (it.kind === "file") return repo(course).page + it.file;
    if (it.file && !it.page && !it.file.endsWith(".md")) return repo(course).page + it.file;
    const page = it.page || (it.file ? `?not=${it.file}` : "./");
    return new URL(page, `${LEC}${course}/`).href;
  }

  const lessonsOf = (course) => (menu.data.get(course)?.parts || []).flatMap((p) => p.items).filter((it) => it.kind === "lesson" || it.slug);

  const onGitHub = (repos, fold) => fold && repos.length
    ? `<details class="toc__part"><summary>Yalnız GitHub'da (${repos.length})</summary><div>${repos.map(repoLink).join("")}</div></details>` : repos.map(repoLink).join("");
  const examChip = (part) => part.exam ? `<span class="chip chip--${part.exam}">${part.exam === "vize" ? "Vize" : "Final"}</span>` : "";
  const partsHtml = (course) => menu.data.get(course).parts.map((part) =>
    `<details class="toc__part" name="toc-part-${course}"><summary><span>${esc(part.title)}</span>${examChip(part)}</summary><ul>${part.items.map((it) => {
      const href = pageOf(course, it), outside = !href.startsWith(LEC);
      return `<li><a href="${esc(href)}"${outside ? ' target="_blank" rel="noopener noreferrer"' : ""}><span>${esc(it.title)}</span>${it.count || outside ? `<small>${it.count || "↗"}</small>` : ""}</a></li>`;
    }).join("")}</ul></details>`).join("");

  function drawCourse(course, data) {
    menu.data.set(course, data);
    const body = document.querySelector(`.toc__course[data-slug="${course}"] > div`);
    if (!body) return;
    body.innerHTML = partsHtml(course);
    renderMath(body);
    if (course === menu.course) markHere(true);
  }

  function drawYear(year) {
    menu.year = year;
    const nav = document.getElementById("toc-list");
    nav.innerHTML = inYear(year).map(({ slug, title }) =>
      `<details class="toc__course" name="toc-course" data-slug="${slug}"${slug === menu.course ? " open" : ""}><summary><span>${esc(title)} <small>${codeOf(slug)}</small></span></summary><div>${menu.data.has(slug) ? partsHtml(slug) : '<p class="toc__note">Yükleniyor…</p>'}</div></details>`).join("")
      + onGitHub(reposIn(year).filter((r) => !r.empty), inYear(year).length) + waiting(reposIn(year).filter((r) => r.empty))
      || `<p class="toc__note">${year}. sınıf ${PROGRAMS.find((p) => p.id === menu.program).name} dersleri henüz yok.</p>`;
    nav.querySelectorAll(".toc__course").forEach((box) => box.addEventListener("toggle", () => {
      if (!box.open) return;
      loadCourse(box.dataset.slug).catch(() => {
        box.querySelector("div").innerHTML = '<p class="toc__note">Ders yüklenemedi. Bağlantını kontrol edip sayfayı yenile.</p>';
      });
    }));
    renderMath(nav);
    menu.paintSwitches?.();
    markHere(true);
  }

  function initYears(panel) {
    const box = document.createElement("div");
    box.className = "toc__year";
    box.innerHTML = `<details><summary><span></span></summary><div>
      <div class="switch" role="group" aria-label="Bölüm seç">${PROGRAMS.map((p) => `<button type="button" data-program="${p.id}">${icon(p.icon, 18)}${p.name}</button>`).join("")}</div>${YEARS.map((y) =>
      `<button type="button" data-year="${y}"><span>${y}. sınıf</span><small></small></button>`).join("")}</div></details>`;
    const drop = box.firstChild;
    menu.paintSwitches = () => {
      box.querySelector("summary span").textContent = `${PROGRAMS.find((p) => p.id === menu.program).name} · ${menu.year}. sınıf`;
      box.querySelectorAll("[data-year]").forEach((b) => {
        const count = inYear(b.dataset.year).length + reposIn(b.dataset.year).length;
        b.querySelector("small").textContent = count ? `${count} ders` : "Henüz yok";
        if (b.dataset.year === menu.year) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
      });
      box.querySelectorAll("[data-program]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.program === menu.program));
    };
    box.addEventListener("click", (e) => {
      const pick = e.target.closest("button");
      if (!pick) return;
      const { year = menu.year, program = menu.program } = pick.dataset;
      store.set("year", year);
      store.set("program", program);
      menu.program = program;
      drawYear(year);
      drawCatalog();
      drop.open = !!pick.dataset.program;
      if (!drop.open) drop.querySelector("summary").focus();
      panel.open = true;
    });
    document.addEventListener("click", (e) => { if (!box.contains(e.target)) drop.open = false; });
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || !drop.open) return;
      drop.open = false;
      drop.querySelector("summary").focus();
    });
    menu.paintSwitches();
    panel.before(box);
  }

  function placeInside(link) {
    document.querySelectorAll(".toc__inside, .onpage").forEach((n) => n.remove());
    const grid = document.querySelector(".lesson-grid");
    if (!menu.inside || !grid) return;
    const beside = roomBeside(), box = document.createElement(beside ? "aside" : "div");
    box.className = beside ? "onpage" : "toc__inside";
    if (beside) {
      box.setAttribute("aria-label", "Bu sayfada");
      box.innerHTML = '<p class="onpage__title">Bu sayfada</p>';
      grid.append(box);
    } else if (link) link.after(box);
    box.append(menu.inside);
  }

  function markHere(moved) {
    const nav = document.getElementById("toc-list");
    if (!nav || !menu.href) return;
    nav.querySelectorAll('.toc__part > ul > li > a[aria-current]').forEach((a) => a.removeAttribute("aria-current"));
    const link = Array.from(nav.querySelectorAll(".toc__part > ul > li > a")).find((a) => a.href === menu.href);
    const scrolled = document.querySelector(".onpage")?.scrollTop || 0;
    placeInside(link);
    const beside = document.querySelector(".onpage");
    if (beside) {
      beside.scrollTop = scrolled;
      const spot = beside.querySelector("[aria-current]")?.getBoundingClientRect(), view = beside.getBoundingClientRect();
      if (spot && (spot.top < view.top || spot.bottom > view.bottom)) beside.scrollTop += spot.top - view.top - view.height / 3;
    }
    if (!link) return;
    link.setAttribute("aria-current", "page");
    if (!moved) return;
    link.closest(".toc__part").open = true;
    link.closest(".toc__course").open = true;
    const panel = nav.closest("details");
    if (!panel.open) return;
    const spot = link.getBoundingClientRect(), view = panel.getBoundingClientRect();
    if (spot.top < view.top || spot.bottom > view.bottom - 80) panel.scrollTop += spot.top - view.top - view.height / 4;
  }

  function here(page, inside) {
    const href = new URL(page, `${LEC}${menu.course}/`).href;
    const moved = href !== menu.href;
    menu.href = href;
    menu.inside = inside || null;
    markHere(moved);
  }

  function outline(headings) {
    const list = document.createElement("div");
    list.className = "toc__outline";
    headings.forEach(({ id, title, sub }) => {
      const a = document.createElement("a");
      a.href = "#" + id;
      a.textContent = title;
      if (sub) a.className = "is-sub";
      list.append(a);
    });
    renderMath(list);
    let queued = false;
    const mark = () => {
      queued = false;
      const passed = headings.filter(({ id }) => document.getElementById(id)?.getBoundingClientRect().top < window.innerHeight / 3);
      const now = "#" + (passed[passed.length - 1] || headings[0] || {}).id;
      list.querySelectorAll("a").forEach((a) => {
        if (a.getAttribute("href") !== now) a.removeAttribute("aria-current");
        else if (!a.hasAttribute("aria-current")) {
          a.setAttribute("aria-current", "location");
          const panel = a.closest(".onpage");
          if (!panel) return;
          const spot = a.getBoundingClientRect(), view = panel.getBoundingClientRect();
          if (spot.top < view.top || spot.bottom > view.bottom) panel.scrollTop += spot.top - view.top - view.height / 3;
        }
      });
    };
    window.addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(mark); } }, { passive: true });
    requestAnimationFrame(mark);
    return list;
  }

  /* ── Course & Question Bank loaders ── */
  const loading = new Map();
  function loadCourse(course) {
    if (!loading.has(course)) {
      const task = readCourse(course);
      loading.set(course, task);
      task.catch(() => loading.delete(course));
    }
    return loading.get(course);
  }

  async function readCourse(course) {
    const known = store.get(`${course}/course`, null);
    if (known && !useLocalRepos()) drawCourse(course, known);
    const r = repo(course);
    try {
      let fresh;
      try {
        fresh = normalizeCourse(await r.json("course.json"), false);
      } catch (e) {
        fresh = normalizeCourse(await r.json("lab/menu.json"), true);
      }
      if (JSON.stringify(fresh) !== JSON.stringify(known) || useLocalRepos()) {
        if (!useLocalRepos()) store.set(`${course}/course`, fresh);
        drawCourse(course, fresh);
      }
    } catch (e) {
      if (!known) throw e;
    }
    return menu.data.get(course);
  }

  const questionsCache = new Map();
  function loadQuestions(course) {
    if (!questionsCache.has(course)) {
      const task = (async () => {
        const data = await loadCourse(course);
        if (!data.questions) return null;
        const res = await repo(course).read(data.questions);
        const parsed = JSON.parse(res.text);
        parsed._host = res.host;
        return parsed;
      })().catch(() => null);
      questionsCache.set(course, task);
    }
    return questionsCache.get(course);
  }

  function initMenu(course) {
    menu.course = course || null;
    menu.program = course ? programOf(course) : store.get("program", "cse");
    if (document.getElementById("toc-list")) drawYear(course ? yearOf(course) : store.get("year", "4"));
    if (course) {
      menuReady = loadCourse(course);
      menuReady.catch(() => {});
    }
    const panel = document.querySelector(".toc > details");
    if (!panel) return;
    initYears(panel);
    initSidebar();
    const sync = () => { panel.open = !narrow.matches; markHere(true); };
    sync();
    narrow.addEventListener("change", sync);
    wide.addEventListener("change", () => markHere(false));
    document.addEventListener("click", (e) => {
      if (narrow.matches && panel.open && (e.target.closest(".toc a, #toc-list button") || !e.target.closest(".toc"))) panel.open = false;
    });
  }

  function initSidebar() {
    const toc = document.querySelector(".toc");
    const b = document.createElement("button");
    b.type = "button";
    b.className = "menu-toggle";
    b.innerHTML = icon('<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M9.5 4.5v15"/>', 19);
    toc.id = "course-menu";
    b.setAttribute("aria-controls", toc.id);
    const paint = () => {
      const open = root.dataset.menu !== "closed";
      b.setAttribute("aria-expanded", open);
      b.title = open ? "Menüyü kapat" : "Menüyü aç";
      b.setAttribute("aria-label", b.title);
    };
    menu.show = (open) => {
      if (open) delete root.dataset.menu; else root.dataset.menu = "closed";
      store.set("sidebar", open ? "open" : "closed");
      paint();
      markHere(open);
    };
    b.addEventListener("click", () => menu.show(root.dataset.menu === "closed"));
    paint();
    document.querySelector(".navbar__brand").before(b);
  }

  /* ── Main Catalog page (/lec/) ── */
  function drawCatalog() {
    const box = document.querySelector("[data-catalog]");
    if (!box) return null;
    const lessons = YEARS.filter((y) => inYear(y).length).map((y) => `<h2>${y}. sınıf</h2><div class="home-cards">${inYear(y).map((c) =>
      `<a class="home-card" href="${c.slug}/"><small>${codeOf(c.slug)}</small><h3>${esc(c.title)}</h3><p>${esc(c.desc)}</p></a>`).join("")}</div>`).join("");
    const group = (title, repos) => repos.length ? `<h3>${title}</h3><div class="repo-list">${repos.filter((r) => !r.empty).map(repoLink).join("")}</div>${waiting(repos.filter((r) => r.empty))}` : "";
    box.innerHTML = `${lessons}<section id="son" hidden></section>
      <h2 id="repolar">Ders repoları</h2><p>Etkileşimli dersi henüz hazırlanmamış derslerin notları, slaytları ve sınavları GitHub'da.</p>
      ${YEARS.map((y) => group(`${y}. sınıf`, reposIn(y))).join("")}
      <h2 id="projeler">Öğrenci projeleri</h2><p>Öğrencilerin ders dışında yaptıkları. <a href="../contribute.html#proje">Seninkini de ekle.</a></p>
      <div class="home-cards" data-projects></div><h3>AkdenizOS'taki projeler</h3><div class="repo-list">${REPOS.filter((r) => !r.year).map(repoLink).join("")}</div>`;
    return Promise.all([drawRecent(box.querySelector("#son")), drawProjects(box.querySelector("[data-projects]"))]);
  }

  let projects;
  const loadProjects = () => projects ||= fetch(`${LEC}../showcase.json`, { cache: "no-cache" }).then((r) => r.json()).then((d) => d.projects);
  async function drawProjects(box) {
    try {
      box.innerHTML = (await loadProjects()).map((p) =>
        `<a class="home-card" href="${esc(p.url || `https://github.com/${p.repo}`)}" target="_blank" rel="noopener noreferrer"><small>${esc(p.repo.split("/")[0])}</small><h3>${esc(p.title)}</h3><p>${esc(p.blurb)}</p></a>`).join("");
    } catch (e) { box.remove(); }
  }

  async function drawRecent(box) {
    try {
      let last = store.get("recent", null);
      if (!last || Date.now() - last.at > 30 * 60 * 1000) {
        const response = await fetch("https://api.github.com/orgs/AkdenizOS/repos?sort=pushed&per_page=20");
        if (!response.ok) throw new Error(response.status);
        last = { at: Date.now(), repos: (await response.json()).map((r) => ({ name: r.name, at: r.pushed_at })) };
        store.set("recent", last);
      }
      const days = (at) => Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5);
      const when = new Intl.RelativeTimeFormat("tr", { numeric: "auto" });
      const rows = last.repos.map(({ name, at }) => {
        const course = COURSES.find((c) => c.repo === name), other = REPOS.find((r) => r.year && r.url.endsWith("/" + name));
        if (!course && !other) return "";
        const [href, code, title] = course ? [`${course.slug}/`, codeOf(course.slug), course.title] : [other.url, other.code.replace("-", " "), other.name];
        return `<a class="repo-link" href="${esc(href)}"${course ? "" : ' target="_blank" rel="noopener noreferrer"'}><span><small>${code}</small>${esc(title)}</span><small>${when.format(-days(at), "day")}</small></a>`;
      }).filter(Boolean).slice(0, 6);
      if (!rows.length) return;
      box.innerHTML = `<h2>Son güncellenenler</h2><div class="repo-list">${rows.join("")}</div>`;
      box.hidden = false;
    } catch (e) { /* stays hidden */ }
  }

  /* ── Unified Course Home ── */
  function initHome(main) {
    const course = menu.course;
    const data = menu.data.get(course);
    const { lead, start, parts, questions, resources, assignments } = data;
    const r = repo(course);
    const hasPractice = lessonsOf(course).length > 0 || Boolean(questions);
    const cards = parts.map((p, k) => {
      const href = pageOf(course, p.items[0]);
      const body = `${examChip(p)}<h2>${esc(p.title)}</h2><p>${esc(p.note || "")}</p>`;
      const tone = p.exam ? ` home-card--${p.exam}` : "";
      return href.startsWith(LEC)
        ? `<a class="home-card${tone}" href="${esc(href)}">${body}</a>`
        : `<button type="button" class="home-card${tone}" data-part="${k}">${body}</button>`;
    }).join("");

    let extraHtml = "";
    if (resources && resources.length) {
      const groups = new Map();
      for (const item of resources) {
        const g = item.group || "Kaynaklar";
        if (!groups.has(g)) groups.set(g, []);
        groups.get(g).push(item);
      }
      extraHtml += `<section class="home-section"><h2>Kaynaklar ve slaytlar</h2>${
        [...groups.entries()].map(([g, list]) =>
          `<h3>${esc(g)}</h3><div class="repo-list">${list.map((it) =>
            `<a class="repo-link" href="${esc(r.page + it.file)}" target="_blank" rel="noopener noreferrer"><span>${esc(it.title)}</span><small>↗</small></a>`
          ).join("")}</div>`
        ).join("")
      }</section>`;
    }
    if (assignments && assignments.length) {
      extraHtml += `<section class="home-section"><h2>Ödevler ve lab föyleri</h2><div class="repo-list">${
        assignments.map((it) =>
          `<a class="repo-link" href="${esc(r.page + it.file)}" target="_blank" rel="noopener noreferrer"><span>${esc(it.title)}</span><small>↗</small></a>`
        ).join("")
      }</div></section>`;
    }

    main.innerHTML = `<header class="home-head">
      <h1>${esc(data.title || courseOf(course).title)}</h1>
      ${lead ? `<p>${esc(lead)}</p>` : ""}
      <div class="course-actions">
        ${start ? `<a class="btn btn--accent" href="${esc(pageOf(course, start))}">${esc(start.title)}</a>` : ""}
        ${questions ? '<a class="btn" href="?sorular">Soru bankası &amp; çıkmışlar</a>' : ""}
        ${hasPractice ? '<a class="btn" href="?pratik=queue">Tekrar kuyruğu</a><a class="btn" href="?pratik=mixed">Karışık test</a>' : ""}
        <a class="btn" href="https://github.com/${r.name}" target="_blank" rel="noopener noreferrer">GitHub reposu ↗</a>
      </div>
    </header>
    <div class="home-cards">${cards}</div>
    ${extraHtml}`;

    main.querySelectorAll("[data-part]").forEach((b) => b.addEventListener("click", (e) => {
      e.stopPropagation();
      menu.program = programOf(course);
      drawYear(yearOf(course));
      menu.show(true);
      document.querySelector(".toc > details").open = true;
      const part = document.querySelectorAll(`.toc__course[data-slug="${course}"] .toc__part`)[b.dataset.part];
      part.open = true;
      part.querySelector("summary").focus();
    }));
  }

  /* ── Contribute button ── */
  function initContribute(course) {
    const search = document.querySelector(".search-button");
    if (!search) return;
    const a = document.createElement("a");
    a.className = "contribute";
    a.innerHTML = `${icon('<path d="M4 20h4L19 9l-4-4L4 16ZM13 7l4 4"/>', 17)}<span>Katkıda bulun</span>`;
    a.setAttribute("aria-label", "Katkıda bulun");
    search.before(a);
    if (!course) { a.href = `${LEC}../contribute.html`; return; }
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.title = "Hata bildir ya da öneri yaz: ders reposunda bir issue açılır";
    const base = `https://github.com/AkdenizOS/${courseOf(course).repo}/issues/new`;
    a.href = base;
    const fill = () => {
      const data = menu.data.get(course);
      const item = data?.parts.flatMap((p) => p.items).find((it) => pageOf(course, it) === menu.href);
      const file = item && (item.file || (item.slug && `${data._legacy ? "lab" : "lessons"}/${item.slug}.html`));
      const about = document.querySelector("main")?.dataset.about;
      const name = item?.title || document.title.split(" · ")[0];
      const body = [`**Sayfa:** [${name}](${location.href})`, about && `**Soru:** ${about}`, file && `**Kaynak dosya:** ${repo(course).page}${file}`, "", "**Ne yanlış ya da eksik?**", "", ""]
        .filter((line) => typeof line === "string").join("\n");
      a.href = `${base}?${new URLSearchParams({ title: `${name}: `, body })}`;
    };
    for (const type of ["pointerdown", "focus"]) a.addEventListener(type, fill);
  }

  /* ── Search (⌘K / Ctrl+K) ── */
  function initSearch() {
    const nav = document.querySelector(".navbar__inner");
    if (!nav) return;
    const mac = /Mac|iPhone|iPad/.test(navigator.platform);
    const b = document.createElement("button");
    b.type = "button";
    b.className = "search-button";
    b.innerHTML = `<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3.5 3.5"/></svg><span>Ara</span><kbd>${mac ? "⌘K" : "Ctrl K"}</kbd>`;
    b.setAttribute("aria-label", "Ara");
    b.setAttribute("aria-keyshortcuts", mac ? "Meta+K" : "Control+K");
    let script;
    const open = () => {
      if (Lec.openSearch) return Lec.openSearch();
      if (script) return;
      script = document.createElement("script");
      script.src = `${LEC}assets/search.js${VERSION}`;
      script.onload = () => Lec.openSearch();
      script.onerror = () => { script.remove(); script = null; };
      document.head.append(script);
    };
    b.addEventListener("click", open);
    document.addEventListener("keydown", (e) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "k") return;
      e.preventDefault();
      open();
    });
    nav.append(b);
  }

  /* ── Lesson page behaviour ── */
  function initLesson(article) {
    const course = article.dataset.course;
    const slug = article.dataset.lesson;
    const doneKey = `${course}/${slug}/done`;
    const done = new Set(store.get(doneKey, []));
    const secs = Array.from(article.querySelectorAll("section.lsec"));
    const bar = document.querySelector(".progress-top i");

    secs.forEach((s, k) => {
      if (!s.id) s.id = "s" + (k + 1);
      if (!s.querySelector(".lsec__done")) {
        s.insertAdjacentHTML("beforeend",
          '<div class="lsec__done"><button class="btn btn--sm" data-done>✓ Anladım, işaretle</button></div>');
      }
    });

    function paint() {
      secs.forEach((s) => {
        const on = done.has(s.id);
        s.classList.toggle("is-done", on);
        const btn = s.querySelector("[data-done]");
        if (btn) btn.textContent = on ? "✓ Tamamlandı" : "✓ Anladım, işaretle";
      });
      const pct = secs.length ? Math.round((100 * done.size) / secs.length) : 0;
      if (bar) bar.style.width = pct + "%";
      store.set(`${course}/${slug}/progress`, { done: done.size, total: secs.length });
    }

    article.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-done]");
      if (!btn) return;
      const s = btn.closest("section.lsec");
      done.has(s.id) ? done.delete(s.id) : done.add(s.id);
      store.set(doneKey, Array.from(done));
      paint();
    });

    article.querySelectorAll(".quiz").forEach((q) => initQuiz(q, course, slug));

    if (menu.data.has(course)) {
      const list = lessonsOf(course);
      here(pageOf(course, { kind: "lesson", slug }), outline(secs.map((sec) => ({ id: sec.id, title: (sec.querySelector("h2") || sec).textContent.trim() }))));
      const idx = list.findIndex((l) => l.slug === slug);
      const foot = document.querySelector(".lesson-foot");
      if (foot && idx !== -1) {
        const prev = list[idx - 1], next = list[idx + 1];
        foot.innerHTML =
          (prev ? `<a class="btn" href="${pageOf(course, prev)}">◀ ${esc(prev.title)}</a>` : `<a class="btn" href="./">◀ Ders sayfası</a>`) +
          (next ? `<a class="btn btn--accent" href="${pageOf(course, next)}">${esc(next.title)} ▶</a>` : `<a class="btn btn--accent" href="./">Ders sayfası ▶</a>`);
      }
    }
    paint();

    const foot = document.querySelector(".lesson-foot");
    if (foot) {
      foot.insertAdjacentHTML("beforebegin", '<div class="quiz-summary" aria-live="polite"></div>');
      const box = document.querySelector(".quiz-summary");
      const paintSummary = () => {
        const res = store.get(`${course}/${slug}/quiz`, {});
        const first = store.get(`${course}/${slug}/first`, {});
        let total = 0, answered = 0, firstOk = 0;
        const rows = secs.map((s) => {
          const qs = Array.from(s.querySelectorAll(".quiz[id]"));
          if (!qs.length) return "";
          const a = qs.filter((q) => q.id in res).length;
          const f = qs.filter((q) => first[q.id] === true).length;
          total += qs.length; answered += a; firstOk += f;
          const t = s.querySelector("h2")?.textContent.trim() || s.id;
          return `<tr><td><a href="#${s.id}">${esc(t)}</a></td><td>${a} / ${qs.length}</td><td>${f}</td></tr>`;
        }).join("");
        if (!total) { box.innerHTML = ""; return; }
        box.innerHTML = `<div class="box box--rule"><span class="box__label">Kendini dene özeti</span>
          <p><b>${answered} / ${total}</b> soru cevaplandı, <b>${firstOk}</b> tanesi ilk denemede doğru.</p>
          <div class="table-wrap"><table><tr><th>Bölüm</th><th>Cevaplanan</th><th>İlk denemede doğru</th></tr>${rows}</table></div></div>`;
      };
      paintSummary();
      article.addEventListener("lab:answered", () => setTimeout(paintSummary, 0));
    }
    renderMath(article);
    const head = document.querySelector(".lesson-head");
    if (head) renderMath(head);
  }

  /* ── Theme toggle ── */
  const MOON = '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"/>';
  const SUN = '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>';
  function initTheme() {
    const dark = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    const saved = () => { try { return localStorage.getItem("lec:theme") || localStorage.getItem("lab:theme"); } catch (e) { return null; } };
    const meta = document.querySelector('meta[name="theme-color"]');
    const lightColor = meta ? meta.content : "";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "theme-toggle";
    const apply = (theme) => {
      const changed = root.dataset.theme !== theme;
      root.dataset.theme = theme;
      if (changed) {
        document.dispatchEvent(new CustomEvent("lab:theme", { detail: theme }));
        document.dispatchEvent(new CustomEvent("lec:theme", { detail: theme }));
      }
      if (meta) meta.content = theme === "dark" ? "#10232c" : lightColor;
      btn.innerHTML = icon(theme === "dark" ? SUN : MOON, 18);
      btn.setAttribute("aria-label", theme === "dark" ? "Açık temaya geç" : "Koyu temaya geç");
      btn.title = btn.getAttribute("aria-label");
    };
    apply(saved() || (dark && dark.matches ? "dark" : "light"));
    btn.addEventListener("click", () => {
      const next = root.dataset.theme === "dark" ? "light" : "dark";
      try { localStorage.setItem("lec:theme", next); } catch (e) {}
      apply(next);
    });
    if (dark && dark.addEventListener) dark.addEventListener("change", (e) => { if (!saved()) apply(e.matches ? "dark" : "light"); });
    const nav = document.querySelector(".navbar__inner");
    if (nav) nav.appendChild(btn);
  }

  /* ── Expose window.Lec AND window.Lab (for 100% lesson script compatibility) ── */
  const Lec = window.Lec = window.Lab = {
    stepper, arrayView, codeView, renderMath, store, repo, here, outline, pageOf, codeOf,
    loadCourse, loadQuestions, initLesson, initHome, initPractice, renderExamBox, recordAnswer, mcqToQuizHtml, esc,
    COURSES, REPOS, loadProjects, LEC, VERSION,
    menu: () => menuReady, course: () => menu.course,
  };

  document.addEventListener("DOMContentLoaded", () => {
    initSearch();
    initTheme();
    const timer = document.createElement("script");
    timer.type = "module";
    timer.src = `${LEC}assets/sayac.js${VERSION}`;
    document.head.append(timer);
    const course = document.querySelector("[data-course]")?.dataset.course;
    initMenu(course);
    initContribute(course);
    const gaps = document.querySelector("[data-waiting]");
    if (gaps) gaps.innerHTML = REPOS.filter((r) => r.empty).map(repoLink).join("");
    const toHash = () => location.hash && document.getElementById(location.hash.slice(1))?.scrollIntoView();
    if (drawCatalog()?.then(toHash)) toHash();
  });
})();
