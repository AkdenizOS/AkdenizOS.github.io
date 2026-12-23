import { setupContribution } from "./contribute.js";
import { hornOff, hornOn, nearness, setEffectEnabled, setGameVolume } from "./audio.js";
import { createGame } from "./game.js";
import { colors } from "./students.js";
import { campusMap } from "./campus-map.js";
import { classroom, stages, number } from "./classrooms.js";
import { courseKey, clockText, remaining } from "./timer.js";
import { playerName, hues, spawn, openFleet, departure, voyage } from "./fleet.js";

const $ = selector => document.querySelector(selector);
const harbor = $("#cove");
const water = $("#water");
const chat = $("#bayChat");
const signals = ["👋", "👏", "☕", "🧡", "🙌", "🎉"];

async function channelCode() {
  if (location.hostname === "akdenizos.org") return "antalya";
  // The preview server shares a single ephemeral key across all local browsers.
  const response = await fetch("/campus-lobi.txt", { cache: "no-store" });
  const code = (await response.text()).trim();
  if (!/^[a-f0-9]{32}$/.test(code)) throw new Error("Önizleme için Kampus.command dosyasını aç.");
  return code;
}

function make(tag, text) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  return el;
}

export function setupCove(app) {
  let fleet, selected, interval, hintTimer, lastStatus, pending, seatTimeout;
  let boarding = 0;
  let loading = false;
  let lastSent = 0;

  let live = false;
  let me = 0;
  const aliasKey = "akdenizos-campus-name";
  let alias = "";
  try { alias = playerName(localStorage.getItem(aliasKey)); } catch { /* Session only. */ }
  let boats = [];
  const muted = new Set();
  const sprites = new Map();
  const companions = new Map();
  const rows = new Map();

  const volume = $("#gameVolume");
  const volumeKey = "akdenizos-campus-volume";
  try { volume.value = localStorage.getItem(volumeKey) ?? volume.value; } catch { /* Session only. */ }
  setGameVolume(volume.valueAsNumber);
  volume.oninput = () => {
    setGameVolume(volume.valueAsNumber);
    try { localStorage.setItem(volumeKey, volume.value); } catch { /* Session only. */ }
  };

  const effectsKey = "akdenizos-campus-muted";
  const effects = [...document.querySelectorAll("#effects input")];
  let disabled = [];
  try { disabled = (localStorage.getItem(effectsKey) || "").split(","); } catch { /* Session only. */ }
  for (const input of effects) {
    input.checked = !disabled.includes(input.value);
    setEffectEnabled(input.value, input.checked);
    input.onchange = () => {
      setEffectEnabled(input.value, input.checked);
      const off = effects.filter(item => !item.checked).map(item => item.value);
      try { localStorage.setItem(effectsKey, off.join(",")); } catch { /* Session only. */ }
    };
  }

  const game = createGame({
    courses: app.courses, choose: app.selectCourse, openRooms: () => openAtlas(true),
    tag: id => sprites.get(id), nameOf,
    hint, clear, sync, interact: match, tone: app.tone,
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
      else if (game.position().room) timer();
    },
    board(driver) {
      if (!live) return hint("Araca binmek için lobiye bağlan.");
      if (seatTimeout) return;
      hint("Araca biniliyor…", 0);
      seatTimeout = setTimeout(() => {
        seatTimeout = undefined;
        hint("Lobiden yanıt gelmedi. Tekrar binmeyi dene.");
      }, 3000);
      fleet.send({ type:"board", driver });
    },
    unboard() {
      if (live) fleet.send({ type:"unboard" });
    },
    honk(vehicle) {
      hornOn("self", vehicle);
      if (live) fleet.send({ type:"horn" });
    },
    hush() {
      hornOff("self");
      if (live) fleet.send({ type:"hush" });
    },
    silenced: id => muted.has(id),
    move(coords) {
      if (live) fleet.send({type:"move", ...coords});
      else Object.assign(mine(), coords);
    },
    roomChanged() {
      const inside = !!game.position().room;
      harbor.classList.toggle("inside", inside);
      $("#boarding").hidden = !inside;
      $("#atlas .tabs").hidden = !inside;
      if (!inside && boarding) {
        setBoarding(0);
        sync();
      }
      updateTime();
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
      el.style.setProperty("--sideways", [1, -1, 2, -2][i % 4]);
      el.style.setProperty("--depth", [1, 0, 2, -1, 3][Math.floor(i / 4)]);
      companions.set(ship, el);
      $("#sailingFleet").append(el);
    }
    sail(Date.now());
  }

  function activity() {
    const { mode, span, until } = app.getRound();
    return { alias, outfit: game.outfit(), look: game.look(), rounds: app.getCount(), ready: boarding, mode: until ? (mode === "focus" ? "focus" : "rest") : "idle", span, until };
  }

  function mine() {
    return boats.find(b => b.id === me);
  }

  function nameOf(id) {
    if (id === me) return alias ? alias + " · Sen" : "Sen";
    return boats.find(b => b.id === id)?.alias || "Oyuncu " + (id + 1);
  }

  function editName() {
    clear();
    game.resetInput();
    $("#playerName").value = alias;
    // Let the dialog restore keyboard controls synchronously when it closes.
    water.focus();
    $("#profile").showModal();
    $("#playerName").select();
  }
  $("#nameForm").onsubmit = event => {
    event.preventDefault();
    alias = playerName($("#playerName").value);
    try {
      if (alias) localStorage.setItem(aliasKey, alias);
      else localStorage.removeItem(aliasKey);
    } catch { /* Session only. */ }
    $("#profile").close();
    mine().alias = alias;
    draw();
    sync();
  };

  function hint(text, delay = 3000) {
    clearTimeout(hintTimer);
    $("#bayHint").textContent = text;
    $("#bayHint").hidden = !text;
    if (text && delay) hintTimer = setTimeout(() => hint(""), delay);
  }

  function line(text, id) {
    const item = make("li");
    if (id !== undefined) {
      item.append(make("strong", id === me ? "Sen" : nameOf(id)), make("span", text));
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
    if (text === "🙌") game.highFive(id);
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
      if (id === me) return editName();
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
      $("#personName").textContent = nameOf(id);
    }
    for (const [key, el] of sprites) el.classList.toggle("chosen", key === selected);
    updateTime();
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
    const priority = b => !game.position().room ? 0 : b.mode === "focus" && b.until > now ? 0 : b.ready > now ? 1 : 2;
    rows.clear();
    for (const b of [...boats].sort((a, b) => priority(a) - priority(b))) {
      const el = sprites.get(b.id) || member(b.id);
      const own = b.id === me;
      el.classList.toggle("own", own);
      const row = make("div");
      row.className = "crewRow";
      const button = make("button");
      button.className = "crewName";
      button.title = own ? "Adını düzenle" : nameOf(b.id);
      const avatar = make("i");
      avatar.style.background = "#"+colors[b.id].toString(16).padStart(6,"0");
      const labelBox = make("span");
      const details = make("small");
      labelBox.append(make("strong", nameOf(b.id)), details);
      button.append(avatar, labelBox);
      button.onclick = own ? editName : () => select(b.id);
      const action = make("button", "Katıl");
      action.className = "crewJoin";
      action.setAttribute("aria-label", nameOf(b.id) + " ile tura katıl");
      action.onclick = () => match(b.id);
      row.append(button, action);
      rows.set(b.id, { details, action, row });
      buttons.push(row);
    }
    $("#crew").replaceChildren(...buttons);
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
    const inside = !!game.position().room;
    if (live) {
      const working = inside ? boats.filter(b => b.mode === "focus" && b.until > now).length : 0;
      const count = boats.length + " kişi" + (inside ? " · " + working + " odakta" : " çevrimiçi");
      $("#todayCrew").textContent = inside ? "Bugün " + boats.reduce((sum, b) => sum + b.rounds, 0) + " tur" : "Kampüstekiler";
      if ($("#headcount").textContent !== count) $("#headcount").textContent = count;
    }
    if (harbor.hidden && !boarding) return;
    const round = app.getRound();
    const time = clockText(remaining(round, now));
    $(".timerLinks").hidden = !inside && !round.until;
    $("#returnTimer").textContent = !inside ? time : round.until ? (round.mode === "focus" ? "Odak " : "Mola ") + time
      : !round.left && round.mode !== "focus" ? "Mola bitti · Dön" : "Sayaç";
    const canStart = inside && app.canStart();
    $("#bayFocus").hidden = !canStart;
    if (inside) updateStudy(round, now, canStart);
    else $("#quickJoin").hidden = true;
    for (const b of boats) {
      const entry = rows.get(b.id);
      if (!entry) continue;
      const active = inside && b.mode === "focus" && b.until > now;
      const ready = inside && (b.id === me ? !!boarding : b.ready > now);
      const resting = inside && b.mode === "rest" && b.until > now && !ready;
      const state = active ? "Odakta" : ready ? "Hazır" : resting ? "Molada" : "";
      const locationName = b.room>1 ? "Derslik " + number(b.room) : b.room ? "Koridor" : "Kampüste";
      const caption = (state || locationName) + (active || resting ? " · " + clockText(b.until - now) : "");
      const el = sprites.get(b.id);
      const label = nameOf(b.id) + (state ? " · " + state : "");
      const rounds = inside ? " · " + b.rounds + " tur" : "";
      el.classList.toggle("busy", active);
      el.classList.toggle("waiting", ready);
      if (ready && (b.id === me ? boarding : b.ready) - now <= 5000) game.wave(b.id);
      if (el.querySelector("b").textContent !== label) el.querySelector("b").textContent = label;
      el.setAttribute("aria-label", label + rounds + (b.id === me ? " · Adını düzenle" : ""));
      entry.row.classList.toggle("ready", ready);
      entry.row.classList.toggle("working", active);
      entry.details.textContent = caption + rounds;
      entry.action.hidden = !active || b.id === me || !canStart;
      if (b.id === selected) {
        $("#match").textContent = active ? "Katıl · " + clockText(b.until - now) : "El salla 👋";
        $("#match").disabled = active && !canStart;
        $("#personName").textContent = nameOf(b.id) + " · " + locationName;
        $("#joinRoom").hidden = !!game.position().passenger || !b.room || b.room === game.position().room;
        $("#joinRoom").textContent = locationName + " · Yanına git";
      }
    }
    interval = setTimeout(updateTime, 1000 - now % 1000 + 4);
  }

  function updateStudy(round, now, canStart) {
    const next = departure(now);
    const left = (boarding || next) - now;
    const seconds = Math.ceil(left / 1000);
    const queued = boats.filter(b => b.id !== me && b.ready === next).length + Number(!!boarding);
    const busyLabel = round.mode === "focus" && round.until ? "Odaktasın" : "Meşgul";
    const guide = live && canStart && boats.find(b => b.id !== me && b.mode === "focus" && b.until > now + 1000);
    $("#quickJoin").hidden = !guide;
    if (guide) {
      $("#quickJoin").textContent = nameOf(guide.id) + " · " + clockText(guide.until-now) + " · Katıl";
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
    $("#bayFocus span").textContent = round.mode !== "focus" && round.until ? "Molayı bitir" : "Odaklan";
  }

  function preview() {
    live = false;
    selected = undefined;
    boats = [{ id: me, ...spawn, ...activity() }];
    $("#coveOpen").classList.remove("live");
    $("#coveOpen span").textContent = "Kampüse gir";
    $("#coveOpen").setAttribute("aria-label", "Kampüse gir");
    $("#person").hidden = true;
    draw(true);
  }

  function reconnecting(wait) {
    $("#writeBay input").placeholder = wait ? "Bağlanıyor…" : matchMedia("(pointer:coarse)").matches ? "Kampüse mesaj yaz" : "Konuşmak için Enter";
    $("#dockRetry").hidden = !wait;
    $("#exitBay").hidden = !live;
    $("#writeBay input").disabled = wait;
    $("#writeBay button:not(#reactions)").disabled = wait;
    $("#reactions").disabled = wait;
    if (wait) reactions(false);
    $("#crew").inert = wait;
    $("#ready").disabled = wait || !app.canStart();
    if (wait) $("#headcount").textContent = "Bağlanıyor…";
  }

  function clearSeatRequest() {
    clearTimeout(seatTimeout);
    seatTimeout = undefined;
  }

  function view(scene) {
    const first = !live;
    const inside = !!game.position().room;
    const changed = first || boats.length !== scene.boats.length ||
      scene.boats.some(b => !boats.some(a => a.id === b.id && a.alias === b.alias && a.mode === b.mode && a.rounds === b.rounds && a.until === b.until && a.ready === b.ready));
    if (!first) {
      for (const b of scene.boats) {
        const prev = boats.find(a => a.id === b.id);
        if (!prev) line((b.alias || "Oyuncu " + (b.id + 1)) + " kampüse katıldı.");
        else if (inside && prev.rounds < b.rounds) line(nameOf(b.id) + " bir tur bitirdi! 🎉");
        else if (inside && b.id !== me && prev.mode !== b.mode && b.mode === "focus") line(nameOf(b.id) + " odaklanıyor. Adına dokunup katılabilirsin.");
      }
      for (const prev of boats) if (!scene.boats.some(b => b.id === prev.id)) line(nameOf(prev.id) + " ayrıldı.");
    }
    live = true;
    me = scene.me;
    boats = scene.boats;
    if (mine().passenger) clearSeatRequest();
    if (first) {
      harbor.classList.add("connected");
      reconnecting(false);
      $("#coveOpen").classList.add("live");
      if (chat.children.length) {
        hint("Yeniden bağlandın.");
        line("Yeniden bağlandın.");
      } else {
        line("Kampüse katıldın.");
        if (!inside && $("#region").hidden) hint($("#freeLook").hidden
          ? "Mühendislik avlusu · Keşif defteri için pusulaya dokun."
          : "Sahneye tıkla ve fareyle etrafına bak · Esc ile çık · B Keşif defteri", 5000);
      }
      sync();
    }
    if (changed) {
      const self = mine();
      const together = self.mode === "focus" && self.until > Date.now()
        ? boats.filter(b => b.mode === "focus" && b.until === self.until).length : 0;
      const label = "Kampüs · " + (together > 1 ? together + " kişi aynı turda" : boats.length + " kişi");
      $("#coveOpen span").textContent = label;
      $("#coveOpen").setAttribute("aria-label", label);
      draw(first);
    } else {
      game.roster(boats,me);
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
    const offline = "Lobi için internet ve WebRTC gerekiyor. Kampüsü tek başına gezebilirsin.";
    if (!navigator.onLine || !window.RTCPeerConnection || !crypto.randomUUID) return unavailable(offline);
    loading = true;
    $("#bayError").hidden = true;
    reconnecting(true);
    let code;
    try {
      code = await channelCode();
    } catch {
      return unavailable("Ortak lobiye erişilemedi. Yerel önizleme için Kampus.command dosyasını aç.");
    } finally {
      loading = false;
    }
    if (harbor.hidden) return;
    fleet = openFleet(code, {
      move(id, coords) {
        const b = boats.find(item => item.id === id);
        if (b && !b.passenger) {
          Object.assign(b, coords);
          for (const rider of boats) if (rider.driver === id) Object.assign(rider, coords);
        }
      },
      denied() {
        clearSeatRequest();
        hint("Yaklaş ve boş koltuğu olan aracın durmasını bekle.");
      },
      horn(id) {
        if (id === me || muted.has(id) || harbor.hidden || document.hidden) return;
        const driver = boats.find(b => b.id === id);
        const p = game.position();
        if (!driver?.vehicle || driver.passenger || p.room) return;
        const distance = Math.hypot(p.x - driver.x, p.z - driver.z);
        const near = nearness(distance);
        if (near) hornOn(id, driver.vehicle, near);
      },
      hush: hornOff,
      hello() {
        const info = activity();
        lastStatus = JSON.stringify(info);
        return { type: "hello", ...mine(), ...info };
      },
      view, message,
      waiting() {
        clearSeatRequest();
        const self = mine();
        live = false;
        boats = [self.passenger ? { id:me, ...spawn, x:self.x, z:self.z, yaw:self.yaw, ...activity() } : self];
        draw();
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
        clearSeatRequest();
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
      const {name, minutes, stage, level} = classroom(course, index);
      const next = stages[level+1];
      const row = make("button");
      const active = courseKey(name) === courseKey(app.subject());
      row.setAttribute("aria-current", String(active));
      row.style.setProperty("--stage", "#" + stage.light.toString(16).padStart(6,"0"));
      const icon = make("i",number(index+2));
      const label = make("strong", name);
      const details = make("span", stage.name);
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
  const keys = [...$("#controls").children].map(item => item.cloneNode(true));
  $("#shortcuts div").prepend(...keys);
  setupContribution(() => {
    clear();
    game.resetInput();
    water.focus();
    return { ...game.position(), cameraYaw: game.cameraYaw() };
  });
  $("#dockSettings").onclick = $("#campusSettings").onclick = () => {
    clear();
    game.resetInput();
    water.focus();
    $("#campusOptions").showModal();
  };
  $("#crewToggle").onclick = () => {
    const open = $("#dock").hidden;
    clear();
    panel(open);
  };
  $("#reactions").onclick = () => reactions($("#signals").hidden);
  $("#ready").onclick = () => {
    if (!game.position().room || !live || !app.canStart()) return;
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
    clear();
    reconnecting(true);
    $("#dockRetry").hidden = false;
    $("#headcount").textContent = "Çevrimdışı";
    $("#writeBay input").placeholder = "Sohbet çevrimdışı";
    water.focus();
  };
  $("#signals").onclick = event => {
    if (event.target.matches("button")) {
      if (event.target.textContent === "👋") game.greet();
      else if (!say(event.target.textContent) && !live) hint("Tepki göndermek için kampüse bağlan.");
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
    if (!game.position().room || b.mode !== "focus" || b.until <= Date.now()) {
      say(nameOf(b.id) + ", selam! 👋");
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
    harbor.classList.remove("arriving");
    $(".scene").hidden = false;
    app.updateTitle();
    history.replaceState(null, "", "#sayac");
    if (!boarding) clearTimeout(interval);
    if (fleet && !live && !chat.children.length) fleet.leave();
  }

  const outfit = $("#outfit");
  function nameOutfit() {
    $("#outfitName").textContent = outfit.selectedOptions[0].text;
  }
  function changeOutfit(step) {
    outfit.selectedIndex = (outfit.selectedIndex + step + outfit.length) % outfit.length;
    outfit.dispatchEvent(new Event("change"));
    game.wave(me);
  }
  outfit.addEventListener("change", nameOutfit);
  $("#previousOutfit").onclick = () => changeOutfit(-1);
  $("#nextOutfit").onclick = () => changeOutfit(1);
  $("#enterCampus").onclick = enterCampus;
  $("#focusOnly").onclick = timer;

  const title = $("#title");
  function setTitle(open) {
    harbor.classList.toggle("titled", open);
    title.classList.remove("leaving");
    title.hidden = !open;
    game.setTitle(open);
    if (open) nameOutfit();
  }
  // The lobby connection starts here so that visitors on the title screen stay private.
  function enterCampus() {
    if (title.hidden || title.matches(".leaving")) return;
    title.classList.add("leaving");
    game.leaveTitle(() => {
      setTitle(false);
      harbor.classList.add("arriving");
      water.focus({preventScroll:true});
      join();
    });
  }

  function show(withTitle = false) {
    if (!harbor.hidden) return enterCampus();
    history.replaceState(null, "", location.pathname + location.search);
    $(".scene").hidden = true;
    app.updateTitle();
    harbor.hidden = false;
    if (!fleet) preview();
    setTitle(withTitle);
    if (!game.start()) {
      timer();
      app.notice("Kampüs için WebGL 2 gerekiyor. Sayacı kullanabilirsin.");
      return;
    }
    if (!withTitle) {
      water.focus({preventScroll:true});
      if (!fleet) join();
    }
    updateTime();
    $("#crew").scrollTop = 0;
    chat.scrollTop = chat.scrollHeight;
  }
  $("#returnTimer").onclick = timer;
  $("#coveOpen").onclick = $("#visitBay").onclick = () => show();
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
