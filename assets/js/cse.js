(() => {
  "use strict";
  const box = document.querySelector("#cse-courses");
  const years = document.querySelector("#cse-years");
  const courses = (window.AKDENIZ_COURSES || []).filter((course) => course.program === "cse");
  if (!courses.length) return;

  const show = (year) => {
    years.querySelectorAll("button").forEach((button) =>
      button.setAttribute("aria-pressed", String(button.dataset.year === year)),
    );
    box.replaceChildren(
      ...courses
        .filter((course) => String(course.year) === year)
        .map((course) => {
          const item = document.createElement("li");
          const link = document.createElement("a");
          const code = document.createElement("small");
          link.href = `lec/${course.slug}/`;
          code.textContent = course.code;
          link.append(code, course.title);
          item.append(link);
          return item;
        }),
    );
  };

  years.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    show(button.dataset.year);
    // Dersler sayfası aynı anahtarı okur; seçilen sınıf orada da açılır.
    try { localStorage.setItem("lec:year", JSON.stringify(button.dataset.year)); } catch {}
  });

  let saved;
  try { saved = JSON.parse(localStorage.getItem("lec:year")); } catch {}
  show(["1", "2", "3", "4"].includes(saved) ? saved : "1");
  years.hidden = false;
})();
