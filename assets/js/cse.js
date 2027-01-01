(() => {
  "use strict";
  const LIMIT = 6;
  const box = document.querySelector("#cse-courses");
  const years = document.querySelector("#cse-years");
  const search = document.querySelector("#cse-search");
  const more = document.querySelector("#cse-more");
  const note = document.querySelector("#cse-note");
  if (!window.AKDENIZ_COURSES || typeof AKDENIZ_REPOS === "undefined") return;

  const fold = (text) =>
    text.toLocaleLowerCase("tr").replaceAll("ı", "i").normalize("NFD").replace(/\p{M}/gu, "");
  const words = (text) => fold(text).split(/[^a-z0-9]+/).filter(Boolean);

  const items = AKDENIZ_REPOS.map((repo) => {
    const course = window.AKDENIZ_COURSES.find((c) => repo.url.endsWith(`/${c.repo}`));
    const code = course ? course.code : repo.year ? repo.code.replace("-", " ") : "Proje";
    return {
      code,
      title: course ? course.title : repo.name,
      href: course ? `lec/${course.slug}/` : repo.url,
      year: course?.program === "cse" ? String(course.year) : "",
      empty: repo.empty,
      main: [...words(`${code} ${repo.name}`), fold(code).replace(" ", "")],
      extra: words(`${REPO_ALIASES[repo.code] || ""} ${course?.desc || ""}`),
    };
  });

  let year;
  let expanded = false;

  const find = (query) => {
    const starts = (list, word) => list.some((entry) => entry.startsWith(word));
    const wanted = words(query);
    const score = (item) =>
      wanted.every((word) => starts(item.main, word)) ? (item.empty ? 1 : 2)
        : wanted.every((word) => starts(item.main, word) || starts(item.extra, word)) ? (item.empty ? 0.5 : 1)
          : 0;
    return items
      .map((item) => ({ item, rank: score(item) }))
      .filter(({ rank }) => rank)
      .sort((a, b) => b.rank - a.rank)
      .map(({ item }) => item);
  };

  const row = ({ code, title, href, empty }) => {
    const item = document.createElement("li");
    const link = document.createElement("a");
    const label = document.createElement("small");
    const name = document.createElement("span");
    link.href = href;
    label.textContent = code;
    name.textContent = title;
    link.append(label, name);
    if (href.startsWith("https:")) {
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      const where = document.createElement("small");
      where.textContent = empty ? "Henüz boş ↗" : "GitHub ↗";
      link.append(where);
    }
    item.append(link);
    return item;
  };

  const draw = () => {
    const searching = words(search.value).length > 0;
    const list = searching ? find(search.value) : items.filter((item) => item.year === year);
    years.querySelectorAll("button").forEach((button) =>
      button.setAttribute("aria-pressed", String(!searching && button.dataset.year === year)),
    );
    box.replaceChildren(...list.slice(0, expanded ? list.length : LIMIT).map(row));
    more.hidden = list.length <= LIMIT;
    more.textContent = expanded ? "Daha az göster" : `Tümünü göster (${list.length})`;
    more.setAttribute("aria-expanded", String(expanded));
    note.textContent = !searching ? "" : list.length ? `${list.length} sonuç` : "Sonuç yok. Ders kodunu veya İngilizce adını dene.";
  };

  years.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    year = button.dataset.year;
    search.value = "";
    expanded = false;
    draw();
    // Dersler sayfası aynı anahtarı okur; seçilen sınıf orada da açılır.
    try { localStorage.setItem("lec:year", JSON.stringify(year)); } catch {}
  });
  search.addEventListener("input", () => { expanded = false; draw(); });
  more.addEventListener("click", () => { expanded = !expanded; draw(); });

  let saved;
  try { saved = JSON.parse(localStorage.getItem("lec:year")); } catch {}
  year = ["1", "2", "3", "4"].includes(saved) ? saved : "1";
  draw();
  document.querySelector("#cse-tools").hidden = false;
})();
