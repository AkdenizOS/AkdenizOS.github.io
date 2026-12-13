import { createGame } from "./game.js";
import { colors } from "./students.js";
import { campusMap } from "./campus-map.js";
import { classroom, stages, number } from "./classrooms.js";
import { courseKey, clockText, remaining } from "./timer.js";
import { names, hues, spawn, openFleet, departure, voyage } from "./fleet.js";

const $ = selector => document.querySelector(selector);
const harbor = $("#cove");
const water = $("#water");
const chat = $("#bayChat");
const signals = ["👋", "👏", "☕", "🧡"];

async function channelCode() {
  if (location.hostname === "akdenizos.org") return "antalya";
  // The preview server shares a single ephemeral key across all local browsers.
  const response = await fetch("/odak-lobi.txt", { cache: "no-store" });
  const code = (await response.text()).trim();
  if (!/^[a-f0-9]{32}$/.test(code)) throw new Error("Önizleme için Odak.command dosyasını aç.");
  return code;
}

function make(tag, text) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  return el;
}

export function setupCove(app) {
  let fleet, selected, interval, hintTimer, lastStatus, pending;
  let boarding = 0;
  let loading = false;
  let lastSent = 0;

  let live = false;
  let me = Math.floor(Math.random() * names.length);
  let score = 0;
  let boats = [];
  const muted = new Set();
  const sprites = new Map();
  const companions = new Map();
  const rows = new Map();

  const game = createGame({
    courses: app.courses, choose: app.selectCourse, openRooms: () => openAtlas(true), record: app.record,
    score: () => score,
    tag: id => sprites.get(id),
    hint, clear, interact: match, tone: app.tone,
    chat() {
      if (live) $("#writeBay input").focus();
      else hint("Sohbet için kampüse bağlan.");
    },
    greet() {
      if (live) say("👋");
      else game.wave(me);
    },
    escape() {
      if (!$("#dock").hidden || !$("#person").hidden || !$("#signals").hidden) clear();
      else timer();
    },
    move(coords) {
      if (live) fleet.send({type:"move", ...coords});
      else Object.assign(mine(), coords);
    },
    collect() {
      if (live) fleet.send({type:"catch", score});
      else if (!fleet) {
        score++;
        placeStars();
        celebrate();
      }
    }
  });
  function sail(now) {
    for (const [ship, el] of companions) {
      el.hidden = ship.until <= now;
      const fraction = Math.min(1, Math.max(0, 1 - (ship.until - now) / ship.span));
      el.style.left = 100 * fraction + "%";
    }
  }

  function showFleet() {
    const sea = $(".sea");
    sea.classList.toggle("inBay", live);
    sea.style.setProperty("--my-hue", hues[me] + "deg");
    companions.clear();
    $("#sailingFleet").replaceChildren();
    if (!live) return;
    const focused = boats.filter(b => b.id !== me && b.mode === "focus");
    for (const [i, ship] of focused.entries()) {
      const el = make("img");
      el.className = "boat companion";
      el.src = "./assets/yelken.svg";
      el.alt = "";
      el.style.setProperty("--hue", hues[ship.id] + "deg");
      el.style.setProperty("--sideways", [1, -1, 2, -2, 1, -1, 0][i]);
      el.style.setProperty("--depth", [0, 1, 1, 0, 2, 2, 2][i]);
      companions.set(ship, el);
      $("#sailingFleet").append(el);
    }
    sail(Date.now());
  }

  function activity() {
    const { mode, span, until } = app.getRound();
    return { rounds: app.getCount(), ready: boarding, mode: until ? (mode === "focus" ? "focus" : "rest") : "idle", span, until };
  }

  function mine() {
    return boats.find(b => b.id === me);
  }

  function hint(text, delay = 3000) {
    clearTimeout(hintTimer);
    $("#bayHint").textContent = text;
    $("#bayHint").hidden = !text;
    if (text && delay) hintTimer = setTimeout(() => hint(""), delay);
  }

  function line(text, id) {
    const item = make("li");
    if (id !== undefined) {
      item.append(make("strong", id === me ? "Sen" : names[id]), make("span", text));
    } else {
      item.className = "notice";
      item.textContent = text;
    }
    chat.append(item);
    if (chat.children.length > 48) chat.firstChild.remove();
    chat.scrollTop = chat.scrollHeight;
  }

  function message(id, text) {
    if (muted.has(id) || !sprites.has(id)) return;
    line(text, id);
    if (text.includes("👋")) game.wave(id);
    if (harbor.hidden) return;
    if (matchMedia("(max-width:750px)").matches) hint("");
    const bubble = make("span", text.length > 32 ? text.slice(0, 30) + "…" : text);
    bubble.setAttribute("aria-hidden", "true");
    bubble.className = signals.includes(text) ? "signal" : "speech";
    const el = sprites.get(id);
    el.querySelector(".speech,.signal")?.remove();
    el.append(bubble);
    setTimeout(() => bubble.remove(), 3200);
  }

  function member(id) {
    const el = make("button");
    el.className = "vessel";
    el.style.setProperty("--dye","#"+colors[id].toString(16).padStart(6,"0"));
    el.append(make("b"));
    el.onclick = event => {
      event.stopPropagation();
      if (id === me) {
        hint(names[id] + " · Sen");
        return;
      }
      select(id);
    };
    sprites.set(id, el);
    $("#sails").append(el);
    return el;
  }

  function select(id) {
    selected = selected === id ? undefined : id;
    if (selected !== undefined) panel(false);
    $("#person").hidden = selected === undefined;
    if (selected !== undefined) {
      $("#mute").textContent = muted.has(id) ? "Sesi aç" : "Sessize al";
      $("#personName").textContent = names[id];
    }
    for (const [key, el] of sprites) el.classList.toggle("chosen", key === selected);
    updateTime();
  }

  function placeStars() {
    $("#score").textContent = (score ? (score - 1) % 5 + 1 : 0) + " / 5";
    $("#chartMap").classList.toggle("lit", score >= 5);
  }

  function draw(reset = false) {
    game.roster(boats, me, reset);
    showFleet();
    for (const [id, el] of sprites) {
      if (boats.some(b => b.id === id)) continue;
      el.remove();
      sprites.delete(id);
      muted.delete(id);
      if (id === selected) select(undefined);
    }
    const buttons = [];
    const now = Date.now();
    const priority = b => b.mode === "focus" && b.until > now ? 0 : b.ready > now ? 1 : 2;
    rows.clear();
    for (const b of [...boats].sort((a, b) => priority(a) - priority(b))) {
      const el = sprites.get(b.id) || member(b.id);
      const own = b.id === me;
      el.classList.toggle("own", own);
      const row = make("div");
      row.className = "crewRow";
      const button = make("button");
      button.className = "crewName";
      button.disabled = own;
      const avatar = make("i");
      avatar.style.background = "#"+colors[b.id].toString(16).padStart(6,"0");
      const labelBox = make("span");
      const details = make("small");
      labelBox.append(make("strong", names[b.id] + (own ? " (sen)" : "")), details);
      button.append(avatar, labelBox);
      button.onclick = () => select(b.id);
      const action = make("button", "Katıl");
      action.className = "crewJoin";
      action.setAttribute("aria-label", names[b.id] + " ile tura katıl");
      action.onclick = () => match(b.id);
      row.append(button, action);
      rows.set(b.id, { details, action, row });
      buttons.push(row);
    }
    $("#crew").replaceChildren(...buttons);
    placeStars();
    updateTime();
  }

  function sync() {
    game.refresh();
    if (boarding && !app.canStart()) setBoarding(0);
    if (!live) return;
    const info = activity();
    const next = JSON.stringify(info);
    if (lastStatus === next) return;
    lastStatus = next;
    clearTimeout(pending);
    pending = setTimeout(() => fleet.send({ type: "status", ...info }), 180);
    if (!harbor.hidden && info.mode === "focus") timer();
  }

  function chooseLocation() {
    const name = game.locationCourse();
    if (name && name !== app.subject()) app.selectCourse(name);
  }
  function setBoarding(at) {
    boarding = at;
    $(".scene").classList.toggle("boarding", !!at);
    $("#cancelBoarding").hidden = !at;
    $("#boarding").classList.toggle("joined", !!at);
    if (!at) {
      $("#countIn").hidden = true;
    }
    if (harbor.hidden && !at) clearTimeout(interval);
  }

  function updateTime() {
    clearTimeout(interval);
    const now = Date.now();
    if (boarding && now >= boarding) {
      const round = voyage(boarding, now);
      setBoarding(0);
      if (round && app.canStart()) {
        timer();
        app.launch(round);
        return;
      }
      sync();
    }
    if (live) {
      const total = boats.reduce((sum, b) => sum + b.rounds, 0);
      const working = boats.filter(b => b.mode === "focus" && b.until > now).length;
      const count = boats.length + " kişi · " + working + " odakta";
      $("#todayCrew").textContent = "Bugün " + total + " tur";
      if ($("#headcount").textContent !== count) $("#headcount").textContent = count;
    }
    if (harbor.hidden && !boarding) return;
    const next = departure(now);
    const left = (boarding || next) - now;
    const seconds = Math.ceil(left / 1000);
    const queued = boats.filter(b => b.id !== me && b.ready === next).length + Number(!!boarding);
    const canStart = app.canStart();
    const round = app.getRound();
    const busyLabel = round.mode === "focus" && round.until ? "Odaktasın" : "Meşgul";
    const guide = live && canStart && boats.find(b => b.id !== me && b.mode === "focus" && b.until > now + 1000);
    $("#quickJoin").hidden = !guide;
    if (guide) {
      $("#quickJoin").textContent = names[guide.id] + " · " + clockText(guide.until-now) + " · Katıl";
      $("#quickJoin").onclick = () => match(guide.id);
    }
    $("#sailTime").textContent = clockText(left);
    $("#boarding").style.setProperty("--arc", (1 - left / 60000) * 360 + "deg");
    $("#readyCount").textContent = queued ? queued + " kişi hazır" : "Ortak tur";
    $("#ready").disabled = !live || !canStart;
    $("#ready span").textContent = boarding ? "Vazgeç" : canStart ? "Hazırım" : busyLabel;
    $("#ready").setAttribute("aria-pressed", String(!!boarding));
    $("#countIn").hidden = !boarding || seconds > 5;
    if (boarding) {
      $("#cancelBoarding").textContent = "Başlangıç " + clockText(left) + " · Vazgeç";
      if (seconds <= 5 && $("#countIn").textContent !== String(seconds)) {
        $("#countIn").textContent = seconds;
        if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
          $("#countIn").animate([{ transform: "scale(.75)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], 240);
        }
      }
    }
    const time = clockText(remaining(round, now));
    $("#returnTimer").textContent = round.until ? (round.mode === "focus" ? "Odak " : "Mola ") + time
      : !round.left && round.mode !== "focus" ? "Mola bitti · Dön" : "Sayaç";
    $("#bayFocus").hidden = !canStart;
    $("#bayFocus span").textContent = round.mode !== "focus" && round.until ? "Molayı bitir" : "Odaklan";
    for (const b of boats) {
      const entry = rows.get(b.id);
      if (!entry) continue;
      const active = b.mode === "focus" && b.until > now;
      const ready = b.id === me ? !!boarding : b.ready > now;
      const resting = b.mode === "rest" && b.until > now && !ready;
      const state = active ? "Odakta" : ready ? "Hazır" : resting ? "Molada" : "";
      const locationName = b.room>1 ? "Derslik " + number(b.room) : b.room ? "Koridor" : "Kampüste";
      const caption = (state || locationName) + (active || resting ? " · " + clockText(b.until - now) : "");
      const el = sprites.get(b.id);
      const label = (b.id === me ? names[b.id]+" · Sen" : names[b.id]) + (state ? " · " + state : "");
      el.classList.toggle("busy", active);
      el.classList.toggle("waiting", ready);
      if (ready && seconds <= 5) game.wave(b.id);
      if (el.querySelector("b").textContent !== label) el.querySelector("b").textContent = label;
      el.setAttribute("aria-label", label + (b.id === me ? " · " + names[b.id] : "") + " · " + b.rounds + " tur");
      entry.row.classList.toggle("ready", ready);
      entry.row.classList.toggle("working", active);
      entry.details.textContent = caption + " · " + b.rounds + " tur";
      entry.action.hidden = !active || b.id === me || !canStart;
      if (b.id === selected) {
        $("#match").textContent = active ? "Katıl · " + clockText(b.until - now) : "El salla 👋";
        $("#match").disabled = active && !canStart;
        $("#personName").textContent = names[b.id] + " · " + locationName;
        $("#joinRoom").hidden = !b.room || b.room === game.position().room;
        $("#joinRoom").textContent = locationName + " · Yanına git";
      }
    }
    interval = setTimeout(updateTime, 1000 - now % 1000 + 4);
  }

  function preview() {
    live = false;
    selected = undefined;
    score = 0;
    boats = [{ id: me, ...spawn, ...activity() }];
    $("#coveOpen").classList.remove("live");
    $("#coveOpen span").textContent = "Canlı lobi";
    $("#coveOpen").setAttribute("aria-label", "Canlı lobi");
    $("#person").hidden = true;
    draw(true);
  }

  function reconnecting(wait) {
    $("#writeBay input").placeholder = wait ? "Bağlanıyor…" : matchMedia("(pointer:coarse)").matches ? "Kampüse mesaj yaz" : "Konuşmak için Enter";
    $("#dockRetry").hidden = !wait;
    $("#writeBay input").disabled = wait;
    $("#writeBay button").disabled = wait;
    $("#reactions").disabled = wait;
    if (wait) reactions(false);
    $("#crew").inert = wait;
    $("#ready").disabled = wait || !app.canStart();
    if (wait) $("#headcount").textContent = "Bağlanıyor…";
  }

  function view(scene) {
    const first = !live;
    const changed = first || boats.length !== scene.boats.length ||
      scene.boats.some(b => !boats.some(a => a.id === b.id && a.mode === b.mode && a.rounds === b.rounds && a.until === b.until && a.ready === b.ready));
    if (!first) {
      for (const b of scene.boats) {
        const prev = boats.find(a => a.id === b.id);
        if (!prev) line(names[b.id] + " kampüse katıldı.");
        else if (prev.rounds < b.rounds) line(names[b.id] + " bir tur bitirdi! 🎉");
        else if (b.id !== me && prev.mode !== b.mode && b.mode === "focus") line(names[b.id] + " odaklanıyor. Adına dokunup katılabilirsin.");
      }
      for (const prev of boats) if (!scene.boats.some(b => b.id === prev.id)) line(names[prev.id] + " ayrıldı.");
    }
    live = true;
    me = scene.me;
    boats = scene.boats;
    const collected = !first && score !== scene.score;
    score = scene.score;
    if (collected) celebrate();
    if (first) {
      harbor.classList.add("connected");
      reconnecting(false);
      $("#coveOpen").classList.add("live");
      if (chat.children.length) {
        hint("Yeniden bağlandın.");
        line(names[me] + " olarak yeniden bağlandın.");
      } else {
        line(names[me] + " olarak katıldın.");
        if ($("#region").hidden) hint("Merdivenleri çık, E ile fakülteye gir. Harita ve derslikler için M.", 5000);
      }
      sync();
    }
    if (changed) {
      const self = mine();
      const together = self.mode === "focus" && self.until > Date.now()
        ? boats.filter(b => b.mode === "focus" && b.until === self.until).length : 0;
      const label = "Lobi · " + (together > 1 ? together + " kişi aynı turda" : boats.length + " kişi");
      $("#coveOpen span").textContent = label;
      $("#coveOpen").setAttribute("aria-label", label);
      draw(first);
    } else {
      game.roster(boats,me);
      placeStars();
    }
  }

  function unavailable(reason) {
    $("#bayError p").textContent = reason;
    $("#bayError").hidden = false;
    reconnecting(true);
    $("#writeBay input").placeholder = "Sohbet çevrimdışı";
    $("#headcount").textContent = "Lobiye bağlanılamadı";
    preview();
  }

  async function join() {
    if (fleet || loading) return;
    const offline = "Lobi için internet ve WebRTC gerekiyor. Tek başına çalışabilir veya yıldız toplayabilirsin.";
    if (!navigator.onLine || !window.RTCPeerConnection || !crypto.randomUUID) return unavailable(offline);
    loading = true;
    $("#bayError").hidden = true;
    reconnecting(true);
    let code;
    try {
      code = await channelCode();
    } catch {
      return unavailable("Ortak lobiye erişilemedi. Yerel önizleme için Odak.command dosyasını aç.");
    } finally {
      loading = false;
    }
    if (harbor.hidden) return;
    score = 0;
    fleet = openFleet(code, {
      score: () => score,
      move(id, coords) {
        const b = boats.find(item => item.id === id);
        if (b) Object.assign(b, coords);
      },
      hello() {
        const info = activity();
        lastStatus = JSON.stringify(info);
        return { type: "hello", ...mine(), ...info };
      },
      view, message,
      waiting() {
        live = false;
        harbor.classList.remove("connected");
        clearTimeout(pending);
        reconnecting(true);
        select(undefined);
        $("#headcount").textContent = "Yeniden bağlanıyor…";
        hint("Lobiye yeniden bağlanılıyor…", 0);
        $("#coveOpen").classList.remove("live");
        $("#coveOpen span").textContent = "Bağlanıyor…";
        $("#coveOpen").setAttribute("aria-label", "Bağlanıyor…");
      },
      end(reason) {
        fleet = undefined;
        harbor.classList.remove("connected");
        reconnecting(false);
        clearTimeout(pending);
        muted.clear();
        hint("");
        chat.replaceChildren();
        $("#writeBay input").value = "";
        setBoarding(0);
        if (reason) unavailable(reason);
        else preview();
      }
    });
  }

  function celebrate() {
    if (harbor.hidden) return;
    const done = score % 5 === 0;
    if (!document.hidden) app.tone(550, done ? 1510 : 890, done ? .48 : .21);
    hint(done ? "Beş yıldız topladınız!" : "★  " + (score % 5) + " / 5 · Sıradaki yıldız pusulada", 2000);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!done) {
      $("#chartMap").animate([{scale:1},{scale:1.12},{scale:1}], {duration:400});
      return;
    }
    for (let i = 0; i < 32; i++) {
      const spark = make("i");
      spark.className = "spark";
      spark.style.left = [27, 50, 73][i % 3] + "%";
      spark.style.top = [48, 37, 52][i % 3] + "%";
      spark.style.background = ["#ffe292", "#fffdf3", "#ff9f76", "#a6ffda"][i % 4];
      harbor.append(spark);
      const arc = i * Math.PI / 16;
      const distance = Math.min(water.clientWidth / 5, 170);
      const x = Math.round(Math.cos(arc) * distance);
      const y = Math.round(Math.sin(arc) * distance);
      spark.animate([
        { transform: "translate(0,0) scale(.4)", opacity: 0 },
        { transform: "translate(" + x * .8 + "px," + y * .8 + "px)", opacity: 1, offset: .4 },
        { transform: "translate(" + x + "px," + (y + 40) + "px) scale(.3)", opacity: 0 }
      ], { duration: 1150, delay: i % 3 * 180, easing: "ease-out" }).onfinish = () => spark.remove();
    }
  }

  function say(text) {
    if (!text || !live) return false;
    if (Date.now() - lastSent < 950) {
      hint("Bir saniye bekle.");
      return false;
    }
    lastSent = Date.now();
    fleet.send({ type: "say", text });
    return true;
  }

  function panel(open) {
    $("#dock").hidden = !open;
    $("#crewToggle").setAttribute("aria-expanded", String(open));
  }
  function reactions(open) {
    $("#signals").hidden = !open;
    $("#reactions").setAttribute("aria-expanded", String(open));
  }
  const atlas = $("#atlas");
  function visit(course) {
    clear();
    show();
    if (!harbor.hidden) game.visit(course?.name);
  }
  function listClasses() {
    const list = $("#destinations");
    list.replaceChildren();
    app.courses().forEach((course, index) => {
      const {name, minutes, stage, level, best} = classroom(course, index);
      const next = stages[level+1];
      const row = make("button");
      const active = courseKey(name) === courseKey(app.subject());
      row.setAttribute("aria-current", String(active));
      row.style.setProperty("--stage", "#" + stage.light.toString(16).padStart(6,"0"));
      const icon = make("i",number(index+2));
      const label = make("strong", name);
      const flags = best ? Object.keys(best).length : 0;
      const reward = best?.[level] ? " · Rekor " + best[level] + " sn" : flags ? " · " + flags + " rekor" : "";
      const details = make("span", stage.name + reward);
      const progress = make("progress");
      progress.max = next ? next.minutes - stage.minutes : 1;
      progress.value = next ? minutes - stage.minutes : 1;
      progress.setAttribute("aria-label", next ? next.name + " için " + (next.minutes-minutes) + " dk" : "Son aşama");
      row.append(icon, label, make("b", minutes + " dk"), details, progress);
      row.onclick = () => visit(course);
      list.append(row);
    });
    list.hidden = !list.children.length;
  }
  const showMap = campusMap(game,clear);
  function tab(indoor) {
    $("#mapTab").setAttribute("aria-pressed",String(!indoor));
    $("#roomTab").setAttribute("aria-pressed",String(indoor));
    $("#mapPage").hidden = indoor;
    $("#classPage").hidden = !indoor;
    if (!indoor) return showMap();
    listClasses();
    $("#destinations [aria-current=true]")?.scrollIntoView({block:"nearest"});
  }
  function openAtlas(indoor) {
    clear();
    game.resetInput();
    atlas.hidden = false;
    $("#atlasOpen").setAttribute("aria-expanded", "true");
    tab(indoor);
  }
  $("#atlasOpen").onclick = () => atlas.hidden ? openAtlas(!!game.position().room) : clear();
  $("#mapTab").onclick = () => tab(false);
  $("#roomTab").onclick = () => tab(true);
  $("#enterHall").onclick = () => { clear(); game.enter(1); };
  $("#joinRoom").onclick = () => {
    const room = boats.find(b=>b.id===selected)?.room;
    clear();
    if (room) game.enter(room);
  };
  $("#closeAtlas").onclick = () => {
    clear();
    water.focus();
  };
  $("#createClass").onsubmit = e => {
    e.preventDefault();
    const input = $("#createClass input");
    const name = input.value.trim();
    if (!name) return input.focus();
    input.value = "";
    visit({name});
  };
  $("#homeCampus").onclick = () => visit();
  function clear() {
    atlas.hidden = true;
    $("#atlasOpen").setAttribute("aria-expanded", "false");
    panel(false);
    reactions(false);
    if (selected !== undefined) select(undefined);
  }
  $("#crewToggle").onclick = () => {
    const open = $("#dock").hidden;
    clear();
    panel(open);
  };
  $("#reactions").onclick = () => reactions($("#signals").hidden);
  $("#ready").onclick = () => {
    if (!live || !app.canStart()) return;
    app.unlock();
    if (!boarding) chooseLocation();
    setBoarding(boarding ? 0 : departure(Date.now()));
    hint(boarding ? "Hazırsın! Geri sayım bitince birlikte yola çıkıyoruz." : "Ortak turdan ayrıldın.");
    sync();
    updateTime();
  };
  $("#cancelBoarding").onclick = () => {
    setBoarding(0);
    sync();
  };
  $("#retry").onclick = join;
  $("#playOffline").onclick = () => {
    $("#bayError").hidden = true;
    $("#headcount").textContent = "Çevrimdışı";
  };
  $("#exitBay").onclick = () => {
    setBoarding(0);
    fleet?.leave();
    timer();
  };
  $("#signals").onclick = event => {
    if (event.target.matches("button")) {
      say(event.target.textContent);
      reactions(false);
      water.focus();
    }
  };
  $("#writeBay").onsubmit = event => {
    event.preventDefault();
    const input = $("#writeBay input");
    if (say(input.value.trim())) {
      input.value = "";
      water.focus();
    }
  };
  $("#hidePerson").onclick = () => select(undefined);
  $("#mute").onclick = () => {
    if (muted.has(selected)) muted.delete(selected);
    else muted.add(selected);
    $("#mute").textContent = muted.has(selected) ? "Sesi aç" : "Sessize al";
  };
  $("#match").onclick = () => match(selected);
  function match(id) {
    const b = boats.find(item => item.id === id);
    if (!b) return;
    if (b.mode !== "focus" || b.until <= Date.now()) {
      say(names[b.id] + ", selam! 👋");
      clear();
      return;
    }
    if (app.canStart() && b.until - Date.now() > 1000 && b.until - Date.now() <= b.span) {
      setBoarding(0);
      chooseLocation();
      app.sailTogether(b);
      timer();
    }
  };
  $("#bayFocus").onclick = () => {
    setBoarding(0);
    if (app.canStart()) {
      chooseLocation();
      app.sailTogether();
    }
    timer();
  };
  $("#dockRetry").onclick = () => {
    panel(false);
    join();
  };
  $("#copyBay").onclick = async () => {
    const link = location.href.split("#")[0] + "#lobi";
    try {
      await navigator.clipboard.writeText(link);
      hint("Lobi bağlantısı kopyalandı.");
    } catch {
      window.prompt("Lobi bağlantısını kopyala", link);
    }
  };

  function timer() {
    if (harbor.hidden) return;
    clear();
    game.stop();
    harbor.hidden = true;
    $(".scene").hidden = false;
    history.replaceState(null, "", "#sayac");
    if (!boarding) clearTimeout(interval);
    if (fleet && !live && !chat.children.length) fleet.leave();
  }

  function show() {
    if (!harbor.hidden) return;
    history.replaceState(null, "", location.pathname + location.search);
    $(".scene").hidden = true;
    harbor.hidden = false;
    if (!fleet) preview();
    if (!game.start()) {
      timer();
      app.notice("Kampüs için WebGL 2 gerekiyor. Sayacı kullanabilirsin.");
      return;
    }
    water.focus({preventScroll:true});
    if (!fleet) join();
    updateTime();
    $("#crew").scrollTop = 0;
    chat.scrollTop = chat.scrollHeight;
  }
  $("#returnTimer").onclick = timer;
  $("#coveOpen").onclick = $("#visitBay").onclick = show;
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && (boarding || !harbor.hidden)) updateTime();
  });
  window.addEventListener("pagehide", () => fleet?.leave());
  window.addEventListener("hashchange", () => {
    if (location.hash === "#lobi") show();
    else if (location.hash === "#sayac") timer();
  });
  return { sail, sync, show, visit };
}
