import { renderer, clamp, TAU } from "./world.js";
import { cafeSeats, inMarket } from "./olbia.js";
import { driveStep, vehicles } from "./vehicles.js";
import {
  canDrive,
  campus,
  ground,
  slide,
  cameraGap,
  guides as locals,
  byPond,
  castDirection,
  nearestStop
} from "./campus.js";
import { students, colors } from "./students.js";
import { interior, desks } from "./interior.js";
import { aisleTilt, seats, standingPoint } from "./faculty.js";
import { stars, inReach, spawn, names } from "./fleet.js";
import { classroom, doors, number, chairs, indoors, trial, advanceTrial, stages } from "./classrooms.js";
import { drawRadar } from "./campus-map.js";
import { courseKey } from "./timer.js";

const $ = (selector) => document.querySelector(selector);
const { sin, cos, hypot, atan2, PI } = Math;
const toward = (x, y, f) => x + (y - x) * f;
const turn = (a, b, f) => a + atan2(sin(b - a), cos(b - a)) * f;
const mappings = {
  KeyW: "up",
  ArrowUp: "up",
  KeyA: "left",
  ArrowLeft: "left",
  KeyS: "down",
  ArrowDown: "down",
  KeyD: "right",
  ArrowRight: "right",
  ShiftLeft: "fast",
  ShiftRight: "fast"
};
const round = (x) => Math.round(x * 100) / 100;

// Keep footfalls tied to displacement, including for interpolated peers.
function gait(p, distance, dt) {
  const speed = distance / dt;
  const blend = 1 - Math.exp(-dt * 14);
  p.run = toward(p.run, clamp(speed / 2.8, 0, 1), blend);
  p.sprint = toward(p.sprint, clamp((speed - 3.5) / 3.5, 0, 1), blend);
  p.step = (p.step + distance * PI / (1.03 + p.sprint * 0.69)) % TAU;
}

export function walkStep(p, dt, dx, dz, angle, fast) {
  const strength = hypot(dx, dz);
  const speed = (fast ? 7 : 3.5) / Math.max(1, strength);
  const x = (dx * cos(angle) + dz * sin(angle)) * speed;
  const z = (dz * cos(angle) - dx * sin(angle)) * speed;
  const rate = p.jump > 0 ? 4 : !strength ? 23 : x * p.vx + z * p.vz < 0 ? 21 : 13;
  const accel = 1 - Math.exp(-dt * rate);
  p.vx = toward(p.vx, x, accel);
  p.vz = toward(p.vz, z, accel);
  if (hypot(p.vx, p.vz) < 0.015) p.vx = p.vz = 0;
  const mx = p.vx * dt, mz = p.vz * dt;
  let u = p.x, v = p.z;
  if (mx || mz) {
    [u, v] = p.room ? indoors(p, mx, mz) : slide(p.x, p.z, mx, mz);
    // A blocked diagonal can still move along the clear side of a trunk or wall.
    if (!p.room && mx && mz && u === p.x && v === p.z) {
      [u, v] = slide(p.x, p.z, mx, 0);
      if (u === p.x && v === p.z) [u, v] = slide(p.x, p.z, 0, mz);
    }
  }
  const distance = hypot(u - p.x, v - p.z);
  const heading = distance > 0.001 ? atan2(u - p.x, v - p.z) : atan2(x, z);
  if (strength) p.yaw = turn(p.yaw, heading, 1 - Math.exp(-dt * 17)) % TAU;
  gait(p, distance, dt);
  p.x = u;
  p.z = v;
  const floor = p.room ? 1.02 : ground(u, v);
  p.y = toward(p.y, floor, 1 - Math.exp(-(floor > 1.03 ? 32 : 14) * dt));
  p.landing *= Math.exp(-dt * 14);
  if (p.jump || p.vy) {
    p.jump = Math.max(0, p.jump + (p.vy - 8 * dt) * dt);
    p.vy -= 16 * dt;
    if (!p.jump) {
      p.vy = 0;
      p.landing = 1;
    }
  }
}

export function createGame(events) {
  const canvas = $("#water");
  const radar = $("#radar").getContext("2d");
  const keys = new Set(),
    taps = new Set(),
    players = new Map();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let r,
    world,
    models,
    interiorDraw,
    rides,
    active = false,
    frame,
    previous = 0,
    elapsed = 0,
    me;
  let courses,
    rooms = [],
    run,
    currentStop,
    nextStopCheck = 0;
  const banner = $("#region");
  const graphics = $("#graphics");
  const graphicsKey = "akdenizos-odak-graphics";
  try {
    const mode = localStorage.getItem(graphicsKey);
    if (mode === "high" || mode === "low") graphics.value = mode;
  } catch { /* Storage can be unavailable in private browsing. */ }
  function quality(light) {
    r?.setLightweight(light);
    $("#cove").classList.toggle("lightweight", light);
  }
  graphics.onchange = () => {
    quality(graphics.value === "low");
    try {
      localStorage.setItem(graphicsKey, graphics.value);
    } catch { /* Keep the selected mode in memory. */ }
  };
  const feet = (x, z, room = 0) => (room ? 1.02 : ground(x, z));
  function character(id, coords) {
    return {
      id,
      room: 0,
      vehicle: 0,
      speed: 0,
      travel: 0,
      steer: 0,
      dive: 0,
      braking: false,
      vx: 0, vz: 0, vy: 0,
      landing: 0, sprint: 0,
      ...coords,
      y: feet(coords.x, coords.z, coords.room),
      step: 0,
      run: 0,
      waveUntil: 0
    };
  }
  function refresh() {
    if (courses === events.courses()) return;
    courses = events.courses();
    rooms = courses.map(classroom);
  }
  let player = character(0, spawn);
  let biteAt = 0,
    fishCount = 0;
  let jumpBuffer = 0,
    brakeTime = 0,
    angle = 0,
    pitch = 0.21,
    zoom = 6,
    camY = player.y;
  let tiltNow = 0.21,
    arm = 7;
  let look,
    stick,
    horizontal = 0,
    vertical = 0,
    near,
    seatView,
    dialogue,
    catchAt = 0,
    lastMove = 0,
    lastPacket;
  const guides = locals.map((g, i) => {
    const tag = document.createElement("button");
    tag.className = "guide";
    tag.textContent = g.name;
    tag.title = "Konuş";
    $("#sails").append(tag);
    const npc = { ...character(8 + i, { ...g, jump: 0 }), tag, index: 0 };
    tag.onclick = () => talk(npc);
    return npc;
  });
  function resetInput() {
    keys.clear();
    taps.clear();
    jumpBuffer = brakeTime = 0;
    player.speed = player.dive = player.steer = 0;
    player.braking = player.reversing = false;
    toggleGarage(false);
    look = stick = null;
    horizontal = vertical = player.vx = player.vz = 0;
    $("#stick i").style.transform = "";
  }
  function moveTo(room, x, z, direction = 0) {
    resetInput();
    run = near = seatView = null;
    if (room) {
      for (const offset of [0, -1.1, 1.1, -2.2, 2.2, -3.3, 3.3]) {
        if (room > 1 && Math.abs(offset) > 1.15) continue;
        if (
          ![...players.values()].some(
            (p) => p !== player && p.room === room && hypot(p.x - x - offset, p.z - z) < 1
          )
        ) {
          x += offset;
          break;
        }
      }
    }
    Object.assign(player, {
      room,
      x,
      z,
      vehicle: 0,
      speed: 0,
      steer: 0,
      yaw: direction + PI,
      seat: null,
      rod: 0,
      jump: 0,
      run: 0,
      y: feet(x, z, room)
    });
    player.vy = player.landing = player.sprint = dialogue = nextStopCheck = 0;
    angle = direction;
    camY = player.y;
    tiltNow = pitch = room ? 0.27 : 0.21;
    arm = zoom = room ? 4.7 : 6;
    lastPacket = null;
    events.hint("");
    canvas.focus({ preventScroll: true });
  }
  function enter(room) {
    refresh();
    if (room === 0) return moveTo(0, 0, -19.5, PI);
    if (room === 1) {
      const door = doors[player.room - 2];
      return moveTo(1, 0, door?.z ?? 1);
    }
    events.choose(rooms[room - 2]?.name || "");
    moveTo(room, 0, 5.45);
  }
  function visit(name) {
    if (!name) return moveTo(0, spawn.x, spawn.z);
    events.choose(name);
    refresh();
    const target = rooms.find((c) => courseKey(c.name) === courseKey(name));
    moveTo(target.room, 0, 5.45);
  }
  function travel(stop) {
    const { x, z, angle } = stop.spot;
    moveTo(0, x, z, angle);
    if (stop.spot.gap || stop.name.startsWith("Teknokent") || stop.name.startsWith("Yakut")) {
      pitch = tiltNow = stop.spot.gap > 22 ? -0.135 : -0.055;
      zoom = arm = 6.8;
    }
    events.hint(stop.name, 1800);
  }
  $("#leaveRoom").onclick = () => enter(player.room === 1 ? 0 : 1);
  function stop() {
    if (run) {
      run = null;
      center();
    }
    banner.hidden = true;
    if (player.rod) {
      player.rod = 0;
      events.move({ ...lastPacket, rod: 0 });
    }
    active = false;
    cancelAnimationFrame(frame);
    previous = 0;
    resetInput();
    $("#prompt").hidden = true;
  }
  function start() {
    if (active) return;
    if (!r) {
      r = renderer(canvas);
      if (!r) return false;
      quality(graphics.value === "low");
      world = campus(r);
      models = students(r);
      rides = vehicles(r);
      interiorDraw = interior(r);
    }
    refresh();
    active = true;
    frame = requestAnimationFrame(loop);
    return true;
  }
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    stop();
    r = null;
    events.hint("Grafik bağlantısı kesildi. Sayaç çalışmaya devam ediyor.", 0);
  });
  canvas.addEventListener("webglcontextrestored", () => {
    if (!$("#cove").hidden) {
      start();
      events.hint("");
    }
  });
  function roster(boats, self, reset = false) {
    me = self;
    for (const id of players.keys()) if (!boats.some((b) => b.id === id)) players.delete(id);
    for (const b of boats) {
      if (b.id === me) {
        if (reset || !players.has(me) || player.id !== me) {
          // A connection may finish while the player is already exploring.
          const exploring = player.room || hypot(player.x - spawn.x, player.z - spawn.z) > 0.4;
          player = character(
            me,
            exploring ? { ...b, x: player.x, z: player.z, yaw: player.yaw, room: player.room } : b
          );
          player.seat = seatAt(player);
          camY = player.y;
          lastPacket = null;
        }
        players.set(me, player);
      } else if (!players.has(b.id) || players.get(b.id) === player) players.set(b.id, character(b.id, b));
      players.get(b.id).target = b;
    }
  }
  function wave(id) {
    const p = players.get(id);
    if (p) p.waveUntil = elapsed + 1.65;
  }
  function talk(npc) {
    if (hypot(npc.x - player.x, npc.z - player.z) > 3.5)
      return events.hint(npc.name + " ile konuşmak için yanına git.");
    npc.waveUntil = elapsed + 1;
    dialogue = elapsed + 4;
    events.hint(npc.name + " · " + npc.lines[npc.index++ % npc.lines.length], 4000);
  }
  function fish() {
    if (player.rod === 3) return;
    if (player.rod === 1) {
      player.rod = 0;
      events.hint("Erken çektin. Şamandıra batana kadar bekle.");
    } else if (player.rod === 2) {
      player.rod = 3;
      player.caught = elapsed;
      fishCount++;
      const kind = ["Çipura", "Levrek", "Barbun", "Kefal", "Altın orfoz"][Math.floor(Math.random() ** 1.4 * 5)];
      events.tone(490, 1190, 0.35);
      events.hint(kind + " yakaladın! · Toplam " + fishCount + " balık");
    } else {
      biteAt = elapsed + 1.6 + Math.random() * 2.8;
      player.yaw = castDirection(player.x, player.z);
      player.rod = 1;
      events.tone(500, 105, 0.25);
      events.hint("Şamandıra batınca çek. Hareket edersen olta toplanır.");
    }
  }
  function updateRod() {
    if (player.rod === 3) {
      if (elapsed - player.caught > 2.2) player.rod = 0;
    } else if (player.rod) {
      if (player.run > 0.25 || !byPond(player.x, player.z)) {
        player.rod = 0;
        events.hint("Oltayı topladın.", 1200);
      } else if (elapsed > biteAt + 1.12) {
        player.rod = 0;
        events.hint("Balık kaçtı. Tekrar deneyebilirsin.");
      } else if (player.rod === 1 && elapsed >= biteAt) {
        player.rod = 2;
        events.tone(880, 1400, 0.14);
      }
    }
  }
  function updateTrial() {
    const result = advanceTrial(run, player, elapsed);
    if (!result) return;
    if (result === "gate") return events.tone(590, 880 + 80 * run.step, 0.18);
    const { course, now } = run;
    run = null;
    center();
    if (result === "won") {
      const seconds = Math.round((elapsed - now) * 10) / 10;
      events.record(course.name, course.level, seconds);
      events.tone(660, 1320, 0.42);
      events.hint("Yıldız turu tamamlandı · " + seconds + " sn");
    } else events.hint("Süren doldu. Yeniden deneyebilirsin.");
  }
  // The middle of a bench is outside the walkable area. Its coordinates also identify the seat to peers.
  function seatAt(p) {
    if (p.room) return p.room > 1 && chairs.find((s) => Math.abs(p.x - s.x) < 0.01 && Math.abs(p.z - s.z) < 0.01);
    if (inMarket(p.x, p.z)) return cafeSeats.find((s) => hypot(p.x - s.x, p.z - s.z) < 0.01);
    if (Math.abs(p.x) < 7 || p.z < -15 || p.z > -1) return;
    return seats.find((s) => Math.abs(p.x - s.x) < 0.01 && Math.abs(p.z - s.z) < 0.01);
  }
  function nearestSeat() {
    const cafe = inMarket(player.x, player.z);
    if (
      run ||
      player.jump ||
      player.room === 1 ||
      (!cafe && !player.room && (Math.abs(player.x) < 6 || player.z < -16 || player.z > 0))
    )
      return;
    let closest,
      best = 1.92;
    for (const seat of player.room ? chairs : cafe ? cafeSeats : seats) {
      const dx = player.x - seat.x,
        dz = player.z - seat.z;
      const distance = hypot(dx, dz);
      if (distance >= best) continue;
      if (player.room || cafe) {
        if (distance > 1.57) continue;
      } else if (seat.table) {
        if (distance > 1.58 || dz * cos(seat.yaw) > 0.45) continue;
      } else if (dx * sin(seat.yaw) + dz * cos(seat.yaw) < 0.15) continue;
      let taken = false;
      for (const p of players.values())
        if (p !== player && p.room === player.room && p.seat === seat) taken = true;
      if (!taken) {
        closest = seat;
        best = distance;
      }
    }
    return closest;
  }
  function stand() {
    [player.x, player.z] = player.room ? [player.x, player.seat.table.z + 1.6] : standingPoint(player.seat);
    player.seat = null;
  }
  function action() {
    const { room, x, z, rod } = player;
    if (player.vehicle) return ["Araçtan in", () => ride(0)];
    if (run)
      return [
        "Turu bırak",
        () => {
          run = null;
          center();
        }
      ];
    if (player.seat) return ["Ayağa kalk", stand];
    if (!room && Math.abs(x) < 3.7 && z < -18.6 && z > -23) return ["Fakülteye gir", () => enter(1)];
    if (room === 1) {
      if (z > 2 && Math.abs(x) < 2) return ["Avluya çık", () => enter(0)];
      const door = doors.find((d) => hypot(x - d.x, z - d.z) < 2.65);
      if (door)
        return [
          number(door.room) + " · " + (rooms[door.room - 2]?.name || "Dersliğe gir"),
          () => enter(door.room)
        ];
    }
    if (room > 1 && z > 6.2 && Math.abs(x) < 2) return ["Koridora çık", () => enter(1)];
    const seat = nearestSeat();
    if (seat)
      return [
        room ? "Sıraya otur" : seat.table ? "Masaya otur" : "Banka otur",
        () => {
          resetInput();
          player.jump = player.vy = player.landing = 0;
          const { x, z, yaw, table } = seat;
          Object.assign(player, { x, z, yaw, seat, run: 0 });
          seatView = room
            ? 0
            : inMarket(x, z)
              ? yaw + PI + 0.55
              : table
                ? (table.x < -13 ? 1 : -1) * (PI / 2 + 0.44 * cos(yaw))
                : yaw * 0.67;
        }
      ];
    if (rod || (!room && byPond(x, z) && player.run < 0.2))
      return [["Olta at", "Bekle…", "Şimdi çek!", ""][rod], fish];
    if (near)
      return [
        near.tag
          ? near.name + " ile konuş"
          : near.study
            ? names[near.id] + " ile çalış"
            : "Selam ver · " + names[near.id],
        () => (near.tag ? talk(near) : events.interact(near.id))
      ];
    if (room > 1) {
      const course = rooms[room - 2];
      if (!course) return ["Ders seç", events.openRooms];
      if (Math.abs(x) < 1.9)
        return [
          "Yıldız turu",
          () => {
            moveTo(room, 0, 5.9);
            zoom = arm = 15;
            pitch = tiltNow = 1.34;
            run = trial(course, elapsed);
          }
        ];
    }
    return ["", events.greet];
  }
  function interact() {
    action()[1]();
  }
  function jump() {
    if (player.vehicle) return;
    if (player.seat) stand();
    jumpBuffer = 0.13;
  }
  function brake() {
    keys.add("brake");
    brakeTime = 0.1;
  }
  function gameKey(e) {
    if (!active || document.querySelector("dialog[open]") || e.ctrlKey || e.altKey || e.metaKey) return;
    if (!$("#atlas").hidden) {
      if (e.key === "Escape" || (e.code === "KeyM" && !e.repeat && !document.activeElement.matches("input"))) {
        e.preventDefault();
        $("#closeAtlas").click();
      }
      return;
    }
    if (e.defaultPrevented) return;
    if (document.activeElement.matches("input,textarea,select")) {
      if (e.key === "Escape") {
        e.preventDefault();
        canvas.focus();
      }
      return;
    }
    if (e.code === "KeyV" && !e.repeat && !player.room) {
      toggleGarage(garage.hidden);
      e.preventDefault();
      return;
    }
    if (!player.room && /^Digit[0-3]$/.test(e.code) && !e.repeat) {
      ride(Number(e.code.at(-1)));
      e.preventDefault();
      return;
    }
    if (e.key === "Escape") {
      if (!garage.hidden) return toggleGarage(false);
      events.escape();
      return;
    }
    if (document.activeElement.matches("button:focus-visible") && ["Enter", "Space"].includes(e.code)) return;
    const key = mappings[e.code];
    if (key) {
      e.preventDefault();
      if (!keys.has(key)) {
        keys.add(key);
        // Preserve short taps without advancing physics from keyboard events.
        if (key !== "fast") taps.add(key);
      }
      return;
    }
    if (e.repeat) return;
    switch (e.code) {
      case "Enter":
        events.chat();
        break;
      case "KeyM":
        $("#atlasOpen").click();
        break;
      case "KeyE":
        interact();
        break;
      case "KeyQ":
        events.greet();
        break;
      case "Space":
        if (player.vehicle) brake();
        else jump();
        break;
      case "KeyR":
        $("#ready").click();
        break;
      case "KeyF":
        center();
        break;
      default:
        return;
    }
    e.preventDefault();
  }
  function center() {
    if (run) return;
    seatView = null;
    angle = player.vehicle ? player.yaw - PI : 0;
    pitch = player.room ? 0.27 : 0.21;
    zoom = player.room ? 4.7 : 6;
    canvas.focus();
  }
  window.addEventListener("keydown", gameKey);
  window.addEventListener("keyup", (e) => keys.delete(e.code === "Space" ? "brake" : mappings[e.code]));
  window.addEventListener("blur", resetInput);
  document.addEventListener("visibilitychange", () => {
    resetInput();
    previous = 0;
  });
  $("#writeBay input").addEventListener("focus", resetInput);
  const jumpButton = $("#jump");
  jumpButton.onclick = jump;
  jumpButton.onpointerdown = (e) => {
    if (!player.vehicle) return;
    jumpButton.setPointerCapture(e.pointerId);
    brake();
  };
  jumpButton.onlostpointercapture = () => keys.delete("brake");
  $("#prompt").onclick = interact;
  $("#chartMap").onclick = center;
  canvas.onpointerdown = (e) => {
    if (look || run) return;
    canvas.focus();
    toggleGarage(false);
    events.clear();
    look = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (look?.id !== e.pointerId) return;
    seatView = null;
    angle -= (e.clientX - look.x) * 0.006;
    pitch = clamp(pitch + (e.clientY - look.y) * 0.004, 0.04, 1.13);
    look.x = e.clientX;
    look.y = e.clientY;
  };
  canvas.onlostpointercapture = () => (look = null);
  canvas.onwheel = (e) => {
    if (e.ctrlKey || run) return;
    zoom = clamp(zoom + e.deltaY * 0.012, 4, 12);
    e.preventDefault();
  };
  const pad = $("#stick");
  pad.onpointerdown = (e) => {
    pad.setPointerCapture(e.pointerId);
    stick = e.pointerId;
    pad.onpointermove(e);
  };
  pad.onpointermove = (e) => {
    if (stick !== e.pointerId) return;
    const rect = pad.getBoundingClientRect();
    const x = (e.clientX - rect.left - rect.width / 2) / 35;
    const y = (e.clientY - rect.top - rect.height / 2) / 35;
    const d = hypot(x, y);
    const scale = d > 0.1 ? Math.min(1, (d - 0.1) / 0.9) / d : 0;
    horizontal = x * scale;
    vertical = y * scale;
    $("#stick i").style.transform = "translate(" + horizontal * 35 + "px," + vertical * 35 + "px)";
  };
  pad.onlostpointercapture = () => {
    stick = null;
    horizontal = vertical = 0;
    $("#stick i").style.transform = "";
  };

  const garage = $("#garage"),
    rideButton = $("#ride");
  const labels = ["Yürü", "Scooter", "Motosiklet", "Otomobil"];
  function toggleGarage(open) {
    garage.hidden = !open;
    rideButton.setAttribute("aria-expanded", String(open));
    if (open)
      for (const button of garage.children)
        button.setAttribute("aria-pressed", String(+button.dataset.ride === player.vehicle));
  }
  rideButton.onclick = () => toggleGarage(garage.hidden);
  for (const button of garage.children) button.onclick = () => ride(+button.dataset.ride);
  function ride(vehicle) {
    resetInput();
    canvas.focus({ preventScroll: true });
    if (player.room) return;
    const leaving = vehicle && !player.vehicle && hypot(player.x, player.z - 12) < 3 && cos(angle) > 0.7;
    const yaw = leaving ? 0 : atan2(-sin(angle), -cos(angle));
    if (vehicle && (player.seat || player.jump || !canDrive(player.x, player.z, yaw, vehicle))) {
      return events.hint("Araca binmek için düz ve açık bir alana geç.");
    }
    if (leaving) angle = PI;
    Object.assign(player, { vehicle, yaw, speed: 0, steer: 0, travel: 0, run: 0, rod: 0 });
    pitch = vehicle ? 0.29 : 0.21;
    if (vehicle)
      events.hint(
        labels[vehicle] +
          (matchMedia("(pointer:coarse)").matches
            ? " · Kumandayla sür, ■ ile frenle"
            : " · W/S ileri ve geri · A/D yön · Boşluk fren"),
        2800
      );
    else events.hint("");
  }
  function drive(dt, dx, dz) {
    const p = player;
    const braking = keys.has("brake") || brakeTime > 0;
    brakeTime = Math.max(0, brakeTime - dt);
    const hit = driveStep(p, dt, -clamp(dz, -1, 1), -clamp(dx, -1, 1), braking, canDrive);
    if (hit && Math.abs(hit.x) < 18 && hit.z < -4 && hit.z > -32) return ride(0);
    if (!look && Math.abs(p.speed) > 0.1) {
      const lead = reduced.matches ? 0 : clamp(p.speed * 0.012, -0.08, 0.16) * p.steer;
      angle = turn(angle, p.yaw - PI + lead, 1 - Math.exp(-dt * 8));
    }
  }
  function advance(dt) {
    const p = player;
    const down = key => keys.has(key) || taps.has(key);
    const dx = horizontal + down("right") - down("left");
    const dz = vertical + down("down") - down("up");
    taps.clear();
    const strength = hypot(dx, dz);
    if (p.seat) {
      if (strength < 0.06) return;
      stand();
    }
    const fast = keys.has("fast") || (stick != null && strength > 0.91);
    // Bound travel between collision checks even on a slow frame.
    const steps = Math.ceil(dt * (p.vehicle ? 90 : 60));
    const step = dt / steps;
    for (let i = 0; i < steps; i++) {
      if (p.vehicle) {
        drive(step, dx, dz);
        if (!p.vehicle) break;
      } else {
        if (jumpBuffer > 0 && !p.jump) {
          p.vy = 6.2;
          jumpBuffer = 0;
          events.tone(195, 333, 0.16);
        }
        jumpBuffer = Math.max(0, jumpBuffer - step);
        walkStep(p, step, dx, dz, angle, fast);
      }
    }
  }
  function transmit(now) {
    const p = player;
    const coords = {
      x: round(p.x),
      z: round(p.z),
      yaw: round(p.yaw),
      jump: round(p.jump),
      rod: p.rod,
      room: p.room,
      vehicle: p.vehicle,
      braking: p.braking
    };
    if (now - lastMove >= 86 && (!lastPacket || Object.keys(coords).some((k) => coords[k] !== lastPacket[k]))) {
      lastMove = now;
      lastPacket = coords;
      events.move(coords);
    }
    // Check the position shared with the coordinator, even when the render loop is faster.
    if (now > catchAt && lastPacket && inReach(lastPacket, events.score())) {
      catchAt = now + 100;
      events.collect();
    }
  }
  function camera(dt) {
    if (player.seat && seatView != null)
      angle = turn(angle, seatView, reduced.matches ? 1 : 1 - Math.exp(-dt * 7));
    camY = toward(camY, player.y, 1 - Math.exp(-dt * 9));
    const approach =
      player.vehicle || player.room || player.seat
        ? 0
        : clamp((23 - player.z) / 9, 0, 1) *
          clamp((player.z + 16) / 6, 0, 1) *
          clamp((12 - Math.abs(player.x)) / 5, 0, 1) *
          clamp((cos(angle) - 0.5) * 2, 0, 1);
    const lift = approach * Math.min(1.03, zoom * 0.143);
    const atTable = player.seat?.table;
    const target = [player.x, camY + (atTable ? 1.26 : 1.58) + lift + 0.21 * player.jump, player.z];
    const wide = approach * clamp((6 - player.z) / 11, 0, 1);
    let tilt =
      (atTable && seatView != null ? 0.67 : pitch) - approach * (0.38 + clamp((12 - player.z) * 0.013, 0, 0.23));
    const parking = player.vehicle === 3 && player.reversing && !look && !reduced.matches;
    if (parking) tilt = Math.max(tilt, 0.73);
    const length = atTable ? zoom * 0.79 : parking ? Math.max(zoom, 11) :
      zoom + (player.vehicle ? 1.4 + Math.abs(player.speed) * 0.12 : 0);
    arm = toward(arm, length, 1 - Math.exp(-dt * 4));
    let obstruction = -PI / 2,
      reach = arm;
    if (!player.room) {
      const gap = cameraGap(player.x, player.z, sin(angle), cos(angle));
      if (gap < arm + 0.24) {
        // Shorten the boom in the canteen aisle before pitching the camera overhead.
        reach = Math.min(arm, Math.max(4.2, (gap - 0.21) * 1.15));
        obstruction = Math.acos(clamp((gap - 0.21) / reach, 0, 1));
      }
      obstruction = Math.max(obstruction, aisleTilt(player.x, player.z, sin(angle), cos(angle), target[1], reach));
      tilt = Math.max(tilt, obstruction);
    }
    if (player.rod) tilt = Math.max(0.36, tilt);
    tiltNow = toward(tiltNow, tilt, 1 - Math.exp(-dt * 7));
    // The low approach angle must leave room above the plaza even at full zoom.
    const floorAngle = Math.asin(clamp((1.48 - target[1]) / reach, -1, 0));
    const t = Math.max(tiltNow, obstruction, floorAngle);
    // Keep a view down the aisle even when the camera is pinned against a wall.
    const ahead = reach * clamp((obstruction - 0.78) * 0.28, 0, 0.21);
    r.camera(
      [
        player.x + reach * cos(t) * sin(angle) + (player.rod ? 1.15 * cos(angle) : 0),
        target[1] + reach * sin(t),
        player.z + reach * cos(t) * cos(angle) - (player.rod ? 1.15 * sin(angle) : 0)
      ],
      target,
      wide,
      atTable && seatView != null
        ? [atTable.x, target[1], atTable.z]
        : [target[0] - ahead * sin(angle), target[1], target[2] - ahead * cos(angle)]
    );
  }
  // Avoid repeating attribute mutations on every animation frame.
  function setHidden(el, hidden) {
    if (el.hidden !== hidden) el.hidden = hidden;
  }
  function pin(p, el) {
    if (!el) return;
    const [cx, , cz] = r.eye();
    const behindWall = !p.room && p !== player && cameraGap(cx, cz, p.x - cx, p.z - cz) < 1;
    if (
      (p === player && (run || (!p.room && currentStop && hypot(p.x, p.z) > 35 && players.size === 1))) ||
      behindWall
    ) {
      setHidden(el, true);
      return;
    }
    const pt = r.project(p.x, p.y + p.jump + (p.seat ? 1.58 : [1.96, 2.07, 1.91, 1.64][p.vehicle]), p.z);
    setHidden(el, !pt || pt.depth > 25 || pt.y < 0);
    if (!el.hidden) {
      el.style.transform =
        "translate3d(" + Math.round(pt.x) + "px," + Math.round(pt.y) + "px,0) translate(-50%,-100%)";
      el.style.zIndex = String(30 - Math.round(pt.depth));
    }
  }
  function drawActors(dt) {
    let distance = 3.5;
    near = null;
    const now = Date.now();
    for (const p of [...players.values(), ...guides]) {
      const b = p.target;
      if (p !== player) {
        if (b && (p.room !== b.room || hypot(p.x - b.x, p.z - b.z) > 10))
          Object.assign(p, b, { y: feet(b.x, b.z, b.room) });
        if (p.room !== player.room) {
          const tag = p.tag || events.tag(p.id);
          if (tag) setHidden(tag, true);
          continue;
        }
        if (b) {
          p.vehicle = b.vehicle;
          p.braking = b.braking;
          p.seat = p.vehicle ? null : seatAt(b);
          // For simultaneous arrivals both browsers give the same player priority.
          if (p.seat && p.seat === player.seat && p.id < player.id) stand();
          const f = 1 - Math.exp(-dt * 17);
          const x = toward(p.x, b.x, f),
            z = toward(p.z, b.z, f);
          const delta = hypot(x - p.x, z - p.z);
          if (p.vehicle) {
            const ds = (x - p.x) * sin(b.yaw) + (z - p.z) * cos(b.yaw);
            p.travel += ds;
            p.speed = ds / dt;
            p.steer = clamp(sin(b.yaw - p.yaw) * 4, -1, 1);
          }
          p.x = x;
          p.z = z;
          p.y = toward(p.y, feet(x, z, p.room), f);
          p.yaw = turn(p.yaw, b.yaw, f);
          p.jump = toward(p.jump, b.jump, f);
          if (b.rod === 3 && p.rod !== 3) p.caught = elapsed;
          p.rod = b.rod;
          if (!p.vehicle) gait(p, delta, dt);
        }
        const d = hypot(player.x - p.x, player.z - p.z);
        if (p.tag)
          p.yaw = turn(p.yaw, d < 5 ? atan2(player.x - p.x, player.z - p.z) : locals[p.id - 8].yaw, dt * 5);
        if (d < distance) {
          near = p;
          distance = d;
        }
        if (d > 42 || !r.visible(p.x, p.y + 1, p.z, 3)) {
          const tag = p.tag || events.tag(p.id);
          if (tag) setHidden(tag, true);
          continue;
        }
      }
      p.study = !p.vehicle && b?.mode === "focus" && b.until > now && p.run < 0.2;
      p.wave = p.waveUntil > elapsed;
      if (p.vehicle) rides(p, p === player ? canDrive : null);
      models(p, elapsed);
      pin(p, p.tag || events.tag(p.id));
    }
    const prompt = $("#prompt");
    const [label] = action();
    setHidden(prompt, !label || dialogue > elapsed);
    prompt.classList.toggle("bite", player.rod === 2);
    if (prompt.lastElementChild.textContent !== label) prompt.lastElementChild.textContent = label;
  }
  const signs = doors.map(() => {
    const label = document.createElement("span");
    label.className = "roomSign";
    $("#sails").append(label);
    return label;
  });
  function locationInfo() {
    const { room, x, z } = player;
    const course = rooms[room - 2];
    const back = $("#leaveRoom");
    setHidden(back, !room);
    setHidden($("#transport"), !!room);
    $("#cove").classList.toggle("driving", !!player.vehicle);
    const symbol = player.vehicle ? "■" : "↑";
    if (jumpButton.textContent !== symbol) {
      jumpButton.textContent = symbol;
      jumpButton.setAttribute("aria-label", player.vehicle ? "Fren" : "Zıpla");
    }
    const reverse = player.reversing ? "R · " : "";
    const speed = player.vehicle ? reverse + Math.round(Math.abs(player.speed) * 3.6) + " km/sa" : "Araç";
    if (rideButton.children[1].textContent !== speed) rideButton.children[1].textContent = speed;
    const backText = room === 1 ? "← Avlu" : "← Koridor";
    if (back.textContent !== backText) back.textContent = backText;
    for (let i = 0; i < doors.length; i++) {
      const d = doors[i],
        el = signs[i];
      const pt = room === 1 && rooms[i] && r.project(d.x, 3.9, d.z);
      setHidden(el, !pt || pt.depth > 16);
      if (!el.hidden) {
        if (el.textContent !== rooms[i].name) el.textContent = rooms[i].name;
        el.style.transform =
          "translate(" + Math.round(pt.x) + "px," + Math.round(pt.y) + "px) translate(-50%,-100%)";
      }
    }
    let title = "",
      info = "";
    if (run) {
      title = "Yıldız " + run.step + "/" + run.gates.length + " · " + Math.ceil(run.deadline - elapsed) + " sn";
      info = "Parlayan yıldızları sırayla topla";
    } else if (room > 1) {
      title = course?.name || "Boş derslik";
      const next = course && stages[course.level + 1];
      info =
        "Derslik " +
        number(room) +
        (course
          ? " · " +
            course.stage.name +
            " · " +
            course.minutes +
            " dk" +
            (next ? " · Sonraki seviye " + next.minutes + " dk" : "")
          : " · M ile ders seç");
    } else if (room === 1) {
      title = "Mühendislik Fakültesi";
      info = "Kapıya yaklaş ve E ile gir";
    } else if (hypot(x, z) > 35) {
      if (elapsed >= nextStopCheck) {
        const [stop, d] = nearestStop(x, z);
        currentStop = d < 72 ? stop : null;
        nextStopCheck = elapsed + 0.5;
      }
      title = currentStop?.name || "";
    }
    setHidden(banner, !title);
    if (banner.firstElementChild.textContent !== title) banner.firstElementChild.textContent = title;
    if (banner.lastElementChild.textContent !== info) banner.lastElementChild.textContent = info;
  }
  let nextRadar = 0, lastRadar;
  function loop(now) {
    if (!active) return;
    frame = requestAnimationFrame(loop);
    const dt = previous ? clamp((now - previous) / 1000, 0.001, 0.125) : 0.016;
    previous = now;
    elapsed += dt;
    advance(dt);
    updateRod();
    transmit(now);
    if (run) updateTrial();
    camera(dt);
    const ambient = reduced.matches ? 0 : elapsed;
    if (player.room) interiorDraw(player.room, rooms[player.room - 2]?.level);
    else world.outdoor(player);
    drawActors(dt);
    locationInfo();
    const [x, z] = run
      ? run.gates[run.step]
      : player.room
        ? [0, player.room === 1 ? 4 : 8]
        : stars[events.score() % stars.length];
    if ((run || !player.room) && r.visible(x, 1, z, 3)) world.treasure(x, feet(x, z, player.room), z, ambient);
    if (now > nextRadar) {
      nextRadar = now + 66;
      const view = [player.room, player.x, player.z, player.yaw, angle, x, z, !!run];
      for (const p of players.values())
        if (p !== player && p.room === player.room) view.push(p.id, p.x, p.z);
      if (!lastRadar || lastRadar.length !== view.length || view.some((v, i) => v !== lastRadar[i])) {
        drawRadar(radar, player, players, colors, angle, x, z, desks, run);
        lastRadar = view;
      }
      const direction = atan2(x - player.x, player.z - z) + angle;
      $("#needle").style.transform = "rotate(" + direction + "rad)";
      const meters = Math.ceil(hypot(x - player.x, z - player.z)) + " m";
      if ($("#meters").textContent !== meters) $("#meters").textContent = meters;
      const score = player.room
        ? run ? run.step + "/" + run.gates.length : "Çıkış"
        : (events.score() ? ((events.score() - 1) % 5) + 1 : 0) + " / 5";
      if ($("#score").textContent !== score) $("#score").textContent = score;
    }
    r.paint(ambient);
  }
  function locationCourse() {
    return rooms[player.room - 2]?.name;
  }
  return {
    start,
    stop,
    roster,
    wave,
    refresh,
    visit,
    travel,
    enter,
    position: () => player,
    resetInput,
    locationCourse
  };
}
