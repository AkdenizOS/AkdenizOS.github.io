/* Quiz soru havuzu. Questions live in the course repo and are read from its main branch,
   so adding one there updates this page without a commit here. jsDelivr covers GitHub's
   per-IP rate limit, which a whole class on the campus network can hit; its copy can lag by hours. */
(() => {
  "use strict";
  const REPO = "AkdenizOS/CSE-483-Entrepreneurship";
  const FILE = "exams/2026-2027-quiz-havuzu/sorular.json";
  const URLS = [
    `https://raw.githubusercontent.com/${REPO}/main/${FILE}`,
    `https://cdn.jsdelivr.net/gh/${REPO}@main/${FILE}`,
  ];
  const ANSWERS_HASH = "#cevaplar";
  const STORE = "lab:cse-483/quiz-havuzu/state";
  const narrow = matchMedia("(max-width: 860px)");
  const el = (id) => document.getElementById(id);

  let topics, byId, order, attempts, chance;
  // answers maps a question id to the chosen option's text, so reordering options in the source keeps it valid.
  let state = { current: null, answers: {}, flags: {} };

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
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* storage blocked: keep going in memory */ }
  }

  const rightText = (q) => q.options[q.answer];
  const isRight = (id) => state.answers[id] === rightText(byId[id]);
  const asked = (q) => q.sources.filter((s) => attempts.includes(s)).length;
  /* Chance that a question is in one 25-question draw, by question id.
     Video: each attempt takes a fixed number per video, and how often questions came up fits a uniform
     draw within the video, so a question asked often is no likelier than its neighbours.
     KOSGEB: one quota covers all chapters, and chapters do not come up equally. A chapter's share is its
     draw count pulled towards the average (gamma-Poisson, strength from the method of moments), spread
     over an equal part of the pool. We know only part of that pool; Chao1 estimates its size from the
     questions seen once and twice. */
  function chances(pool) {
    const result = {};
    const sum = (list) => list.reduce((a, b) => a + b, 0);
    const quota = (qs) => Math.max(...attempts.map((a) => qs.filter((q) => q.sources.includes(a)).length));
    const byTopic = (group) => pool.topics.filter((t) => t.group === group).map((t) => pool.questions.filter((q) => q.topic === t.id));
    byTopic("video").forEach((qs) => qs.forEach((q) => { result[q.id] = quota(qs) / qs.length; }));

    const chapters = byTopic("kosgeb"), kosgeb = chapters.flat();
    const seen = (n) => kosgeb.filter((q) => asked(q) === n).length;
    const size = Math.max(kosgeb.length, kosgeb.length - seen(0) + seen(1) ** 2 / (2 * Math.max(seen(2), 1)));
    const draws = chapters.map((qs) => sum(qs.map(asked)));
    const mean = sum(draws) / draws.length;
    const variance = sum(draws.map((d) => (d - mean) ** 2)) / (draws.length - 1);
    const pull = variance > mean ? mean ** 2 / (variance - mean) : Infinity;
    chapters.forEach((qs, i) => {
      const weight = pull === Infinity ? 1 : (draws[i] + pull) / (mean + pull);
      qs.forEach((q) => { result[q.id] = weight * quota(kosgeb) / size; });
    });
    return result;
  }
  // The exponent keeps the small KOSGEB differences visible next to the video questions.
  function tint(element, value) {
    element.style.setProperty("--chance", value);
    element.style.setProperty("--tint", `${75 * value ** 0.7}%`);
    return element;
  }
  const percent = (id) => `~%${Math.round(100 * chance[id])}`;
  function chanceBar(id) {
    const box = node("div", "chance"), bar = node("div", "chance__bar");
    tint(box, chance[id]);
    bar.append(node("span"));
    box.append(node("span", "", `Finalde çıkma ihtimali ${percent(id)}`), bar);
    return box;
  }
  function counts(ids) {
    const done = ids.filter((id) => id in state.answers);
    return { done: done.length, right: done.filter(isRight).length };
  }

  async function load() {
    for (const url of URLS) {
      try {
        // no-cache revalidates by ETag, so a reload shows new questions without waiting for the browser's copy to expire.
        const response = await fetch(url, { cache: "no-cache" });
        if (response.ok) return await response.json();
      } catch (e) { /* try the next source */ }
    }
    throw new Error("no source answered");
  }

  function setup(pool) {
    attempts = Object.keys(pool.sources).filter((s) => s.startsWith("deneme"));
    byId = Object.fromEntries(pool.questions.map((q) => [q.id, q]));
    topics = pool.topics.map((t) => ({
      title: t.title,
      ids: pool.questions.filter((q) => q.topic === t.id).sort((a, b) => asked(b) - asked(a)).map((q) => q.id),
    })).filter((t) => t.ids.length);
    order = topics.flatMap((t) => t.ids);
    chance = chances(pool);
    const levels = [...new Set(order.map((id) => chance[id]))].sort((a, b) => b - a);
    const isVideo = (value) => order.some((id) => chance[id] === value && byId[id].topic.startsWith("video"));
    const videoLevels = levels.filter(isVideo), chapterLevels = levels.filter((v) => !isVideo(v));
    const round = (value) => Math.round(100 * value);
    el("legend").replaceChildren(
      ...videoLevels.map((v) => tint(node("span", "tint", `~%${round(v)}`), v)),
      tint(node("span", "tint", `KOSGEB ~%${round(chapterLevels.at(-1))}-${round(chapterLevels[0])}`), chapterLevels[0]));
    try {
      const saved = JSON.parse(localStorage.getItem(STORE)) || {};
      for (const [id, text] of Object.entries(saved.answers || {})) if (byId[id]?.options.includes(text)) state.answers[id] = text;
      for (const id of Object.keys(saved.flags || {})) if (byId[id]) state.flags[id] = true;
      state.current = saved.current;
    } catch (e) { /* unreadable storage: start fresh */ }
    if (!byId[state.current]) state.current = order[0];
  }

  function paintNav(current) {
    const all = counts(order);
    el("overall-progress").textContent = `${all.done} / ${order.length} yanıtlandı`;
    el("overall-correct").textContent = `${all.right} doğru`;
    el("overall-meter").max = order.length;
    el("overall-meter").value = all.done;
    el("reset").disabled = !all.done;

    let number = 0;
    el("topics").replaceChildren(...topics.flatMap((t) => {
      const jumps = node("div", "jumps");
      t.ids.forEach((id) => {
        const n = ++number;
        const b = button("jump tint", n, () => go(id));
        tint(b, chance[id]);
        const answered = id in state.answers;
        if (answered) b.classList.add(isRight(id) ? "is-correct" : "is-wrong");
        if (state.flags[id]) b.classList.add("is-flagged");
        b.setAttribute("aria-label", `Soru ${n}, ${answered ? (isRight(id) ? "doğru" : "yanlış") : "cevapsız"}${state.flags[id] ? ", işaretli" : ""}, finalde çıkma ihtimali ${percent(id)}`);
        if (id === current) b.setAttribute("aria-current", "step");
        jumps.append(b);
      });
      return [button("topic", t.title, () => go(el("answers").hidden && t.ids.find((id) => !(id in state.answers)) || t.ids[0])), jumps];
    }));

    const active = el("topics").querySelector("[aria-current]");
    if (active && !narrow.matches) {
      const box = el("sidebar").getBoundingClientRect(), spot = active.getBoundingClientRect();
      if (spot.top < box.top || spot.bottom > box.bottom) el("sidebar").scrollTop += spot.top - box.top - box.height / 2;
    }
  }

  // The hash keeps the answer list open across reloads and makes it linkable.
  function show(view) {
    for (const name of ["quiz", "results", "answers"]) el(name).hidden = name !== view;
    const listing = view === "answers";
    el("toggle-answers").textContent = listing ? "Quize dön" : "Tüm doğru cevapları göster";
    history.replaceState(null, "", listing ? ANSWERS_HASH : location.pathname + location.search);
  }

  function paintQuestion() {
    const id = state.current, q = byId[id], index = order.indexOf(id);
    const answered = id in state.answers, right = answered && isRight(id);

    show("quiz");
    el("topic-title").textContent = topics.find((t) => t.ids.includes(id)).title;
    el("number").textContent = index + 1;
    el("state").textContent = !answered ? "Henüz cevaplanmadı" : right ? "Doğru" : "Yanlış";
    el("grade").textContent = answered ? `1,00 üzerinden ${right ? "1,00" : "0,00"}` : "1,00 puan";
    el("asked").textContent = `${attempts.length} denemede ${asked(q)} kez çıktı`;
    el("chance").replaceChildren(chanceBar(id));
    el("flag").textContent = state.flags[id] ? "İşareti kaldır" : "Soruyu işaretle";
    el("flag").setAttribute("aria-pressed", Boolean(state.flags[id]));
    el("stem").textContent = q.stem;
    el("stem").lang = q.lang;

    el("options").replaceChildren(...q.options.map((text, i) => {
      const row = node("label", "option"), input = node("input"), copy = node("span", "", text);
      input.type = "radio";
      input.name = "choice";
      input.value = i;
      input.disabled = answered;
      input.checked = state.answers[id] === text;
      copy.lang = q.lang;
      const mark = node("span", "mark");
      if (answered) {
        row.classList.add("is-locked");
        if (i === q.answer) { row.classList.add("is-correct"); mark.textContent = "✓"; mark.setAttribute("aria-label", "doğru cevap"); }
        else if (input.checked) { row.classList.add("is-wrong"); mark.textContent = "✕"; mark.setAttribute("aria-label", "senin cevabın, yanlış"); }
      }
      row.append(input, node("span", "", "abcde"[i] + "."), copy, mark);
      return row;
    }));
    el("check").hidden = answered;
    el("check").disabled = true;

    el("feedback").hidden = !answered;
    if (answered) {
      const answer = node("p", "", "Doğru cevap: "), text = node("strong", "", rightText(q));
      text.lang = q.lang;
      answer.append(text);
      el("feedback").replaceChildren(
        node("strong", "", right ? "Cevabınız doğru." : "Cevabınız yanlış."), answer, node("p", "", q.why),
        ...(q.note ? [node("p", "", "Dikkat: " + q.note)] : []),
        node("p", "ref", "Kaynak: " + q.ref));
    }
    el("previous").disabled = index === 0;
    el("next").textContent = index === order.length - 1 ? "Sonuçları gör" : "Sonraki sayfa";
    paintNav(id);
  }

  function open(id) {
    state.current = id;
    save();
    if (narrow.matches) el("sidebar").open = false;
    paintQuestion();
    el("stem").focus({ preventScroll: true });
    if (el("quiz").getBoundingClientRect().top < 0 || narrow.matches) el("quiz").scrollIntoView({ block: "start" });
  }

  function showResults() {
    const { done, right } = counts(order);
    const rows = [["Doğru", right], ["Yanlış", done - right], ["Cevapsız", order.length - done],
      ["Not", `100,00 üzerinden ${(100 * right / order.length).toFixed(2).replace(".", ",")}`]];
    el("results-totals").replaceChildren(...rows.map(([label, value]) => {
      const tr = node("tr");
      tr.append(node("th", "", label), node("td", "", value));
      return tr;
    }));
    el("results-topics").replaceChildren(...topics.map((t) => {
      const c = counts(t.ids), tr = node("tr"), name = node("td");
      name.append(button("link", t.title, () => open(t.ids.find((id) => !isRight(id)) || t.ids[0])));
      tr.append(name, node("td", "", c.right), node("td", "", `${c.done}/${t.ids.length}`));
      return tr;
    }));
    if (narrow.matches) el("sidebar").open = false;
    show("results");
    el("topic-title").textContent = "Sonuçlar";
    paintNav(null);
    el("results-title").focus();
  }

  function answerCard(id) {
    const q = byId[id], card = node("article", "answer"), stem = node("h4", "stem", q.stem), list = node("ol");
    card.id = "cevap-" + id;
    stem.lang = list.lang = q.lang;
    list.append(...q.options.map((text, i) => node("li", i === q.answer ? "is-correct" : "", text)));
    const more = node("details");
    more.append(node("summary", "", "Açıklama"), node("p", "", q.why),
      ...(q.note ? [node("p", "", "Dikkat: " + q.note)] : []), node("p", "", "Kaynak: " + q.ref));
    card.append(node("p", "meta", `Soru ${order.indexOf(id) + 1} · ${attempts.length} denemede ${asked(q)} kez çıktı`), chanceBar(id), stem, list, more);
    return card;
  }

  // Reading the list records no answers, so quiz progress stays as it was.
  function showAnswers() {
    if (!el("answers-list").childElementCount) {
      el("answers-list").append(...topics.flatMap((t) => [node("h3", "answers-topic", t.title), ...t.ids.map(answerCard)]));
    }
    if (narrow.matches) el("sidebar").open = false;
    show("answers");
    el("topic-title").textContent = "Tüm doğru cevaplar";
    paintNav(null);
    el("answers-title").focus({ preventScroll: true });
  }

  function go(id) {
    if (el("answers").hidden) return open(id);
    if (narrow.matches) el("sidebar").open = false;
    el("cevap-" + id).scrollIntoView({ block: "start" });
  }

  function wire() {
    el("toggle-answers").addEventListener("click", () => { if (el("answers").hidden) showAnswers(); else open(state.current); });
    el("options").addEventListener("change", () => { el("check").disabled = false; });
    el("quiz").addEventListener("submit", (event) => {
      event.preventDefault();
      const choice = new FormData(event.currentTarget).get("choice");
      if (choice === null) return;
      state.answers[state.current] = byId[state.current].options[choice];
      save();
      paintQuestion();
      el("feedback").focus({ preventScroll: true });
      el("feedback").scrollIntoView({ block: "nearest" });
    });
    el("flag").addEventListener("click", () => {
      if (state.flags[state.current]) delete state.flags[state.current];
      else state.flags[state.current] = true;
      save();
      el("flag").textContent = state.flags[state.current] ? "İşareti kaldır" : "Soruyu işaretle";
      el("flag").setAttribute("aria-pressed", Boolean(state.flags[state.current]));
      paintNav(state.current);
    });
    el("previous").addEventListener("click", () => open(order[order.indexOf(state.current) - 1]));
    el("next").addEventListener("click", () => {
      const next = order[order.indexOf(state.current) + 1];
      if (next) open(next); else showResults();
    });
    el("show-results").addEventListener("click", showResults);
    el("resume").addEventListener("click", () => open(state.current));

    // Resetting wipes every answer, so it takes a second click within five seconds.
    let armed = 0;
    const disarm = () => { clearTimeout(armed); armed = 0; el("reset").textContent = "Quizi sıfırla"; };
    el("reset").addEventListener("click", () => {
      if (!armed) {
        el("reset").textContent = "Emin misin? Tekrar bas";
        armed = setTimeout(disarm, 5000);
        return;
      }
      disarm();
      state.answers = {};
      open(order[0]);
    });
    el("sidebar").open = !narrow.matches;
    narrow.addEventListener("change", (event) => { el("sidebar").open = !event.matches; });
  }

  load().then((pool) => {
    setup(pool);
    wire();
    el("load-status").hidden = true;
    el("overall").hidden = false;
    el("layout").hidden = false;
    el("toggle-answers").hidden = false;
    if (location.hash === ANSWERS_HASH) showAnswers(); else paintQuestion();
  }).catch(() => {
    const link = node("a", "", "GitHub'daki sayfadan");
    link.href = `https://github.com/${REPO}/tree/main/exams/2026-2027-quiz-havuzu`;
    el("load-status").replaceChildren("Sorular yüklenemedi. Sayfayı yenile ya da soruları ", link, " oku.");
  });
})();
