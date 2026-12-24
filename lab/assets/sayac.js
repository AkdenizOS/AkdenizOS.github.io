/* The focus timer in the bar. It is the timer of the campus (/campus/#sayac): the same rules from campus/timer.js and
   the same record in localStorage, so a round started here goes on there, and on every page of the lab. */
import { defaults, modes, newRound, remaining, toggle, finish, nextMode, summary, addCourse, clockText, coursesOf } from "../../campus/timer.js";

const key = "akdenizos-odak";
const course = window.Lab.COURSES.find((c) => c.slug === document.querySelector("[data-course]")?.dataset.course);
const task = course && `${window.Lab.codeOf(course.slug)} ${course.title}`;
const campus = new URL("../../campus/#sayac", import.meta.url).href;

const button = document.createElement("button");
button.type = "button";
button.className = "timer-button";
button.setAttribute("popovertarget", "timer");
button.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="13" r="7.5"/><path d="M12 9v4l2.5 2M9.5 2.5h5"/></svg><span></span>';

const panel = document.createElement("div");
panel.id = "timer";
panel.className = "timer";
panel.popover = "auto";
panel.setAttribute("role", "dialog");
panel.setAttribute("aria-label", "Odak sayacı");
panel.innerHTML = `<div class="switch" role="group" aria-label="Sayaç seçimi">${Object.entries(modes).map(([id, name]) => `<button type="button" data-mode="${id}">${name}</button>`).join("")}</div>
  <input class="timer__clock" name="dakika" inputmode="numeric" maxlength="5" autocomplete="off">
  <p class="timer__task"></p>
  <div class="timer__actions"><button type="button" class="btn btn--accent" data-start></button><button type="button" class="btn" data-reset>Sıfırla</button></div>
  <div class="timer__foot"><span></span><a href="${campus}" target="_blank" rel="noopener">Tam ekran ↗</a></div>`;
const $ = (selector) => panel.querySelector(selector);
const clock = $(".timer__clock");

let state;
state = read();
let ticker;

function read() {
  try {
    const stored = JSON.parse(localStorage.getItem(key));
    if (stored) return { ...stored, courses: coursesOf(stored) };
  } catch (e) { /* private mode: the timer lives as long as the page */ }
  return state || { round: newRound("focus", defaults), durations: defaults, task: "", log: [], courses: [], bell: true, volume: 35, dark: false };
}

function save(next) {
  state = next;
  try { localStorage.setItem(key, JSON.stringify(state)); } catch (e) { /* private mode */ }
  render();
}

// The campus sounds load with the first round, not with every page.
const sound = () => import("../../campus/audio.js").then((audio) => { audio.unlock(); return audio; });

const begun = ({ until, left, span }) => !!until || (left > 0 && left < span);
// A new focus round counts for the course whose page is open.
const about = () => state.round.mode === "focus" && !begun(state.round) && task || state.task;

function render() {
  const { round } = state;
  const done = round.left === 0;
  for (const b of panel.querySelectorAll("[data-mode]")) {
    b.setAttribute("aria-pressed", b.dataset.mode === round.mode);
    // Leaving a round that has begun would lose it: "Sıfırla" comes first.
    b.disabled = begun(round) && b.dataset.mode !== round.mode;
  }
  $(".timer__task").textContent = done ? (round.mode === "focus" ? "Tur bitti." : "Mola bitti.") : round.mode === "focus" ? about() || "Serbest çalışma" : "Mola";
  $("[data-start]").textContent = done ? { short: "Kısa molaya başla", long: "Uzun molaya başla", focus: "Odaklan" }[nextMode(state)]
    : round.until ? "Duraklat" : begun(round) ? "Devam et" : "Başlat";
  $("[data-reset]").hidden = !begun(round);
  const { entries, minutes } = summary(state.log, new Date());
  $(".timer__foot span").textContent = `Bugün ${minutes} dk · ${entries.length} tur`;
  // The length can be typed over until the round begins.
  clock.readOnly = begun(round) || done;
  clock.setAttribute("aria-label", clock.readOnly ? "Kalan süre" : `${modes[round.mode]} süresi, dakika`);
  clock.title = clock.readOnly ? "" : "Dakikayı değiştir";
  button.classList.toggle("is-on", begun(round) || done);
  tick();
}

function tick() {
  clearTimeout(ticker);
  const now = Date.now(), { round } = state, left = remaining(round, now);
  if (round.until && !left) {
    // Another tab may have closed this round already.
    const stored = read();
    if (stored.round.until !== round.until) { state = stored; return render(); }
    if (state.bell && now - round.until < 60_000) sound().then((audio) => audio.chime());
    return save(finish(state, now));
  }
  const time = clockText(left);
  if (clock.readOnly || document.activeElement !== clock) clock.value = time;
  button.lastChild.textContent = round.left === 0 ? "Bitti" : begun(round) ? time : "Odaklan";
  button.setAttribute("aria-label", `Odak sayacı: ${round.left === 0 ? "süre doldu" : `${modes[round.mode]}, ${time}`}`);
  if (round.until) ticker = setTimeout(tick, left % 1000 + 5);
}

$("[data-start]").addEventListener("click", () => {
  sound();
  if (!state.round.left) state = { ...state, round: newRound(nextMode(state), state.durations) };
  const subject = about();
  const courses = state.round.mode === "focus" && subject ? addCourse(state.courses, subject) : state.courses;
  save({ ...state, task: subject, courses, round: toggle(state.round, Date.now()) });
});
clock.addEventListener("focus", () => {
  if (clock.readOnly) return;
  clock.value = state.durations[state.round.mode];
  clock.select();
});
clock.addEventListener("keydown", (e) => {
  if (e.key === "Enter") clock.blur();
  if (e.key !== "Escape" || clock.readOnly) return;
  e.preventDefault();
  clock.value = "";
  clock.blur();
});
clock.addEventListener("blur", () => {
  const { round, durations } = state, minutes = parseInt(clock.value, 10);
  if (clock.readOnly || !(minutes >= 1 && minutes <= 99) || minutes === durations[round.mode]) return render();
  const lengths = { ...durations, [round.mode]: minutes };
  save({ ...state, durations: lengths, round: newRound(round.mode, lengths) });
});
$("[data-reset]").addEventListener("click", () => {
  save({ ...state, round: newRound(state.round.mode, state.durations) });
  $("[data-start]").focus();
});
// Opens under its button, as far as the window allows.
panel.addEventListener("beforetoggle", (e) => {
  if (e.newState !== "open") return;
  const page = document.documentElement.clientWidth, width = Math.min(320, page - 24);
  panel.style.left = `${Math.max(12, Math.min(button.getBoundingClientRect().right - width, page - width - 12))}px`;
});
panel.addEventListener("click", (e) => {
  const mode = e.target.closest("[data-mode]")?.dataset.mode;
  if (mode && !begun(state.round)) save({ ...state, round: newRound(mode, state.durations) });
});
window.addEventListener("storage", (e) => { if (e.key === key) { state = read(); render(); } });
document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
window.addEventListener("pageshow", (e) => { if (e.persisted) { state = read(); render(); } });

document.querySelector(".navbar__brand").after(button);
document.body.append(panel);
render();
