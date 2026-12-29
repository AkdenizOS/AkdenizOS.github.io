/* Unified Question Bank & Exam Archive engine (?sorular) for AkdenizOS Lec (Course Standard v2).
   Supports BOTH type:"mcq" (interactive 1-by-1 quiz solver, answer key, attempt counts, flagging,
   topic scores, review queue integration) AND type:"open" (cropped exam images, PDF page links,
   hints, worked solutions, self-tracking), plus raw exam papers[] archive! */
(() => {
  "use strict";
  const api = window.Lec || window.Lab;
  const SEARCH_LIMIT = 40;
  const fold = (text) => String(text || "").toLocaleLowerCase("tr").normalize("NFD").replace(/\p{M}/gu, "").replaceAll("ı", "i");

  function node(tag, className, text) {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function button(className, text, onClick) {
    const b = node("button", className, text);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  }

  api.initQuestionBank = async function initQuestionBank(main, course, courseData) {
    const repo = api.repo(course);
    document.title = `Soru Bankası & Çıkmışlar · ${api.codeOf(course)} · AkdenizOS Lec`;

    const qdata = await api.loadQuestions(course);
    if (!qdata) {
      main.innerHTML = `<header class="home-head"><h1>Soru bankası</h1><p>Bu ders için henüz <code>exams/questions.json</code> eklenmemiş.</p><p><a class="btn" href="./">Ders sayfasına dön</a></p></header>`;
      api.here("?sorular");
      return;
    }

    const storeKey = `${course}/qbank/state`;
    let state = { current: null, answers: {}, solved: {}, flags: {} };
    const questions = qdata.questions || [];
    const papers = qdata.papers || [];
    const sourcesMap = qdata.sources || {};
    const attemptPrefix = qdata.attemptPrefix || "deneme";
    const attempts = Object.keys(sourcesMap).filter((s) => s.startsWith(attemptPrefix));
    const byId = Object.fromEntries(questions.map((q) => [q.id, q]));
    const searchText = Object.fromEntries(questions.map((q) => [
      q.id,
      fold([q.label, q.summary, q.stem, ...(q.options || []), q.ref].filter(Boolean).join("\n")),
    ]));

    // Restore persisted state (also migrate legacy CSE-483 key if present)
    try {
      const saved = api.store.get(storeKey, null) || (course === "cse-483" ? JSON.parse(localStorage.getItem("lab:cse-483/quiz-havuzu/state") || "null") : null) || {};
      for (const [id, text] of Object.entries(saved.answers || {})) {
        if (byId[id]?.type === "mcq" && byId[id].options.includes(text)) state.answers[id] = text;
      }
      for (const id of Object.keys(saved.solved || {})) if (byId[id]) state.solved[id] = true;
      for (const id of Object.keys(saved.flags || {})) if (byId[id]) state.flags[id] = true;
      state.current = saved.current;
    } catch (e) {}

    const save = () => api.store.set(storeKey, state);
    const rightText = (q) => q.options[q.answer];
    const isRight = (id) => byId[id]?.type === "mcq" ? state.answers[id] === rightText(byId[id]) : Boolean(state.solved[id]);
    const isDone = (id) => byId[id]?.type === "mcq" ? (id in state.answers) : Boolean(state.solved[id]);
    const asked = (q) => (q.sources || []).filter((s) => attempts.includes(s)).length;
    const askedText = (q) => {
      if (!attempts.length) return q.label || q.exam || "";
      return asked(q) ? `${attempts.length} denemede ${asked(q)} kez çıktı`
        : (q.sources || []).length ? "Quizde çıktı, sayısı belli değil" : "Quizlerde görülmedi";
    };

    function counts(ids) {
      const done = ids.filter(isDone);
      return { done: done.length, right: done.filter(isRight).length };
    }

    // Build topic definitions (declared + inferred from lessons/questions)
    const topicDefs = [...(qdata.topics || [])];
    const knownTopicIds = new Set(topicDefs.map((t) => t.id));
    const lessonItems = (courseData.parts || []).flatMap((p) => p.items);
    for (const q of questions) {
      for (const tid of q.topics || []) {
        if (!knownTopicIds.has(tid)) {
          const match = lessonItems.find((it) => it.slug === tid || it.topic === tid);
          topicDefs.push({ id: tid, title: match?.title || tid, lesson: match?.slug, note: match?.kind === "note" ? match.file : undefined });
          knownTopicIds.add(tid);
        }
      }
    }

    // Build group views (declared groups, or single default group if none declared)
    const rawGroups = (qdata.groups && qdata.groups.length)
      ? qdata.groups
      : (questions.length ? [{ id: "tumu", title: "Tüm sorular", note: "Dersin soru bankası ve çıkmış soruları", primary: true }] : []);

    const sortByAsked = (qs) => [...qs].sort((a, b) => asked(b) - asked(a));
    const groups = rawGroups.map((g) => {
      const qs = g.id === "tumu" && !qdata.groups?.length ? questions : questions.filter((q) => q.group === g.id);
      const tparts = topicDefs
        .map((t) => ({ id: t.id, title: t.title, ids: sortByAsked(qs.filter((q) => (q.topics || []).includes(t.id))).map((q) => q.id) }))
        .filter((t) => t.ids.length);
      const covered = new Set(tparts.flatMap((t) => t.ids));
      const rest = qs.filter((q) => !covered.has(q.id)).map((q) => q.id);
      if (rest.length) tparts.push({ id: "diger", title: "Diğer", ids: rest });
      return {
        ...g,
        hash: `#${g.id}`,
        answersHash: `#${g.id}-cevaplar`,
        questions: qs,
        topics: tparts,
        order: tparts.flatMap((t) => t.ids),
        mcqCount: qs.filter((q) => q.type === "mcq").length,
        openCount: qs.filter((q) => q.type === "open").length,
      };
    }).filter((g) => g.order.length);

    // Build per-topic views (so ?sorular#<topic-id> opens all questions of that topic/chapter!)
    const topicViews = topicDefs.map((t) => {
      const qs = questions.filter((q) => (q.topics || []).includes(t.id));
      const tparts = groups
        .map((g) => ({ id: g.id, title: g.title, ids: sortByAsked(qs.filter((q) => g.order.includes(q.id))).map((q) => q.id) }))
        .filter((x) => x.ids.length);
      return {
        ...t,
        isTopic: true,
        hash: `#${t.id}`,
        answersHash: `#${t.id}-cevaplar`,
        questions: qs,
        topics: tparts.length ? tparts : [{ id: t.id, title: t.title, ids: qs.map((q) => q.id) }],
        order: tparts.length ? tparts.flatMap((x) => x.ids) : qs.map((q) => q.id),
        mcqCount: qs.filter((q) => q.type === "mcq").length,
        openCount: qs.filter((q) => q.type === "open").length,
      };
    }).filter((t) => t.order.length);

    // Render shell HTML
    main.innerHTML = `
      <header class="home-head">
        <h1 id="qb-title" tabindex="-1">Soru bankası &amp; çıkmışlar</h1>
        <nav class="tabs" id="qb-tabs" aria-label="Bölüm görünümleri" hidden></nav>
      </header>

      <div id="qb-home">
        ${questions.length ? `<input id="qb-search" class="qbank-search" type="search" placeholder="Sorularda ara (konu, terim, kavram…)" autocomplete="off" />
        <p id="qb-search-status" class="src" hidden></p>
        <div id="qb-search-results"></div>` : ""}
        <div id="qb-groups"></div>
        <div id="qb-topics-section"></div>
        <div id="qb-papers-section"></div>
      </div>

      <div id="qb-toolbar" class="qbank-toolbar" hidden>
        <div class="qbank-overall">
          <span id="qb-progress"></span> · <strong id="qb-correct"></strong>
        </div>
        <progress id="qb-meter" value="0" max="1"></progress>
        <div class="toolbar__actions qbank-toolbar__actions">
          <button type="button" class="btn btn--sm" id="qb-back">← Tüm gruplar</button>
          <button type="button" class="btn btn--sm" id="qb-toggle-answers">Tümünü listele</button>
          <button type="button" class="btn btn--sm" id="qb-show-results">Özet</button>
          <button type="button" class="btn btn--sm" id="qb-reset">Sıfırla</button>
        </div>
      </div>

      <form id="qb-quiz" hidden>
        <div class="qbank-info">
          <h2>Soru <span id="qb-num"></span></h2>
          <span id="qb-state"></span>
          <span id="qb-asked"></span>
          <button type="button" class="qbank-flag" id="qb-flag" aria-pressed="false">Soruyu işaretle</button>
        </div>
        <div class="qbank-card">
          <div id="qb-media"></div>
          <p class="qbank-stem" id="qb-stem" tabindex="-1"></p>
          <fieldset id="qb-mcq-wrap">
            <legend class="sr-only">Seçenekler</legend>
            <div class="qbank-options" id="qb-options"></div>
            <button type="submit" class="btn btn--accent" id="qb-check" style="margin-top: var(--sp-4)" disabled>Cevabı kontrol et</button>
          </fieldset>
          <div id="qb-open-wrap" hidden></div>
          <div class="qbank-feedback" id="qb-feedback" tabindex="-1" hidden></div>
        </div>
        <div class="qbank-pager">
          <button type="button" class="btn" id="qb-prev">◀ Önceki soru</button>
          <button type="button" class="btn btn--accent" id="qb-next">Sonraki soru ▶</button>
        </div>
      </form>

      <section id="qb-results" hidden>
        <h2 id="qb-results-title" tabindex="-1">Özet</h2>
        <div class="table-wrap"><table class="paper-table"><tbody id="qb-results-totals"></tbody></table></div>
        <h3 style="margin-top: var(--sp-6)">Konulara göre dağılım</h3>
        <div class="table-wrap"><table class="paper-table"><thead><tr><th>Konu / Grup</th><th>Doğru / Çözüldü</th><th>Tamamlanan</th></tr></thead><tbody id="qb-results-topics"></tbody></table></div>
        <p style="margin-top: var(--sp-5)"><button type="button" class="btn btn--accent" id="qb-resume">Sorulara dön</button></p>
      </section>

      <section id="qb-answers" hidden>
        <h2 id="qb-answers-title" tabindex="-1">Tüm sorular ve çözümler</h2>
        <div id="qb-answers-list"></div>
      </section>
    `;

    const el = (id) => document.getElementById(id);
    let activeGroup = null, topics = [], order = [];

    function renderPapersSection() {
      const box = el("qb-papers-section");
      if (!papers.length) { box.innerHTML = ""; return; }
      const examNames = { vize: "Vize", final: "Final", butunleme: "Bütünleme", quiz: "Quiz", practice: "Alıştırma", other: "Diğer" };
      const rows = papers.map((p) => {
        const fileUrl = repo.page + p.file;
        const solUrl = p.solutionFile ? repo.page + p.solutionFile : "";
        return `<tr>
          <td><strong>${api.esc(p.title)}</strong>${p.note ? `<br><small class="src">${api.esc(p.note)}</small>` : ""}</td>
          <td>${api.esc(examNames[p.exam] || p.exam || "—")}</td>
          <td><a href="${api.esc(fileUrl)}" target="_blank" rel="noopener noreferrer">Sınav kâğıdı ↗</a></td>
          <td>${solUrl ? `<a href="${api.esc(solUrl)}" target="_blank" rel="noopener noreferrer">Çözüm ↗</a>` : "—"}</td>
        </tr>`;
      }).join("");
      box.innerHTML = `<section class="home-section">
        <h2>Sınav kâğıtları arşivi (${papers.length})</h2>
        <p class="src">Orijinal ham PDF ve görsel sınav arşivleri doğrudan ders reposundan açılır.</p>
        <div class="table-wrap"><table class="paper-table"><thead><tr><th>Sınav</th><th>Tür</th><th>Soru kâğıdı</th><th>Çözüm</th></tr></thead><tbody>${rows}</tbody></table></div>
      </section>`;
    }

    function renderHome() {
      const gBox = el("qb-groups");
      const primary = groups.filter((g) => g.primary);
      const rest = groups.filter((g) => !g.primary);
      const cardFor = (g) => {
        const { done, right } = counts(g.order);
        const typeTag = g.mcqCount && g.openCount ? `${g.mcqCount} test · ${g.openCount} klasik` : (g.mcqCount ? `${g.mcqCount} çoktan seçmeli` : `${g.openCount} klasik / görselli`);
        return `<a class="home-card${g.exam ? ` home-card--${g.exam}` : ""}" href="${api.esc(g.hash)}">
          ${g.exam ? `<span class="chip chip--${g.exam}">${g.exam === "vize" ? "Vize" : g.exam === "final" ? "Final" : api.esc(g.exam)}</span>` : ""}
          <h2>${api.esc(g.title)}</h2>
          ${g.note ? `<p>${api.esc(g.note)}</p>` : ""}
          <p class="src">${typeTag}${done ? ` · ${done} tamamlandı, ${right} doğru` : ""}</p>
        </a>`;
      };

      let gHtml = "";
      if (primary.length) gHtml += `<div class="home-cards" style="margin-top: var(--sp-5)">${primary.map(cardFor).join("")}</div>`;
      if (rest.length) {
        gHtml += `<section class="home-section"><h2>${primary.length ? "Diğer gruplar ve sınavlar" : "Sınav ve soru grupları"}</h2><div class="home-cards">${rest.map(cardFor).join("")}</div></section>`;
      }
      gBox.innerHTML = gHtml;

      const tBox = el("qb-topics-section");
      if (topicViews.length) {
        tBox.innerHTML = `<section class="home-section"><h2>Konulara göre filtrele</h2><div class="qbank-filters">${
          topicViews.map((t) => `<a class="qbank-chip" href="${api.esc(t.hash)}">${api.esc(t.title)} (${t.order.length})</a>`).join("")
        }</div></section>`;
      }
      renderPapersSection();
      show("home");
      api.here("?sorular");
    }

    function answerCard(id, label) {
      const q = byId[id];
      if (q.type === "open") {
        const wrap = node("div", "answer-card");
        wrap.id = "cevap-" + id;
        wrap.innerHTML = api.renderExamBox(q, repo, qdata._host);
        return wrap;
      }
      const card = node("article", "answer-card");
      card.id = "cevap-" + id;
      const stem = node("h4", "qbank-stem", q.stem);
      if (q.lang) stem.lang = q.lang;
      const list = node("ol");
      if (q.lang) list.lang = q.lang;
      list.append(...q.options.map((text, i) => node("li", i === q.answer ? "is-correct" : "", text)));
      const more = node("details");
      more.append(
        node("summary", "", "Açıklama"),
        ...(q.why ? [node("p", "", q.why)] : []),
        ...(q.note ? [node("p", "", "Dikkat: " + q.note)] : []),
        ...(q.ref ? [node("p", "src", "Kaynak: " + q.ref)] : []),
      );
      const askedStr = askedText(q);
      card.append(node("p", "meta", [label, askedStr].filter(Boolean).join(" · ")), stem, list, more);
      return card;
    }

    function runSearch() {
      const input = el("qb-search");
      if (!input) return;
      const text = fold(input.value.trim()), active = text.length > 1;
      el("qb-groups").hidden = active;
      el("qb-topics-section").hidden = active;
      el("qb-papers-section").hidden = active;
      el("qb-search-status").hidden = !active;
      if (!active) { el("qb-search-results").replaceChildren(); return; }
      const found = questions.filter((q) => searchText[q.id].includes(text));
      el("qb-search-status").textContent = !found.length ? "Eşleşen soru yok."
        : `${found.length} soru bulundu${found.length > SEARCH_LIMIT ? `, ilk ${SEARCH_LIMIT} tanesi gösteriliyor` : ""}.`;
      el("qb-search-results").replaceChildren(...found.slice(0, SEARCH_LIMIT).map((q) => answerCard(q.id, q.label || q.group || q.id)));
      api.renderMath(el("qb-search-results"));
    }

    function show(view) {
      el("qb-home").hidden = view !== "home";
      el("qb-toolbar").hidden = view === "home";
      el("qb-quiz").hidden = view !== "quiz";
      el("qb-results").hidden = view !== "results";
      el("qb-answers").hidden = view !== "answers";
      const tabs = el("qb-tabs");
      const showTopicTab = view !== "home" && activeGroup?.isTopic && (activeGroup.lesson || activeGroup.note);
      tabs.hidden = !showTopicTab;
      if (showTopicTab) {
        const dest = activeGroup.lesson ? `?konu=${activeGroup.lesson}` : `?not=${activeGroup.note}`;
        const label = activeGroup.lesson ? "Ders" : "Not";
        const a1 = node("a", "", label); a1.href = dest;
        const a2 = node("a", "", `Sorular (${order.length})`); a2.href = activeGroup.hash; a2.setAttribute("aria-current", "page");
        tabs.replaceChildren(a1, a2);
      }
      el("qb-title").textContent = view === "home" ? "Soru bankası & çıkmışlar" : activeGroup.title;
      el("qb-toggle-answers").textContent = view === "answers" ? "Tek tek çöz" : "Tümünü listele";
    }

    function paintNav(current) {
      const all = counts(order);
      el("qb-progress").textContent = `${all.done} / ${order.length} tamamlandı`;
      el("qb-correct").textContent = `${all.right} doğru / çözüldü`;
      el("qb-meter").max = Math.max(1, order.length);
      el("qb-meter").value = all.done;
      el("qb-reset").disabled = !all.done;

      let number = 0;
      const list = node("div", "numbers");
      list.append(...topics.map((t) => {
        const box = node("details"), jumps = node("div", "jumps"), c = counts(t.ids);
        box.open = t.ids.includes(current) || topics.length === 1;
        box.name = "numbers";
        const summary = node("summary", "", t.title);
        summary.append(node("small", "", `${c.done}/${t.ids.length}`));
        t.ids.forEach((id) => {
          const n = ++number;
          const b = button("jump", n, () => go(id));
          if (isDone(id)) b.classList.add(isRight(id) ? "is-correct" : "is-wrong");
          if (state.flags[id]) b.classList.add("is-flagged");
          if (id === current) b.setAttribute("aria-current", "step");
          jumps.append(b);
        });
        box.append(summary, jumps);
        return box;
      }));
      const pageHref = activeGroup.isTopic && activeGroup.note ? `?not=${activeGroup.note}` : `?sorular${activeGroup.hash}`;
      api.here(pageHref, list);
    }

    function paintQuestion() {
      const id = state.current, q = byId[id], index = order.indexOf(id);
      const done = isDone(id), right = done && isRight(id);
      show("quiz");
      main.dataset.about = `${id} · ${q.stem || q.summary || q.label || ""}`;
      el("qb-num").textContent = `${index + 1} / ${order.length}`;
      el("qb-state").textContent = !done ? "Henüz çözülmedi" : (q.type === "open" ? "Çözüldü ✓" : (right ? "Doğru ✓" : "Yanlış ✗"));
      el("qb-asked").textContent = askedText(q);
      el("qb-flag").textContent = state.flags[id] ? "İşareti kaldır" : "Soruyu işaretle";
      el("qb-flag").setAttribute("aria-pressed", Boolean(state.flags[id]));

      // Media (for both MCQ with image and open questions)
      const media = el("qb-media");
      media.innerHTML = "";
      if (q.image && q.type === "mcq") {
        const src = /^(https?:|data:)/.test(q.image) ? q.image : (qdata._host || repo.rawBase) + q.image;
        media.innerHTML = `<figure class="exam-fig"><a href="${api.esc(src)}" target="_blank" rel="noopener"><img src="${api.esc(src)}" alt="${api.esc(q.imageAlt || q.stem)}" loading="lazy" /></a></figure>`;
      }

      if (q.type === "open") {
        el("qb-stem").hidden = true;
        el("qb-mcq-wrap").hidden = true;
        el("qb-feedback").hidden = true;
        const openWrap = el("qb-open-wrap");
        openWrap.hidden = false;
        openWrap.innerHTML = api.renderExamBox(q, repo, qdata._host) +
          `<div class="open-card__foot"><button type="button" class="btn btn--sm${state.solved[id] ? " btn--accent" : ""}" id="qb-mark-solved">${state.solved[id] ? "✓ Çözüldü olarak işaretli" : "✓ Çözdüm, işaretle"}</button></div>`;
        el("qb-mark-solved").addEventListener("click", () => {
          if (state.solved[id]) delete state.solved[id]; else state.solved[id] = true;
          save();
          paintQuestion();
        });
        api.renderMath(openWrap);
      } else {
        el("qb-open-wrap").hidden = true;
        el("qb-stem").hidden = false;
        el("qb-mcq-wrap").hidden = false;
        el("qb-stem").textContent = q.stem;
        el("qb-stem").lang = q.lang || "tr";
        el("qb-options").replaceChildren(...q.options.map((text, i) => {
          const row = node("label", "qbank-option"), input = node("input"), copy = node("span", "", text);
          input.type = "radio"; input.name = "choice"; input.value = i;
          input.disabled = done; input.checked = state.answers[id] === text;
          copy.lang = q.lang || "tr";
          const mark = node("span", "mark");
          if (done) {
            row.classList.add("is-locked");
            if (i === q.answer) { row.classList.add("is-correct"); mark.textContent = "✓"; }
            else if (input.checked) { row.classList.add("is-wrong"); mark.textContent = "✕"; }
          }
          row.append(input, node("span", "", "abcde"[i] + "."), copy, mark);
          return row;
        }));
        el("qb-check").hidden = done;
        el("qb-check").disabled = true;
        el("qb-feedback").hidden = !done;
        if (done) {
          const answer = node("p", "", "Doğru cevap: "), strong = node("strong", "", rightText(q));
          strong.lang = q.lang || "tr";
          answer.append(strong);
          el("qb-feedback").replaceChildren(
            node("strong", "", right ? "Cevabın doğru." : "Cevabın yanlış."),
            answer,
            ...(q.why ? [node("p", "", q.why)] : []),
            ...(q.note ? [node("p", "", "Dikkat: " + q.note)] : []),
            ...(q.ref ? [node("p", "ref", "Kaynak: " + q.ref)] : []),
          );
        }
        api.renderMath(el("qb-quiz"));
      }

      el("qb-prev").disabled = index <= 0;
      el("qb-next").textContent = index >= order.length - 1 ? "Özeti gör" : "Sonraki soru ▶";
      paintNav(id);
    }

    function openQuestion(id) {
      state.current = id;
      save();
      paintQuestion();
    }

    function showAnswers() {
      const list = el("qb-answers-list");
      list.replaceChildren(...topics.flatMap((t) => [
        node("h3", "answers-topic", t.title),
        ...t.ids.map((id) => answerCard(id, `Soru ${order.indexOf(id) + 1}`)),
      ]));
      api.renderMath(list);
      show("answers");
      paintNav(null);
    }

    function showResults() {
      const { done, right } = counts(order);
      const rows = [
        ["Doğru / Çözüldü", right],
        ["Yanlış", done - right],
        ["Bekleyen", order.length - done],
        ["Başarı", order.length ? `%${((100 * right) / order.length).toFixed(1).replace(".", ",")}` : "—"],
      ];
      el("qb-results-totals").replaceChildren(...rows.map(([l, v]) => {
        const tr = node("tr");
        tr.append(node("th", "", l), node("td", "", String(v)));
        return tr;
      }));
      el("qb-results-topics").replaceChildren(...topics.map((t) => {
        const c = counts(t.ids), tr = node("tr"), td = node("td");
        td.append(button("qbank-link", t.title, () => openQuestion(t.ids.find((id) => !isRight(id)) || t.ids[0])));
        tr.append(td, node("td", "", String(c.right)), node("td", "", `${c.done}/${t.ids.length}`));
        return tr;
      }));
      show("results");
      paintNav(null);
    }

    function go(id) {
      if (el("qb-answers").hidden) return openQuestion(id);
      document.getElementById("cevap-" + id)?.scrollIntoView({ block: "start" });
    }

    function enter(next) {
      activeGroup = next;
      ({ topics, order } = next);
      if (!order.includes(state.current)) state.current = order.find((id) => !isDone(id)) || order[0];
    }

    function route() {
      const h = location.hash;
      const allViews = [...groups, ...topicViews];
      const match = allViews.find((g) => g.hash === h || g.answersHash === h);
      const rawId = h.slice(1);
      const owner = !match && rawId ? groups.find((g) => g.order.includes(rawId)) : null;
      if (!match && !owner) return renderHome();
      enter(match || owner);
      if (owner) state.current = rawId;
      // For pure open-ended groups, default to list view unless a single question id was targeted
      if (match && h === match.answersHash) showAnswers();
      else if (match && !owner && match.mcqCount === 0) showAnswers();
      else paintQuestion();
      scrollTo(0, 0);
    }

    // Wire events
    window.addEventListener("hashchange", route);
    el("qb-search")?.addEventListener("input", runSearch);
    el("qb-back").addEventListener("click", () => { location.hash = ""; });
    el("qb-toggle-answers").addEventListener("click", () => {
      if (el("qb-answers").hidden) showAnswers(); else openQuestion(state.current);
    });
    el("qb-show-results").addEventListener("click", showResults);
    el("qb-resume").addEventListener("click", () => openQuestion(state.current));
    el("qb-options").addEventListener("change", () => { el("qb-check").disabled = false; });
    el("qb-quiz").addEventListener("submit", (event) => {
      event.preventDefault();
      const choice = new FormData(event.currentTarget).get("choice");
      if (choice === null) return;
      const q = byId[state.current];
      const ok = Number(choice) === q.answer;
      state.answers[state.current] = q.options[choice];
      save();
      // Feed MCQ results into the shared Review Queue (?pratik=queue)
      api.recordAnswer(course, {
        slug: "sorular",
        id: q.id,
        title: activeGroup.title,
        html: api.mcqToQuizHtml(q),
        page: `?sorular#${q.id}`,
      }, ok);
      paintQuestion();
      el("qb-feedback").focus({ preventScroll: true });
    });
    el("qb-flag").addEventListener("click", () => {
      if (state.flags[state.current]) delete state.flags[state.current];
      else state.flags[state.current] = true;
      save();
      paintQuestion();
    });
    el("qb-prev").addEventListener("click", () => {
      const idx = order.indexOf(state.current);
      if (idx > 0) openQuestion(order[idx - 1]);
    });
    el("qb-next").addEventListener("click", () => {
      const idx = order.indexOf(state.current);
      if (idx < order.length - 1) openQuestion(order[idx + 1]);
      else showResults();
    });
    let armed = 0;
    el("qb-reset").addEventListener("click", () => {
      if (!armed) {
        el("qb-reset").textContent = "Emin misin? Tekrar bas";
        armed = setTimeout(() => { armed = 0; el("qb-reset").textContent = "Sıfırla"; }, 5000);
        return;
      }
      clearTimeout(armed); armed = 0; el("qb-reset").textContent = "Sıfırla";
      for (const id of order) { delete state.answers[id]; delete state.solved[id]; }
      save();
      openQuestion(order[0]);
    });

    route();
  };
})();
