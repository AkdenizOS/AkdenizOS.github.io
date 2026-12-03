/* ============================================================
   AkdenizOS Lab — shared behaviour for course and lesson pages.
   Progress lives in localStorage only (per browser, no account).
   Public helpers on window.Lab: stepper, arrayView, codeView.
   ============================================================ */
(function () {
  "use strict";

  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem("lab:" + key); return v ? JSON.parse(v) : fallback; }
      catch (e) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem("lab:" + key, JSON.stringify(value)); } catch (e) { /* private mode */ }
    }
  };

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  /* ── Maths: KaTeX auto-render when the CDN loaded ── */
  function renderMath(root) {
    if (window.renderMathInElement) {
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
    // pointers past the end (e.g. i = len) are shown as a ghost cell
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

  /* ── Review queue (successive relearning) ──
     A wrong answer puts the question in the queue, due now. It leaves only
     after two correct answers in separate sittings (the second one is due
     6 hours later). The student cannot drop items by hand: in the relearning
     studies, self-chosen dropping removed the benefit. */
  const RELEARN_GAP = 6 * 3600 * 1000;
  function queueGet(course) { return store.get(`${course}/queue`, {}); }
  function recordAnswer(course, item, ok) {
    const q = queueGet(course);
    const key = `${item.slug}#${item.id}`;
    const prev = q[key];
    if (!ok) {
      q[key] = { slug: item.slug, id: item.id, title: item.title, html: item.html, due: Date.now(), streak: 0, misses: (prev ? prev.misses : 0) + 1 };
    } else if (prev && Date.now() >= prev.due) {
      prev.streak += 1;
      if (prev.streak >= 2) delete q[key];
      else prev.due = Date.now() + RELEARN_GAP;
    }
    store.set(`${course}/queue`, q);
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
    q.insertAdjacentHTML("beforeend", '<button class="btn btn--sm quiz__retry">↺ Yeniden dene</button>');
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
        recordAnswer(course, { slug: lesson, id, title: lessonTitle.trim(), html: pristine }, ok);
        q.dispatchEvent(new CustomEvent("lab:answered", { bubbles: true, detail: { ok } }));
      });
    });
    q.querySelector(".quiz__retry").addEventListener("click", () => {
      q.classList.remove("is-answered");
      opts.forEach((x) => x.classList.remove("is-correct", "is-wrong"));
    });
  }

  /* ── Practice page: review queue and mixed test ── */
  async function initPractice(root) {
    const course = root.dataset.course;
    const m = (window.LAB_COURSES || {})[course];
    const mode = new URLSearchParams(location.search).get("mode") === "mixed" ? "mixed" : "queue";
    const list = root.querySelector("[data-practice-list]");
    const head = root.querySelector("[data-practice-head]");
    const render = (items) => {
      list.innerHTML = "";
      items.forEach((it, k) => {
        const wrap = document.createElement("div");
        wrap.className = "practice-item";
        wrap.innerHTML = `<div class="src">${k + 1}. ${esc(it.title)} · <a href="${it.slug}.html">derse git</a></div>${it.html}`;
        list.appendChild(wrap);
        const q = wrap.querySelector(".quiz");
        initQuiz(q, course, it.slug, { html: it.html, title: it.title });
        q.addEventListener("lab:answered", (e) => {
          if (!e.detail.ok && mode === "queue") {
            // successive relearning: the same question comes back at the end of this sitting
            render.extra = (render.extra || 0) + 1;
            const again = document.createElement("div");
            again.className = "practice-item";
            again.innerHTML = `<div class="src">Tekrar · ${esc(it.title)}</div>${it.html}`;
            list.appendChild(again);
            initQuiz(again.querySelector(".quiz"), course, it.slug, { html: it.html, title: it.title });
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
      if (!due.length) list.innerHTML = `<div class="box box--rule"><span class="box__label">Kuyruk boş</span><p>Şu an tekrar edilecek soru yok. <a href="practice.html?mode=mixed">Karışık test</a> çözebilir ya da derse dönebilirsin.</p></div>`;
      else render(due);
      return;
    }
    head.innerHTML = `<h1>Karışık test</h1><p class="lead">Tüm derslerden rastgele 10 soru. Konular karışık geldiği için önce hangi yöntemin gerektiğini seçmen gerekiyor; sınavda da öyle. Yanlışlar tekrar kuyruğuna girer.</p><p><button class="btn btn--sm" data-reshuffle>⇄ Yeni 10 soru</button></p>`;
    list.innerHTML = '<p class="src">Sorular yükleniyor…</p>';
    const pool = [];
    const parser = new DOMParser();
    await Promise.all(m.lessons.filter((l) => l.status !== "soon").map(async (l) => {
      try {
        const html = await (await fetch(`${l.slug}.html`)).text();
        const doc = parser.parseFromString(html, "text/html");
        doc.querySelectorAll("article.lesson .quiz").forEach((q) => { if (q.id) pool.push({ slug: l.slug, id: q.id, title: l.title, html: q.outerHTML }); });
      } catch (e) { /* offline: skip that lesson */ }
    }));
    const pick = () => {
      const a = pool.slice();
      for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
      render(a.slice(0, 10));
    };
    head.querySelector("[data-reshuffle]").addEventListener("click", pick);
    if (!pool.length) list.innerHTML = '<p class="src">Sorular yüklenemedi. Sayfayı bir web sunucusu üzerinden aç.</p>';
    else pick();
  }

  function courseUnits(lessons) {
    const units = new Map();
    lessons.forEach((lesson) => {
      if (!units.has(lesson.unit)) units.set(lesson.unit, []);
      units.get(lesson.unit).push(lesson);
    });
    return units;
  }

  function renderCourseTopics(lessons, slug) {
    const nav = document.getElementById("toc-list");
    if (!nav) return;
    const units = courseUnits(lessons);
    const link = (lesson) => {
      const current = lesson.slug === slug ? ' aria-current="page"' : "";
      return `<a href="${esc(lesson.slug)}.html"${current}>${esc(lesson.title)}</a>`;
    };
    const groups = Array.from(units, ([name, items]) =>
      `<section class="toc__group"><h2>${esc(name)}</h2>${items.map(link).join("")}</section>`);
    nav.innerHTML = groups.join("");

    const panel = nav.closest("details");
    const layout = window.matchMedia("(max-width: 900px)");
    const sync = () => {
      panel.open = !layout.matches;
      if (layout.matches) return;
      const active = nav.querySelector('[aria-current="page"]');
      if (active && active.getBoundingClientRect().bottom > panel.getBoundingClientRect().bottom) {
        panel.scrollTop += active.getBoundingClientRect().top - panel.getBoundingClientRect().top - panel.clientHeight / 2;
      }
    };
    sync();
    layout.addEventListener("change", sync);
  }

  /* ── Lesson page ── */
  function initLesson(article) {
    const course = article.dataset.course;
    const slug = article.dataset.lesson;
    const manifest = (window.LAB_COURSES || {})[course];
    const doneKey = `${course}/${slug}/done`;
    const done = new Set(store.get(doneKey, []));
    const secs = Array.from(article.querySelectorAll("section.lsec"));
    const bar = document.querySelector(".progress-top i");

    secs.forEach((s, k) => {
      if (!s.id) s.id = "s" + (k + 1);
      s.insertAdjacentHTML("beforeend",
        '<div class="lsec__done"><button class="btn btn--sm" data-done>✓ Anladım, işaretle</button></div>');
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

    // previous / next lesson
    if (manifest) {
      const list = manifest.lessons.filter((l) => l.status !== "soon");
      renderCourseTopics(list, slug);
      const idx = list.findIndex((l) => l.slug === slug);
      const foot = document.querySelector(".lesson-foot");
      if (foot && idx !== -1) {
        const prev = list[idx - 1], next = list[idx + 1];
        foot.innerHTML =
          (prev ? `<a class="btn" href="${prev.slug}.html">◀ ${esc(prev.title)}</a>` : `<a class="btn" href="./">◀ Ders sayfası</a>`) +
          (next ? `<a class="btn btn--accent" href="${next.slug}.html">${esc(next.title)} ▶</a>` : `<a class="btn btn--accent" href="./">Ders sayfası ▶</a>`);
      }
    }
    paint();

    // Self-check summary at the end of the page, per section.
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

  /* ── Theme: an inline script in <head> sets data-theme before paint; this adds the navbar toggle.
     The saved choice lives in localStorage "lab:theme" as a plain string; without one the
     page follows the system setting. ── */
  function initTheme() {
    const root = document.documentElement;
    const dark = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    const saved = () => { try { return localStorage.getItem("lab:theme"); } catch (e) { return null; } };
    const meta = document.querySelector('meta[name="theme-color"]');
    const lightColor = meta ? meta.content : "";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "theme-toggle";
    const apply = (theme) => {
      const changed = root.dataset.theme !== theme;
      root.dataset.theme = theme;
      // Canvas widgets cannot follow CSS variables; they listen for this and redraw.
      if (changed) document.dispatchEvent(new CustomEvent("lab:theme", { detail: theme }));
      if (meta) meta.content = theme === "dark" ? "#101318" : lightColor;
      btn.textContent = theme === "dark" ? "☀" : "☾";
      btn.setAttribute("aria-label", theme === "dark" ? "Açık temaya geç" : "Koyu temaya geç");
      btn.title = btn.getAttribute("aria-label");
    };
    apply(saved() || (dark && dark.matches ? "dark" : "light"));
    btn.addEventListener("click", () => {
      const next = root.dataset.theme === "dark" ? "light" : "dark";
      try { localStorage.setItem("lab:theme", next); } catch (e) { /* private mode */ }
      apply(next);
    });
    if (dark && dark.addEventListener) dark.addEventListener("change", (e) => { if (!saved()) apply(e.matches ? "dark" : "light"); });
    const nav = document.querySelector(".navbar__inner");
    if (nav) nav.appendChild(btn);
  }

  window.Lab = { stepper, arrayView, codeView, renderMath, store };

  document.addEventListener("DOMContentLoaded", () => {
    initTheme();
    const article = document.querySelector("article.lesson[data-lesson]");
    if (article) initLesson(article);
    const practice = document.querySelector("[data-practice]");
    if (practice) initPractice(practice);
  });
})();
