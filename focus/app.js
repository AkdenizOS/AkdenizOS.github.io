import { courseKey, courseName, coursesOf, addCourse, defaults, modes, newRound, remaining, toggle, finish, nextMode, summary, dayKey, clockText, snapshot, follow, MINUTE } from "./timer.js";
import { unlock, chime, gameTone, toggleWaves, setVolume } from "./audio.js";
import { inviteCode, openRoom } from "./room.js";
import { setupCove } from "./cove.js";

const $ = selector => document.querySelector(selector);
const all = selector => document.querySelectorAll(selector);
const key = "akdenizos-odak";
const initial = {
  round: newRound("focus", defaults), durations: defaults,
  task: "", log: [], courses: [], bell: true, volume: 35, dark: false
};
let persistent = true;
let state = read() ?? initial;
let room;
let today;
let ticker;
let toastTimer;
let pendingMode;
let joining;

const cove = setupCove({
  getRound: () => state.round,
  courses: () => state.courses,
  subject: () => state.task,
  selectCourse: name => selectCourse(name, true),
  record(name, level, seconds) {
    const i = state.courses.findIndex(c => c.name === name);
    if (i < 0) return;
    const course = state.courses[i];
    if (course.best?.[level] <= seconds) return;
    state.courses = state.courses.with(i, { ...course, best: { ...course.best, [level]: seconds } });
    save();
  },
  getCount: () => summary(state.log, new Date()).entries.length,
  canStart: () => !room && !(state.round.mode === "focus" && inProgress()),
  unlock, notice: toast,
  tone: (a,b,length) => gameTone(a,b,length,state.bell ? state.volume : 0),
  launch(round) {
    state.round = round;
    save();
  },
  sailTogether(clock) {
    unlock();
    const now = Date.now();
    state.round = clock
      ? follow(state.round, { ...clock, left: clock.until - now, running: true }, now, true)
      : toggle(newRound("focus", state.durations), now);
    save();
  }
});

function read() {
  try {
    const stored = JSON.parse(localStorage.getItem(key));
    if (stored) stored.courses = coursesOf(stored);
    return stored;
  } catch {
    persistent = false;
    return null;
  }
}

function toast(text) {
  clearTimeout(toastTimer);
  $("#toast").textContent = text;
  $("#toast").hidden = false;
  toastTimer = setTimeout(() => $("#toast").hidden = true, 3500);
}

function save(sync = false) {
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    if (persistent) toast("Kayıt yapılamadı. Sekmeyi açık tut.");
    persistent = false;
  }
  if (sync) room?.sync(snapshot(state.round, Date.now()));
  render();
}

function isGuest() {
  return room && !room.host;
}

function inProgress() {
  const { until, left, span } = state.round;
  return !!until || (left > 0 && left < span);
}

function icon(button, name, label) {
  $(button + " use").setAttribute("href", "#" + name);
  if (label) {
    $(button).setAttribute("aria-label", label);
    $(button).title = label;
  }
}

function render() {
  const { round, dark, task } = state;
  const done = round.left === 0;
  const focus = round.mode === "focus";
  document.documentElement.classList.toggle("dark", dark);
  $(".scene").classList.toggle("focusing", focus && !!round.until);
  $('meta[name="theme-color"]').content = dark ? "#051944" : "#b8dcf7";
  icon("#theme", dark ? "sun" : "moon", dark ? "Gündüz görünümü" : "Gece görünümü");
  for (const button of all("[data-mode]")) {
    button.setAttribute("aria-pressed", button.dataset.mode === round.mode);
    button.disabled = !!isGuest();
  }
  $("#editTask span").textContent = task || "Ne çalışacaksın?";
  $("#editTask").hidden = !focus || done || !$("#task").hidden;
  $("#roundNote").hidden = !done;
  $("#visitBay").hidden = focus || done;
  const earned = done && focus && round.span > round.missed && state.log.at(-1);
  $("#roundNote").textContent = earned ? "Tur bitti · Dersliğe git ↗" : done ? (focus ? "Tur bitti." : "Mola bitti.") : "";
  $("#roundNote").disabled = !earned;
  const action = done ? { short: "Kısa molaya başla", long: "Uzun molaya başla", focus: "Odaklan" }[nextMode(state)]
    : round.until ? "Duraklat" : inProgress() ? "Devam et" : "Başlat";
  $("#start span").textContent = action;
  icon("#start", round.until ? "pause" : "play");
  $("#start").hidden = $("#reset").hidden = !!isGuest();
  $("#guest").hidden = !isGuest();
  $("#guest span").textContent = !room?.connected ? "Bağlanıyor…"
    : round.until ? (focus ? "Birlikte odaklanıyorsunuz" : "Birlikte moladasınız")
    : inProgress() ? "Tur duraklatıldı" : "Arkadaşın bekleniyor";
  $("#together").classList.toggle("connected", !!room?.connected);
  const name = room?.connected ? "2 kişi" : room ? "Odan" : "Birlikte çalış";
  $("#together span").textContent = name;
  $("#together").setAttribute("aria-label", name);
  $(".partner").hidden = !room?.connected;
  cove.sync();
  renderStats();
  tick();
}

function tick() {
  clearTimeout(ticker);
  const now = Date.now();
  const { round } = state;
  const left = remaining(round, now);
  if (round.until && !left) {
    const stored = persistent ? read() : null;
    if (stored && stored.round.until !== round.until) {
      state = stored;
      render();
      return;
    }
    state = finish(state, now);
    $("#confirm").close();
    if (state.bell && now - round.until < MINUTE) chime();
    save();
    return;
  }
  const time = clockText(left);
  if ($("#timer").textContent !== time) $("#timer").textContent = time;
  const title = left ? time + " · " + modes[round.mode] : "Süre doldu";
  document.title = title + " · AkdenizOS";
  const progress = 1 - left / round.span;
  $(".sea").style.setProperty("--progress", (round.mode === "focus" ? progress : 1 - progress) * 100 + "%");
  cove.sail(now);
  if (today !== dayKey(new Date(now))) {
    renderStats();
    cove.sync();
  }
  ticker = setTimeout(tick, round.until ? left % 1000 + 5 : 30_000);
}

function start() {
  if (isGuest()) return;
  unlock();
  tick();
  if (!state.round.left) state.round = newRound(nextMode(state), state.durations);
  state.round = toggle(state.round, Date.now());
  save(true);
}

function chooseMode(mode) {
  state.round = newRound(mode, state.durations);
  save(true);
}

function reset(mode) {
  if (isGuest()) return;
  if (!inProgress()) {
    chooseMode(mode);
    return;
  }
  pendingMode = mode;
  $("#confirmTitle").textContent = mode === state.round.mode ? "Turu sıfırla" : "Sayaç değiştirilsin mi?";
  $("#discard").textContent = mode === state.round.mode ? "Sıfırla" : "Değiştir";
  $("#confirm").showModal();
}

$("#roundNote").onclick = () => {
  const key = courseKey(state.log.at(-1).task);
  const course = state.courses.find(c => courseKey(c.name) === key);
  if (course) cove.visit(course);
};
$("#start").onclick = start;
$("#reset").onclick = () => reset(state.round.mode);
$("#discard").onclick = () => {
  $("#confirm").close();
  if (!isGuest()) chooseMode(pendingMode);
};
for (const button of all("[data-mode]")) {
  button.onclick = () => {
    const mode = button.dataset.mode;
    if (mode !== state.round.mode || !state.round.left) reset(mode);
  };
}

function selectCourse(name, fromMap = false) {
  const task = name.trim() && courseName(name);
  if (task) state.courses = addCourse(state.courses, task);
  if (!fromMap || state.round.mode !== "focus" || !inProgress()) state.task = task;
  save();
}

$("#editTask").onclick = () => {
  $("#subjects").replaceChildren(...state.courses.map(c => element("option", c.name)));
  $("#editTask").hidden = true;
  $("#task").hidden = false;
  $("#task").value = state.task;
  $("#task").focus();
};
$("#task").onkeydown = event => {
  if (event.key === "Escape") $("#task").value = state.task;
  if (["Escape", "Enter"].includes(event.key)) $("#task").blur();
};
$("#task").onblur = () => {
  $("#task").hidden = true;
  selectCourse($("#task").value);
};

function element(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderStats() {
  const date = new Date();
  today = dayKey(date);
  const { entries, minutes } = summary(state.log, date);
  const total = minutes + " dk";
  $("#minutes").textContent = total;
  $("#rounds").textContent = entries.length + " tur";
  if (!$("#stats").open) return;

  $("#total").textContent = total;
  const week = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(date);
    day.setDate(day.getDate() - 6 + i);
    return { minutes: summary(state.log, day).minutes, name: day.toLocaleDateString("tr", { weekday: "short" }) };
  });
  const max = Math.max(1, ...week.map(day => day.minutes));
  $("#week").replaceChildren(...week.map(day => {
    const column = element("div");
    column.className = "day";
    const track = element("i");
    const bar = element("b");
    bar.style.height = 100 * day.minutes / max + "%";
    track.append(bar);
    column.append(element("span", day.minutes), track, element("span", day.name));
    return column;
  }));
  $("#empty").hidden = entries.length > 0;
  $("#entries").replaceChildren(...entries.reverse().map(entry => {
    const li = element("li");
    li.className = "between";
    const end = new Date(entry.end).toLocaleTimeString("tr", {hour: "2-digit", minute:"2-digit"});
    const length = entry.ms < MINUTE ? "<1" : Math.floor(entry.ms / MINUTE);
    li.append(element("time", end), element("span", entry.task || "Odak"), element("strong", length + " dk"));
    return li;
  }));
}

for (const dialog of all("dialog")) {
  const close = element("button");
  close.className = "close circle";
  close.setAttribute("aria-label", "Kapat");
  close.innerHTML = '<svg><use href="#close"/></svg>';
  dialog.append(close);
  close.onclick = () => dialog.close();
  dialog.onclick = event => {
    if (event.target.closest("[data-close]")) dialog.close();
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  };
}

$("#journal").onclick = () => {
  $("#stats").showModal();
  renderStats();
};
const prefs = $("#prefsForm").elements;
$("#settings").onclick = () => {
  for (const mode of Object.keys(modes)) prefs[mode].value = state.durations[mode];
  prefs.bell.checked = state.bell;
  prefs.volume.value = state.volume;
  $("#preferences").showModal();
};
prefs.volume.oninput = () => setVolume(prefs.volume.valueAsNumber);
$("#preferences").onclose = () => setVolume(state.volume);
$("#prefsForm").onsubmit = event => {
  event.preventDefault();
  for (const mode of Object.keys(modes)) state.durations[mode] = prefs[mode].valueAsNumber;
  state.bell = prefs.bell.checked;
  state.volume = prefs.volume.valueAsNumber;
  if (state.bell) unlock();
  const resetIdle = !isGuest() && !inProgress() && state.round.left > 0;
  if (resetIdle) state.round = newRound(state.round.mode, state.durations);
  $("#preferences").close();
  save(resetIdle);
};

$("#theme").onclick = () => {
  state.dark = !state.dark;
  save();
};
$("#sound").onclick = () => {
  if (!window.AudioContext) return toast("Bu tarayıcı ses çalamıyor.");
  $("#sound").setAttribute("aria-pressed", toggleWaves(state.volume));
};
$("#fullscreen").hidden = !document.fullscreenEnabled;
$("#fullscreen").onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    toast("Tam ekran bu tarayıcıda kullanılamıyor.");
  }
};
document.onfullscreenchange = () => {
  if (document.fullscreenElement) icon("#fullscreen", "collapse", "Tam ekrandan çık");
  else icon("#fullscreen", "expand", "Tam ekran");
};

const invite = $("#join").elements.invite;
const roomNote = $("#roomNote");
const chat = $("#chat");
const message = $("#message").elements.text;
const intro = "Bir arkadaşını davet et. İki yelkenli aynı anda yola çıksın. Sayacı odayı açan kişi yönetir.";

function roomPanel(panel, text) {
  roomNote.textContent = text;
  for (const id of ["lobby", "invitation", "conversation"]) $("#" + id).hidden = panel !== id;
  $("#leave").hidden = panel === "lobby";
  $("#leave").textContent = panel === "conversation" ? "Odadan ayrıl" : "İptal";
}

function appendMessage(text, mine) {
  const item = element("li", text);
  item.classList.toggle("mine", mine);
  item.setAttribute("dir", "auto");
  chat.append(item);
  if (chat.children.length > 40) chat.firstChild.remove();
  chat.scrollTop = chat.scrollHeight;
  if (!mine && !$("#room").open) {
    $("#together").classList.add("unread");
    if (!$(".scene").classList.contains("focusing")) toast("Arkadaşın · " + text);
  }
}

function connect(code) {
  if (room) return;
  if (code && inProgress()) {
    roomNote.textContent = "Odaya katılmak için önce kendi turunu bitir veya sıfırla.";
    return;
  }
  if (!window.RTCPeerConnection || !navigator.onLine) {
    roomNote.textContent = "Bu özellik için internet bağlantısı ve WebRTC destekli bir tarayıcı gerekiyor.";
    return;
  }
  unlock();
  roomPanel("loading", code ? "Odaya bağlanılıyor…" : "Davet hazırlanıyor…");
  joining = true;
  room = openRoom(code, {
    waiting(url) {
      $("#link").value = url;
      $("#localHint").hidden = !["127.0.0.1", "localhost"].includes(location.hostname);
      roomPanel("invitation", "Bağlantıyı bir arkadaşına gönder. Katılmasını beklerken bu sekmeyi açık tut.");
    },
    connected(host) {
      const note = host ? "Arkadaşın katıldı. İkinizin sayacını sen yönetiyorsun." : "Bağlandın. Sayacı arkadaşın yönetiyor.";
      roomPanel("conversation", note);
      if (!$("#room").open) toast(note);
      if (host) room.sync(snapshot(state.round, Date.now()));
      render();
    },
    clock(data) {
      tick();
      state.round = follow(state.round, data, Date.now(), joining);
      joining = false;
      save();
    },
    message(text) { appendMessage(text, false); },
    closed(reason) {
      room = null;
      $("#link").value = "";
      chat.replaceChildren();
      message.value = "";
      $("#together").classList.remove("unread");
      roomPanel("lobby", reason);
      if (!$("#room").open) toast(reason);
      render();
    }
  });
  render();
}

function showRoom() {
  $("#together").classList.remove("unread");
  $("#room").showModal();
  chat.scrollTop = chat.scrollHeight;
}

function readInvite() {
  const code = inviteCode(location.hash);
  if (!code) return;
  const url = location.href;
  history.replaceState(null, "", location.pathname + location.search);
  if (room) return;
  invite.value = url;
  $("#room").classList.add("invited");
  roomNote.textContent = "Birlikte çalışmaya davet edildin. Katılırsan sayacı arkadaşın yönetecek.";
  showRoom();
}

$("#room").onclose = () => $("#room").classList.remove("invited");
$("#together").onclick = $("#guest").onclick = showRoom;
$("#create").onclick = () => connect("");
$("#join").onsubmit = event => {
  event.preventDefault();
  $("#room").classList.remove("invited");
  const code = inviteCode(invite.value);
  if (!code) roomNote.textContent = "Geçerli bir davet bağlantısı yapıştır.";
  else connect(code);
};
$("#leave").onclick = () => room?.leave();
$("#copyLink").onclick = async () => {
  try {
    await navigator.clipboard.writeText($("#link").value);
    roomNote.textContent = "Bağlantı kopyalandı. Arkadaşını bekliyoruz.";
  } catch {
    $("#link").select();
    roomNote.textContent = "Seçili bağlantıyı kopyalayıp arkadaşına gönder.";
  }
};
function send(text) {
  if (!text) return;
  if (room?.message(text)) appendMessage(text, true);
  else roomNote.textContent = "Mesaj gönderilemedi.";
}
$("#message").onsubmit = event => {
  event.preventDefault();
  send(message.value.trim());
  message.value = "";
};
for (const button of all("#pings button")) button.onclick = () => send(button.textContent);
roomPanel("lobby", intro);
window.addEventListener("hashchange", readInvite);
window.addEventListener("pagehide", () => room?.leave());

window.addEventListener("keydown", event => {
  if (!$(".scene").hidden && event.code === "Space" && !event.repeat && !event.target.closest("button,input,dialog") && !$("dialog[open]")) {
    event.preventDefault();
    start();
  }
});
window.addEventListener("storage", event => {
  if (event.key !== key) return;
  const incoming = read();
  if (!incoming) return;
  const changed = JSON.stringify(incoming.round) !== JSON.stringify(state.round);
  state = incoming;
  if (changed) {
    $("#confirm").close();
    room?.sync(snapshot(state.round, Date.now()));
  }
  setVolume(state.volume);
  render();
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) tick();
});
window.addEventListener("pageshow", tick);

render();
readInvite();
if (!$("#room").open && (location.hash === "#lobi" || (!location.hash && !inProgress()))) cove.show();
if (!persistent) toast("Tarayıcı kaydı kapalı. Sekmeyi açık tut.");
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {
  toast("Çevrimdışı kullanım etkinleştirilemedi.");
});
