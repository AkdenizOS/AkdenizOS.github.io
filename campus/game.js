import { renderer, clamp, TAU } from "./world.js";
import { wearing } from "./appearance.js";
import { setupExploration, skyLight } from "./explore.js";
import { titleTour } from "./title.js";
import { airborne, altitude, flightEffects, flightGear, flightPose, flightStep, takeOff } from "./flight.js";
import { setupMapOverlay } from "./campus-map.js";
import { cafeSeats, inMarket } from "./olbia.js";
import { driveStep, rigs, vehicles } from "./vehicles.js";
import { busNetwork } from "./bus.js";
import {
  canDrive,
  campus,
  footing,
  ground,
  slide,
  cameraGap,
  courtyardRoutes,
  studentGreeting,
  walkingRoutes,
  byPond,
  castDirection,
  nearestStop
} from "./campus.js";
import { colors, npcOutfits, students } from "./students.js";
import { interior } from "./interior.js";
import { stairTilt, seats, standingPoint } from "./faculty.js";
import { boardingDistance, passengerSeats, spawn } from "./fleet.js";
import { gameAudio, stopGameAudio, trafficAudio, unlock } from "./audio.js";
import { classroom, doors, number, chairs, indoors, stages } from "./classrooms.js";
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

// Leave room for slow frames but bound physics work after a long stall.
export const frameTime = ms => clamp(ms / 1000, 0.001, 0.25);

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
    [u, v] = p.room ? indoors(p, mx, mz) : slide(p.x, p.z, mx, mz, p.y + p.jump);
    // A blocked diagonal can still move along the clear side of a trunk or wall.
    if (!p.room && mx && mz && u === p.x && v === p.z) {
      [u, v] = slide(p.x, p.z, mx, 0, p.y + p.jump);
      if (u === p.x && v === p.z) [u, v] = slide(p.x, p.z, 0, mz, p.y + p.jump);
    }
  }
  const distance = hypot(u - p.x, v - p.z);
  const heading = distance > 0.001 ? atan2(u - p.x, v - p.z) : atan2(x, z);
  const bend = strength ? sin(heading - p.yaw) * Math.min(1, distance / dt / 5) : 0;
  p.bank = toward(p.bank || 0, bend, 1 - Math.exp(-dt * 12));
  if (strength) p.yaw = turn(p.yaw, heading, 1 - Math.exp(-dt * 17)) % TAU;
  gait(p, distance, dt);
  p.x = u;
  p.z = v;
  const feet = p.y + p.jump;
  const floor = p.room ? 1.02 : footing(u, v, feet);
  // Crossing the edge of a roof changes the surface below, not the height of the body.
  if (Math.abs(floor - p.y) > 1) {
    p.y = floor;
    p.jump = Math.max(0, feet - floor);
  }
  p.y = toward(p.y, floor, 1 - Math.exp(-(floor > 1.03 ? 32 : 14) * dt));
  p.landing *= Math.exp(-dt * 14);
  if (p.jump || p.vy) {
    p.jump = Math.max(0, p.jump + (p.vy - 8 * dt) * dt);
    // The gown slows a long fall.
    p.vy = Math.max(p.vy - 16 * dt, -8);
    if (!p.jump) {
      if (p.flyBlend > 0.3) p.impact = hypot(p.vx, p.vz, p.vy);
      p.vy = 0;
      p.landing = 1;
    }
  }
}

// Two straight walks joined by semicircles, parameterized by distance in metres.
export function followRoute(p, dt, listener, random = Math.random) {
  if (p.walkTime <= 0 && p.pause <= 0) {
    p.pause = 1 + random() * 2;
    p.lookYaw = p.yaw + (random() - 0.5) * PI;
    p.wave = random() < 0.25;
    if (random() < 0.3) p.reverse = !p.reverse;
  }
  if (p.pause > 0) {
    p.pause -= dt;
    const target = p.lookYaw ?? atan2(listener.x - p.x, listener.z - p.z);
    p.yaw = turn(p.yaw, target, 1 - Math.exp(-dt * 7));
    if (p.pause <= 0) {
      p.wave = false;
      p.walkTime = 5 + random() * 10;
    }
    gait(p, 0, dt);
    return;
  }
  const { x, z, length, radius, speed, angle = 0 } = p.route;
  const half = length + PI * radius;
  p.walkTime -= dt;
  p.distance += (p.reverse ? -speed : speed) * dt;
  if (p.distance >= 2 * half) p.distance -= 2 * half;
  if (p.distance < 0) p.distance += 2 * half;
  const outbound = p.distance < half;
  const d = p.distance % half;
  const arc = Math.max(0, d - length) / radius;
  const heading = arc + (outbound ? 0 : PI);
  const side = -radius * cos(heading);
  const along = Math.min(d, length) + radius * sin(arc);
  const forward = outbound ? along : length - along;
  p.x = x + side * cos(angle) + forward * sin(angle);
  p.z = z - side * sin(angle) + forward * cos(angle);
  const yaw = heading + angle + (p.reverse ? PI : 0);
  p.yaw = p.yaw == null ? yaw : turn(p.yaw, yaw, 1 - Math.exp(-dt * 16));
  p.y = p.room ? 1.02 : toward(p.y, ground(p.x, p.z), p.run ? 1 - Math.exp(-dt * 18) : 1);
  gait(p, speed * dt, dt);
}

export function createGame(events) {
  const canvas = $("#water");
  const explore = setupExploration(events, resetInput, canvas);
  let strideZoom = 0, driftX = 0, driftZ = 0, hour = 0, minute = -1;
  const keys = new Set(),
    taps = new Set(),
    players = new Map();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let r,
    world,
    models,
    interiorDraw,
    rides,
    transit,
    aboard,
    alight = false,
    active = false,
    frame,
    previous = 0,
    elapsed = 0,
    me;
  let courses,
    rooms = [],
    currentStop,
    nextStopCheck = 0;
  let titled = false,
    titleBlend = 0,
    controlsTimer;
  const updateMapOverlay = setupMapOverlay(players, events.nameOf);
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
  const elevated = (p) => altitude(p) > 1.5;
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
      flying: false, flyBlend: 0, lean: 0, pace: 0,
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
  let gears,
    effects,
    flown = 0,
    holdTime = 0;
  let jumpBuffer = 0,
    brakeTime = 0,
    angle = 0,
    pitch = 0.21,
    zoom = 6,
    camY = player.y,
    footY = player.y,
    loft = 0;
  let tiltNow = 0.21,
    arm = 7;
  let look,
    stick,
    horizontal = 0,
    vertical = 0,
    near,
    seatView,
    lastMove = 0,
    lastPacket;
  function pedestrian(outfit, route, distance = Math.random() * 2 * (route.length + PI * route.radius)) {
    return character(colors.length + outfit, {
      x: route.x, z: route.z, jump: 0, room: route.room ?? 0, route, distance,
      pause: 0, walkTime: 2 + Math.random() * 10, reverse: Math.random() < 0.5
    });
  }
  const courtyard = courtyardRoutes.map((route, i) => pedestrian(i, route));
  const corridor = [14, 34, 51].map((distance, i) =>
    pedestrian(3 + i, { room: 1, x: 0, z: -26, length: 26, radius: 1.42, speed: 1.35 }, distance)
  );
  const routesNear = walkingRoutes();
  const walkers = new Map();
  const visibleWalkers = [];
  let localWalks = [], lastX = Infinity, lastZ = Infinity;
  function drawWalkers(dt, distance) {
    if (player.room > 1 || altitude(player) > 30) return;
    if (!player.room && hypot(player.x - lastX, player.z - lastZ) > 10) {
      lastX = player.x;
      lastZ = player.z;
      localWalks = routesNear(lastX, lastZ).map(route => {
        if (!walkers.has(route)) walkers.set(route, pedestrian(Math.floor(Math.random() * npcOutfits.length), route));
        return walkers.get(route);
      });
      if (hypot(lastX, lastZ) < 76) localWalks.unshift(...courtyard);
    }
    visibleWalkers.length = 0;
    for (const p of player.room ? corridor : localWalks) {
      followRoute(p, dt, player);
      const dx = p.x - player.x, dz = p.z - player.z;
      const d = hypot(dx, dz, altitude(player));
      if (d >= 42 || !r.visible(p.x, p.y + 1, p.z, 1.2)) continue;
      if (d < distance && (player.room || cameraGap(player.x, player.z, dx, dz) >= 1)) {
        near = p;
        distance = d;
      }
      p.range = d;
      visibleWalkers.push(p);
    }
    const budget = r.lightweight() ? 4 : 8;
    if (visibleWalkers.length > budget) visibleWalkers.sort((a, b) => a.range - b.range);
    for (let i = 0; i < Math.min(visibleWalkers.length, budget); i++) models(visibleWalkers[i], elapsed);
  }
  let chatWalk, honking = false;
  function releaseControls() {
    hush();
    chatWalk = null;
    keys.clear();
    taps.clear();
    jumpBuffer = brakeTime = 0;
    toggleGarage(false);
    look = stick = null;
    horizontal = vertical = 0;
    $("#stick i").style.transform = "";
  }
  function resetInput() {
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    resetMotion();
  }
  function resetMotion() {
    driftX = driftZ = strideZoom = player.bank = 0;
    releaseControls();
    player.speed = player.dive = player.steer = player.vx = player.vz = 0;
    player.braking = player.reversing = false;
  }
  function moveTo(room, x, z, direction = 0) {
    if (player.passenger) {
      events.hint("Önce araçtan in.");
      return false;
    }
    resetMotion();
    aboard = null;
    near = seatView = null;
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
      flying: false,
      flyBlend: 0,
      lean: 0,
      run: 0,
      y: feet(x, z, room)
    });
    player.vy = player.landing = player.sprint = nextStopCheck = 0;
    angle = direction;
    camY = player.y;
    tiltNow = pitch = room ? 0.27 : 0.21;
    arm = zoom = room ? 4.7 : 6;
    lastPacket = null;
    events.roomChanged();
    events.hint("");
    canvas.focus({ preventScroll: true });
    return true;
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
    if (!moveTo(0, x, z, angle)) return;
    if (stop.spot.gap || stop.name.startsWith("Teknokent") || stop.name.startsWith("Yakut")) {
      pitch = tiltNow = stop.spot.gap > 22 ? -0.135 : -0.055;
      zoom = arm = 6.8;
    }
    events.hint(stop.name, 1800);
  }
  $("#leaveRoom").onclick = () => enter(player.room === 1 ? 0 : 1);
  function stop() {
    stopGameAudio();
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
      transit = busNetwork(r);
      gears = new Map();
      effects = flightEffects(r);
      interiorDraw = interior(r);
    }
    refresh();
    active = true;
    if (!titled) hideControlsLater();
    frame = requestAnimationFrame(loop);
    return true;
  }
  function hideControlsLater() {
    controlsTimer ??= setTimeout(() => { $("#controls").hidden = true; }, 8000);
  }
  const tour = titleTour({ walkStep, greet: () => wave(player.id) });
  // The tour may be mid-ride. Choosing clothes needs someone standing still.
  $("#editLook").onclick = () => {
    tour.show(player, 0, true);
    explore.openAppearance(() => { if (titled) tour.show(player, 0, reduced.matches); });
  };
  function setTitle(open) {
    if (titled === open) return;
    titled = open;
    if (open) Object.assign(player, { jump: 0, vy: 0, flying: false, flyBlend: 0, lean: 0 });
    tour.cancel();
    titleBlend = open || !reduced.matches ? 1 : 0;
    // Entering starts from the opening aerial view and lands behind the player.
    tour.show(player, 0, open && reduced.matches);
    camY = player.y;
    if (open) return;
    const { x, z, yaw } = spawn;
    Object.assign(player, { x, z, yaw, y: ground(x, z), vx: 0, vz: 0 });
    camY = player.y;
    if (active) hideControlsLater();
  }
  function leaveTitle(done) {
    if (reduced.matches) done();
    else tour.leave(done);
  }
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    stop();
    r = null;
    events.hint("Grafik bağlantısı kesildi.", 0);
  });
  canvas.addEventListener("webglcontextrestored", () => {
    if (!$("#cove").hidden) {
      start();
      events.hint("");
    }
  });
  function dismount(b) {
    const side = player.passenger === 2 ? 1 : -1;
    const back = player.passenger > 1 ? -0.65 : 0.2;
    const width = player.vehicle === 2 ? 0.96 : 1.53;
    // Try both doors and the rear before falling back to the car's walkable centre.
    const { x, z, yaw } = b.room ? player : b;
    for (const [u, v] of [[side * width, back], [-side * width, back], [0, -2.55]]) {
      const dx = u * cos(yaw) + v * sin(yaw), dz = v * cos(yaw) - u * sin(yaw);
      const [a, c] = slide(x, z, dx, dz);
      if (hypot(a - x - dx, c - z - dz) < 0.15) return { x:a, z:c, yaw };
    }
    return { x, z, yaw };
  }
  function roster(boats, self, reset = false) {
    me = self;
    for (const id of players.keys()) if (!boats.some((b) => b.id === id)) players.delete(id);
    for (const b of boats) {
      if (b.id === me) {
        if (b.passenger !== player.passenger || b.driver !== player.driver) {
          resetMotion();
          if (b.passenger) {
            player = character(me, b);
            angle = player.yaw - PI;
            pitch = tiltNow = 0.29;
          } else {
            const exit = dismount(reset ? player : b);
            player = character(me, { ...spawn, ...exit });
            pitch = tiltNow = 0.21;
          }
          camY = player.y;
          lastPacket = null;
          events.hint(b.passenger ? "Yolcusun · İnmek için E" : "Araçtan indin.", 1800);
        } else if (reset || !players.has(me) || player.id !== me) {
          // A connection may finish while the player is already exploring.
          const { y, jump, vx, vy, vz, flying, flyBlend, lean } = player;
          const aloft = flying || elevated(player);
          const inAir = aloft ? { y, jump, vx, vy, vz, flying, flyBlend, lean } : {};
          const exploring = aloft || player.room || hypot(player.x - spawn.x, player.z - spawn.z) > 0.4;
          player = character(
            me,
            exploring ? { ...b, x: player.x, z: player.z, yaw: player.yaw, room: player.room } : b
          );
          Object.assign(player, inAir);
          player.seat = seatAt(player);
          camY = player.y;
          lastPacket = null;
        }
        players.set(me, player);
      } else if (!players.has(b.id) || players.get(b.id) === player) players.set(b.id, character(b.id, b));
      const actor = players.get(b.id);
      actor.target = b;
      actor.outfit = b.outfit;
      actor.look = b.look;
      actor.passenger = b.passenger;
      actor.driver = b.driver;
      actor.riders = 0;
    }
    for (const b of boats) {
      if (b.passenger) players.get(b.driver).riders++;
    }
  }
  function wave(id) {
    const p = players.get(id);
    if (p) p.waveUntil = elapsed + 1.65;
  }
  function highFive(id) {
    const sender = players.get(id);
    if (!sender || sender.room !== player.room || sender.vehicle || player.vehicle) return;
    wave(id);
    const now = performance.now();
    if (sender !== player && hypot(sender.x - player.x, sender.z - player.z) > 5) return;
    sender.fiveUntil = now + 5000;
    for (const other of players.values()) {
      if (other === player || (sender !== player && other !== sender) || other.room !== player.room || other.vehicle ||
          hypot(other.x - player.x, other.z - player.z) > 5) continue;
      if (player.fiveUntil > now && other.fiveUntil > now) {
        other.fiveUntil = player.fiveUntil = 0;
        wave(other.id);
        wave(player.id);
        events.hint(events.nameOf(other.id) + " ile beşlik çaktın! 🙌");
        explore.discover("five");
        return;
      }
      if (sender === other) events.hint("Beşlik için 5 saniye içinde 🙌 gönder!");
    }
  }
  function greet() {
    if (!near?.route || player.vehicle) return events.greet();
    wave(player.id);
    near.wave = true;
    near.lookYaw = null;
    near.pause = 2;
    events.hint(studentGreeting(player), 3000);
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
      explore.discover("fish");
      const kind = ["Çipura", "Levrek", "Barbun", "Kefal", "Altın orfoz"][Math.floor(Math.random() ** 1.4 * 5)];
      events.tone("fish", 490, 1190, 0.35);
      events.hint(kind + " yakaladın! · Toplam " + fishCount + " balık");
    } else {
      biteAt = elapsed + 1.6 + Math.random() * 2.8;
      player.yaw = castDirection(player.x, player.z);
      player.rod = 1;
      events.tone("fish", 500, 105, 0.25);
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
        events.tone("fish", 880, 1400, 0.14);
      }
    }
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
  function nearbyDriver() {
    let best, distance = boardingDistance;
    for (const p of players.values()) {
      if (p === player || p.passenger || p.room || p.riders >= passengerSeats[p.vehicle] || Math.abs(p.speed) > 2) continue;
      const d = hypot(player.x - p.x, player.z - p.z);
      if (d < distance) {
        best = p;
        distance = d;
      }
    }
    return best;
  }
  function boardBus(bus) {
    resetMotion();
    aboard = bus;
    alight = false;
    player.rod = 0;
    pitch = 0.3;
    events.tone("bus", 660, 880, 0.18);
    events.hint(bus.code + " · Sonraki durak " + bus.stop, 2600);
  }
  function leaveBus() {
    // Prefer the middle door and use the front one when something blocks the kerb.
    const spots = transit.exit(aboard);
    const [x, z] = spots.find(([a, b]) => canDrive(a, b, 0, 1)) || spots[0];
    Object.assign(player, { x, z, y: ground(x, z), yaw: aboard.yaw - PI / 2 });
    aboard = null;
    pitch = 0.21;
    events.hint("Otobüsten indin.", 1500);
  }
  function rideBus() {
    transit.carry(player, aboard);
    if (alight && aboard.open === 1) leaveBus();
    else if (!look && document.pointerLockElement !== canvas) angle = turn(angle, aboard.yaw - PI, 0.06);
  }
  function action() {
    const { room, x, z, rod } = player;
    if (aboard) {
      if (aboard.open === 1) return ["Otobüsten in", leaveBus];
      return [alight ? "Durakta ineceksin · Vazgeç" : "İnecek var", () => {
        alight = !alight;
        if (alight) events.tone("bus", 1180, 1180, 0.22);
      }];
    }
    if (player.flying) return ["", () => {}];
    // Doors, seats, vehicles and stops belong to the ground below a roof.
    if (elevated(player)) return near && !near.route
      ? ["Selam ver · " + events.nameOf(near.id), () => events.interact(near.id)] : ["", events.greet];
    if (player.passenger) return ["Araçtan in", events.unboard];
    if (player.vehicle) return ["Araçtan in", () => ride(0)];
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
    const bus = transit?.boardable(player);
    if (bus) return [bus.code + " otobüsüne bin", () => boardBus(bus)];
    const driver = !room && !player.jump && !rod && nearbyDriver();
    if (driver) {
      const label = driver.vehicle === 2 ? "Motora bin" : "Arabaya bin";
      return [label + " · " + events.nameOf(driver.id), () => events.board(driver.id)];
    }
    const seat = nearestSeat();
    if (seat)
      return [
        room ? "Sıraya otur" : seat.table ? "Masaya otur" : "Banka otur",
        () => {
          resetMotion();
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
    if (near?.route) return [near.pause > 0 && near.lookYaw == null ? "" : "Selam ver", greet];
    if (near)
      return [
        near.study ? events.nameOf(near.id) + " ile çalış" : "Selam ver · " + events.nameOf(near.id),
        () => events.interact(near.id)
      ];
    if (room > 1 && !rooms[room - 2]) return ["Ders seç", events.openRooms];
    return ["", events.greet];
  }
  function interact() {
    action()[1]();
  }
  function jump() {
    if (player.vehicle || aboard) return;
    if (player.seat) stand();
    jumpBuffer = 0.13;
  }
  function brake() {
    keys.add("brake");
    brakeTime = 0.1;
  }
  function gameKey(e) {
    if (!active || document.querySelector("dialog[open]") || e.ctrlKey || e.altKey || e.metaKey) return;
    if (titled) {
      if (e.key === "Enter" && !e.repeat && !document.activeElement.matches("button,a")) $("#enterCampus").click();
      return;
    }
    if (!$("#atlas").hidden) {
      if (e.key === "Escape" || (e.code === "KeyM" && !e.repeat && !document.activeElement.matches("input"))) {
        e.preventDefault();
        $("#closeAtlas").click();
      }
      return;
    }
    if (e.defaultPrevented) return;
    if (document.activeElement.matches("input,textarea,select")) {
      if (document.activeElement === chatInput && e.repeat && heldAtChat.has(e.code)) e.preventDefault();
      if (e.key === "Escape") {
        e.preventDefault();
        canvas.focus();
      }
      return;
    }
    if (e.code === "KeyV" && !e.repeat && !player.room && !player.passenger && !aboard) {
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
      if (document.pointerLockElement === canvas) return document.exitPointerLock();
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
      case "KeyB":
        if (!player.room) $("#journey").click();
        break;
      case "KeyL":
        explore.freeLook();
        break;
      case "KeyH":
        honk();
        break;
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
        greet();
        break;
      case "Space":
        if (player.vehicle) brake();
        else {
          jump();
          keys.add("fly");
        }
        break;
      case "KeyR":
        if (player.room) $("#ready").click();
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
    seatView = null;
    angle = player.vehicle ? player.yaw - PI : 0;
    pitch = player.room ? 0.27 : 0.21;
    zoom = player.room ? 4.7 : 6;
    canvas.focus();
  }
  window.addEventListener("keydown", gameKey);
  window.addEventListener("keyup", (e) => {
    if (e.code === "Space") keys.delete("fly");
    if (e.code === "KeyH") hush();
    keys.delete(e.code === "Space" ? "brake" : mappings[e.code]);
  });
  window.addEventListener("blur", () => {
    resetInput();
    stopGameAudio();
  });
  window.addEventListener("pagehide", stopGameAudio);
  function enableAudio() {
    if (active) unlock();
  }
  window.addEventListener("keydown", enableAudio, { capture:true });
  $("#cove").addEventListener("pointerdown", enableAudio, { capture:true });
  document.addEventListener("visibilitychange", () => {
    resetInput();
    if (document.hidden) stopGameAudio();
    previous = 0;
  });
  const chatInput = $("#writeBay input");
  const heldAtChat = new Set();
  window.addEventListener("keyup", e => heldAtChat.delete(e.code));
  chatInput.addEventListener("focus", () => {
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    for (const code of Object.keys(mappings)) if (keys.has(mappings[code])) heldAtChat.add(code);
    if (keys.has("brake") || keys.has("fly")) heldAtChat.add("Space");
    releaseControls();
    const speed = hypot(player.vx, player.vz);
    if (!player.vehicle && !player.seat && speed > 0.5) {
      const direction = atan2(player.vx, player.vz) - angle;
      chatWalk = { dx: sin(direction), dz: cos(direction), until: elapsed + 4 };
    }
  });
  chatInput.addEventListener("blur", () => {
    chatWalk = null;
    heldAtChat.clear();
  });
  const hornButton = $("#horn");
  let lastHorn = -Infinity;
  function honk() {
    if (!player.vehicle || player.passenger || performance.now() - lastHorn < 700) return;
    lastHorn = performance.now();
    honking = true;
    events.honk(player.vehicle);
  }
  function hush() {
    if (!honking) return;
    honking = false;
    events.hush();
  }
  hornButton.onpointerdown = (e) => {
    hornButton.setPointerCapture(e.pointerId);
    honk();
  };
  hornButton.onlostpointercapture = hush;
  hornButton.onclick = (e) => {
    canvas.focus();
    // Keyboard and assistive clicks have no press to hold.
    if (!e.detail) {
      honk();
      hush();
    }
  };
  const jumpButton = $("#jump");
  // Pointer presses jump at once so holding the button can continue into flight.
  jumpButton.onclick = (e) => { if (!e.detail) jump(); };
  jumpButton.onpointerdown = (e) => {
    jumpButton.setPointerCapture(e.pointerId);
    if (player.vehicle) return brake();
    jump();
    keys.add("fly");
  };
  jumpButton.onlostpointercapture = () => {
    keys.delete("brake");
    keys.delete("fly");
  };
  $("#prompt").onclick = interact;
  canvas.onclick = (e) => {
    if (e.pointerType === "mouse" && canvas.requestPointerLock && !document.pointerLockElement)
      explore.freeLook();
  };
  canvas.ondblclick = center;
  canvas.onpointerdown = (e) => {
    if (look || document.pointerLockElement === canvas) return;
    canvas.focus();
    toggleGarage(false);
    events.clear();
    look = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    const locked = document.pointerLockElement === canvas;
    if (!locked && look?.id !== e.pointerId) return;
    seatView = null;
    angle -= (locked ? e.movementX : e.clientX - look.x) * 0.006;
    pitch = clamp(pitch + (locked ? e.movementY : e.clientY - look.y) * 0.004, 0.04, 1.13);
    if (locked) return;
    look.x = e.clientX;
    look.y = e.clientY;
  };
  canvas.onlostpointercapture = () => (look = null);
  canvas.onwheel = (e) => {
    if (e.ctrlKey) return;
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
    if (open && document.pointerLockElement === canvas) document.exitPointerLock();
    garage.hidden = !open;
    rideButton.setAttribute("aria-expanded", String(open));
    if (open)
      for (const button of garage.children)
        button.setAttribute("aria-pressed", String(+button.dataset.ride === player.vehicle));
  }
  rideButton.onclick = () => toggleGarage(garage.hidden);
  for (const button of garage.children) button.onclick = () => ride(+button.dataset.ride);
  function ride(vehicle) {
    if (player.passenger) {
      if (!vehicle) events.unboard();
      return;
    }
    if (aboard) return events.hint("Önce otobüsten in.");
    resetMotion();
    canvas.focus({ preventScroll: true });
    if (player.room) return;
    const leaving = vehicle && !player.vehicle && hypot(player.x, player.z - 12) < 3 && cos(angle) > 0.7;
    const yaw = leaving ? 0 : atan2(-sin(angle), -cos(angle));
    if (vehicle && (player.seat || player.jump || elevated(player) || !canDrive(player.x, player.z, yaw, vehicle))) {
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
    if (!look && document.pointerLockElement !== canvas && Math.abs(p.speed) > 0.1) {
      const lead = reduced.matches ? 0 : clamp(p.speed * 0.012, -0.08, 0.16) * p.steer;
      angle = turn(angle, p.yaw - PI + lead, 1 - Math.exp(-dt * 8));
    }
  }
  function advance(dt) {
    const p = player;
    const down = key => keys.has(key) || taps.has(key);
    if (chatWalk && elapsed >= chatWalk.until) chatWalk = null;
    const dx = chatWalk ? chatWalk.dx : horizontal + down("right") - down("left");
    const dz = chatWalk ? chatWalk.dz : vertical + down("down") - down("up");
    taps.clear();
    if (aboard) return rideBus();
    if (transit.clearLane(p) && p.vehicle) p.speed = 0;
    const strength = hypot(dx, dz);
    if (p.seat) {
      if (strength < 0.06) return;
      stand();
    }
    const fast = keys.has("fast") || (stick != null && strength > 0.91);
    // Bound travel between collision checks even on a slow frame.
    const steps = Math.ceil(dt * (p.vehicle ? 90 : 60));
    const rise = keys.has("fly");
    const step = dt / steps;
    for (let i = 0; i < steps; i++) {
      if (p.vehicle) {
        drive(step, dx, dz);
        if (!p.vehicle) break;
      } else if (p.flying) {
        flightStep(p, step, dx, dz, angle, rise, fast);
        flown += hypot(p.vx, p.vz) * step;
      } else {
        // A held jump opens the gown. A tap stays an ordinary jump.
        holdTime = rise && !p.room ? holdTime + step : 0;
        if (holdTime > 0.28 && p.jump) {
          takeOff(p);
          events.tone("jump", 240, 520, 0.3);
          continue;
        }
        if (jumpBuffer > 0 && !p.jump) {
          p.vy = 6.2;
          jumpBuffer = 0;
          events.tone("jump", 195, 333, 0.16);
        }
        jumpBuffer = Math.max(0, jumpBuffer - step);
        walkStep(p, step, dx, dz, angle, fast);
      }
    }
    // A long fall opens the gown, which is also how other browsers read the height.
    const gliding = p.flying || (!p.room && !p.vehicle && airborne(p.jump));
    if (gliding || p.flyBlend) flightPose(p, gliding, hypot(p.vx, p.vz), dt);
    if (p.flying && !look && document.pointerLockElement !== canvas && dz <= 0.3)
      angle = turn(angle, p.yaw - PI, 1 - Math.exp(-dt * 3));
    if (p.impact) {
      if (!reduced.matches) effects.touchdown(p, elapsed);
      p.impact = 0;
    }
  }
  function transmit(now) {
    const p = player;
    const coords = {
      x: round(p.x),
      z: round(p.z),
      yaw: round(p.yaw),
      jump: round(elevated(p) ? altitude(p) : p.jump),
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
  }
  function camera(dt) {
    if (player.seat && seatView != null)
      angle = turn(angle, seatView, reduced.matches ? 1 : 1 - Math.exp(-dt * 7));
    const air = player.flyBlend;
    // Only the hop of an ordinary jump is damped. Longer climbs and falls carry the camera along.
    const rise = player.jump - 0.71 * (1 - air) * Math.min(player.jump, 1.3);
    // Keep the view steady when the surface underneath switches between roof and ground.
    if (Math.abs(player.y - footY) > 1) camY += loft - rise;
    footY = player.y;
    loft = rise;
    camY = toward(camY, player.y, 1 - Math.exp(-dt * 9));
    const pace = hypot(player.vx, player.vz);
    const approach = (1 - air) * (
      player.vehicle || player.room || player.seat
        ? 0
        : clamp((23 - player.z) / 9, 0, 1) *
          clamp((player.z + 16) / 6, 0, 1) *
          clamp((12 - Math.abs(player.x)) / 5, 0, 1) *
          clamp((cos(angle) - 0.5) * 2, 0, 1));
    const lift = approach * Math.min(1.03, zoom * 0.143);
    const atTable = player.seat?.table;
    const follow = !reduced.matches && !player.room && !player.seat && !player.vehicle && !player.rod;
    const blend = 1 - Math.exp(-dt * 8);
    strideZoom = follow ? toward(strideZoom, player.sprint, blend) : 0;
    driftX = follow ? toward(driftX, player.vx * 0.046, blend) : 0;
    driftZ = follow ? toward(driftZ, player.vz * 0.046, blend) : 0;
    const target = [player.x, camY + (atTable ? 1.26 : 1.58) + lift + rise - (follow ? 0.06 * player.landing : 0), player.z];
    const wide = approach * clamp((6 - player.z) / 11, 0, 1);
    let tilt =
      (atTable && seatView != null ? 0.67 : pitch) - approach * (0.38 + clamp((12 - player.z) * 0.013, 0, 0.23)) + 0.1 * air;
    const parking = player.vehicle === 3 && player.reversing && !look && document.pointerLockElement !== canvas && !reduced.matches;
    if (parking) tilt = Math.max(tilt, 0.73);
    const length = atTable ? zoom * 0.79 : parking ? Math.max(zoom, 11) :
      zoom + strideZoom * 0.55 + (aboard ? 9 : player.vehicle ? 1.4 + Math.abs(player.speed) * 0.045 : 0) + air * (1.6 + pace * 0.03);
    arm = toward(arm, length, 1 - Math.exp(-dt * 4));
    let obstruction = -PI / 2,
      reach = arm;
    if (!player.room) {
      const gap = cameraGap(player.x, player.z, sin(angle), cos(angle), player.y + player.jump);
      if (gap < arm + 0.24) {
        // Shorten the boom in the canteen aisle before pitching the camera overhead.
        reach = Math.min(arm, Math.max(4.2, (gap - 0.21) * 1.15));
        obstruction = Math.acos(clamp((gap - 0.21) / reach, 0, 1));
      }
      const clear = Math.max(tiltNow, obstruction);
      const raised = stairTilt(player.x, player.z, sin(angle), cos(angle), target[1], reach, clear);
      if (raised > clear) obstruction = raised;
      const above = clamp((player.jump - 5) / 8, 0, 1);
      obstruction = toward(obstruction, -PI / 2, above);
      reach = toward(reach, arm, above);
      tilt = Math.max(tilt, obstruction);
    }
    if (player.rod) tilt = Math.max(0.36, tilt);
    tiltNow = toward(tiltNow, tilt, 1 - Math.exp(-dt * 7));
    // The low approach angle must leave room above the plaza even at full zoom.
    const floorAngle = Math.asin(clamp((1.48 - target[1]) / reach, -1, 0));
    const t = Math.max(tiltNow, obstruction, floorAngle);
    // Keep a view down the aisle even when the camera is pinned against a wall.
    const ahead = reach * clamp((obstruction - 0.78) * 0.28, 0, 0.21);
    frameShot(
      [
        player.x - driftX + reach * cos(t) * sin(angle) + (player.rod ? 1.15 * cos(angle) : 0),
        target[1] + reach * sin(t),
        player.z - driftZ + reach * cos(t) * cos(angle) - (player.rod ? 1.15 * sin(angle) : 0)
      ],
      target,
      Math.min(1, wide + strideZoom * 0.27 + (reduced.matches ? 0 : air * pace * 0.009)),
      atTable && seatView != null
        ? [atTable.x, target[1], atTable.z]
        : [target[0] - ahead * sin(angle), target[1], target[2] - ahead * cos(angle)]
    );
  }
  const mix = (a, b, f) => a.map((x, i) => toward(x, b[i], f));
  // The title shot shares the player and courtyard with the game, so entering is one camera move.
  function frameShot(eye, target, wide, aim) {
    const fitting = explore.fitting();
    if (fitting) return frameFitting(fitting.turn);
    if (!titleBlend) return r.camera(eye, target, wide, aim);
    const shot = tour.camera(player, canvas.clientWidth < canvas.clientHeight);
    const f = titleBlend * titleBlend * (3 - 2 * titleBlend);
    r.camera(mix(eye, shot.eye, f), target, toward(wide, 0, f), mix(aim, shot.aim, f));
  }
  // Keep the wearer clear of the panel, which covers the right side or the lower half of the screen.
  function frameFitting(turned) {
    const portrait = canvas.clientWidth < canvas.clientHeight;
    const direction = player.yaw + 0.5 + turned, u = sin(direction), v = cos(direction);
    const gap = player.room ? 3 : cameraGap(player.x, player.z, u, v) - 0.25;
    const reach = clamp(gap, 1.8, portrait ? 6 : 4.6);
    const { x, z } = player, y = player.y + player.jump, side = portrait ? 0 : 0.3 * reach;
    r.camera([x + reach * u, y + 1.7, z + reach * v], [x, y + 1.3, z], 0,
      [x + side * v, y + (portrait ? 1.15 - 0.36 * reach : 1), z - side * u]);
  }
  function updateTitle(dt) {
    if (titled && explore.fitting()) return;
    if (titled && !reduced.matches) tour.step(player, dt, elapsed)?.();
    else if (!titled && titleBlend) titleBlend = Math.max(0, titleBlend - dt / 2.4);
  }
  // Avoid repeating attribute mutations on every animation frame.
  function setHidden(el, hidden) {
    if (el.hidden !== hidden) el.hidden = hidden;
  }
  function pin(p, el, face) {
    if (!el) return;
    const [cx, , cz] = r.eye();
    const flying = elevated(p) || elevated(player);
    const behindWall = !p.room && !flying && p !== player && cameraGap(cx, cz, p.x - cx, p.z - cz) < 1;
    if (behindWall) {
      setHidden(el, true);
      return;
    }
    // Anchor to the rendered head so seats, jumps and steering share the same pose.
    const pt = r.project(face[12], face[13] + 0.35, face[14]);
    setHidden(el, !pt || pt.depth > (flying ? 90 : 25) || pt.y < 0 || pt.y > canvas.clientHeight);
    if (!el.hidden) {
      el.style.transform =
        "translate3d(" + Math.round(pt.x) + "px," + (Math.round(pt.y) - 6) + "px,0) translate(-50%,-100%)";
      el.style.zIndex = String(30 - Math.round(pt.depth));
    }
  }
  function updatePeers(dt) {
    for (const p of players.values()) {
      if (p === player || p.passenger) continue;
      const b = p.target;
      if (p.room !== b.room || hypot(p.x - b.x, p.z - b.z) > (airborne(b.jump) || p.flyBlend ? 70 : 10))
        Object.assign(p, b, { y: feet(b.x, b.z, b.room) });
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
        // Network updates arrive in bursts. Keep the passenger's motor pitch steady.
        const rig = rigs[p.vehicle];
        p.speed = clamp(toward(p.speed, ds / dt, 1 - Math.exp(-dt * 8)), -rig.reverse, rig.limit);
        p.steer = clamp(sin(b.yaw - p.yaw) * 4, -1, 1);
      }
      p.x = x;
      p.z = z;
      // The packet carries the height above the ground. Someone standing on a roof is not flying.
      const land = feet(b.x, b.z, b.room), top = airborne(b.jump) ? footing(b.x, b.z, land + b.jump) : land;
      const jump = Math.max(0, land + b.jump - top);
      p.y = toward(p.y, top === land ? feet(x, z, p.room) : top, f);
      p.yaw = turn(p.yaw, b.yaw, f);
      p.jump = toward(p.jump, jump, f);
      const flying = airborne(jump);
      if (flying || p.flyBlend) {
        p.pace = toward(p.pace, delta / dt, 1 - Math.exp(-dt * 6));
        p.bank = toward(p.bank || 0, clamp(sin(b.yaw - p.yaw) * 4, -1, 1), 1 - Math.exp(-dt * 5));
        flightPose(p, flying, p.pace, dt);
      }
      if (b.rod === 3 && p.rod !== 3) p.caught = elapsed;
      p.rod = b.rod;
      const bus = transit.ridden(b);
      if (bus) transit.carry(p, bus);
      else if (!p.vehicle) gait(p, flying ? 0 : delta, dt);
    }
    // Each passenger uses the driver's interpolated pose, regardless of roster order.
    for (const p of players.values()) {
      if (!p.passenger) continue;
      const d = players.get(p.driver);
      p.x = d.x;
      p.y = d.y;
      p.z = d.z;
      p.yaw = d.yaw;
      p.vehicle = d.vehicle;
      p.speed = d.speed;
      p.steer = d.steer;
      p.dive = d.dive;
      p.braking = d.braking;
      p.jump = p.rod = p.room = 0;
      if (p === player && !look && document.pointerLockElement !== canvas) angle = turn(angle, d.yaw - PI, 1 - Math.exp(-dt * 8));
    }
  }
  // Game speed runs along the heading for vehicles and in vx, vz on foot.
  const velocity = p => p.vehicle ? { vx: p.speed * sin(p.yaw), vz: p.speed * cos(p.yaw) } : { vx: p.vx || 0, vz: p.vz || 0 };
  let listenTime = 0;
  function listen(dt) {
    listenTime += dt;
    // Sound parameters glide between updates, so they need fewer than the picture does.
    if (listenTime < 0.04) return;
    const drivers = [];
    if (!titled && !player.room)
      for (const p of players.values())
        if (p !== player && p.vehicle && !p.passenger && !p.room && p.id !== player.driver && !events.silenced(p.id))
          drivers.push({ id: p.id, vehicle: p.vehicle, speed: p.speed, x: p.x, z: p.z, ...velocity(p) });
    trafficAudio(drivers, { x: player.x, z: player.z, angle, ...velocity(player) }, listenTime, r.lightweight() ? 1 : 3);
    listenTime = 0;
  }
  // Players share flight clothes by colour, so the palette bounds how many exist.
  function gearFor(option) {
    if (!gears.has(option)) gears.set(option, flightGear(r, option));
    return gears.get(option);
  }
  function drawActors(dt) {
    let distance = 3.5;
    near = null;
    const now = Date.now();
    for (const p of players.values()) {
      const b = p.target;
      if (p !== player) {
        if (p.room !== player.room) {
          const tag = events.tag(p.id);
          if (tag) setHidden(tag, true);
          continue;
        }
        const d = hypot(player.x - p.x, player.z - p.z, player.y + player.jump - p.y - p.jump);
        if (d < distance) {
          near = p;
          distance = d;
        }
        if (d > (elevated(p) ? 150 : 42) || !r.visible(p.x, p.y + p.jump + 1, p.z, 3)) {
          const tag = events.tag(p.id);
          if (tag) setHidden(tag, true);
          continue;
        }
      }
      p.study = !!p.room && b?.mode === "focus" && b.until > now && p.run < 0.2;
      p.wave = p.waveUntil > elapsed;
      if (p.vehicle && !p.passenger) rides(p, p === player ? canDrive : null);
      if (p === player) {
        p.outfit = explore.outfit();
        p.look = explore.look();
      }
      const face = models(p, elapsed);
      const fitting = p === player && explore.fitting()?.gown;
      if (!p.vehicle && (p.flyBlend || fitting)) {
        const { gown, cap } = wearing(p.look);
        gearFor(gown).gown(fitting ? { ...p, flyBlend: 1 } : p, face, elapsed, cap.cloth ? gearFor(cap).cap : null);
        if (p === player && !reduced.matches) effects.wind(p, flown);
      }
      const tag = events.tag(p.id);
      if (tag && p !== player && (p.passenger || player.driver === p.id)) setHidden(tag, true);
      else pin(p, tag, face);
    }
    effects.dust(elapsed);
    drawWalkers(dt, distance);
    const prompt = $("#prompt");
    const [label] = action();
    setHidden(prompt, !label);
    prompt.classList.toggle("bite", player.rod === 2);
    if (prompt.lastElementChild.textContent !== label) prompt.lastElementChild.textContent = label;
  }
  const signs = doors.map(() => {
    const label = document.createElement("span");
    label.className = "roomSign";
    $("#sails").append(label);
    return label;
  });
  function locationInfo(metresPerSecond) {
    const { room, x, z } = player;
    const course = rooms[room - 2];
    const back = $("#leaveRoom");
    setHidden(back, !room);
    setHidden($("#transport"), !!room || !!player.passenger || !!aboard);
    setHidden(hornButton, !player.vehicle || !!player.passenger);
    setHidden(jumpButton, !!player.passenger || !!aboard);
    setHidden($("#stick"), !!player.passenger || !!aboard);
    $("#cove").classList.toggle("driving", !!player.vehicle);
    const symbol = player.vehicle ? "■" : "↑";
    if (jumpButton.textContent !== symbol) {
      jumpButton.textContent = symbol;
      jumpButton.setAttribute("aria-label", player.vehicle ? "Fren" : "Zıpla");
    }
    const reverse = player.reversing ? "R · " : "";
    const speed = player.vehicle ? reverse + Math.round(metresPerSecond * 3.6) + " km/sa"
      : player.flying ? Math.round(hypot(player.vx, player.vz) * 3.6) + " km/sa" : "Araç";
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
    const stand = !room && !elevated(player) && !aboard && transit.board(player);
    if (aboard) {
      title = aboard.code;
      info = (aboard.wait ? "Durak: " : "Sonraki durak: ") + aboard.stop;
    } else if (stand) {
      [title, info] = stand;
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
      explore.discover("hall");
      info = "Kapıya yaklaş ve E ile gir";
    } else if (hypot(x, z) > 35) {
      if (elapsed >= nextStopCheck) {
        const [stop, d] = nearestStop(x, z);
        currentStop = d < 72 ? stop : null;
        // Flying past or standing on a roof is not a visit.
        if (d < 22 && !player.flying && !elevated(player)) explore.discover(stop.name);
        nextStopCheck = elapsed + 0.5;
      }
      title = currentStop?.name || "";
      if (title === "Olbia Çarşısı") info = "Kafelerde boş bir masa bulup oturabilirsin.";
      if (title === "Üniversite Göleti") info = "Kıyıya yaklaş ve oltanı at.";
    }
    setHidden(banner, !title);
    if (banner.firstElementChild.textContent !== title) banner.firstElementChild.textContent = title;
    if (banner.lastElementChild.textContent !== info) banner.lastElementChild.textContent = info;
  }
  function loop(now) {
    if (!active) return;
    frame = requestAnimationFrame(loop);
    const ms = previous ? Math.max(1, now - previous) : 16;
    const dt = frameTime(ms);
    previous = now;
    elapsed += dt;
    const travel = player.travel;
    transit.update(Date.now());
    updateTitle(dt);
    if (!player.passenger && !titled) {
      advance(dt);
      updateRod();
      transmit(now);
    }
    updatePeers(dt);
    if (!document.hidden && document.hasFocus()) {
      gameAudio(player, dt);
      listen(dt);
    }
    camera(dt);
    const tick = Math.floor(Date.now() / 60000);
    if (tick !== minute) {
      minute = tick;
      const date = new Date();
      hour = date.getHours() + date.getMinutes() / 60;
    }
    const lighting = player.room ? 0 : skyLight(explore.sky.value, hour);
    const ambient = reduced.matches ? 0 : elapsed;
    if (player.room) interiorDraw(player.room, rooms[player.room - 2]?.level);
    else {
      world.outdoor(player, lighting);
      transit.draw(player, aboard);
    }
    drawActors(dt);
    updateMapOverlay(player, lighting, angle + PI);
    // A scenic stop is not a visit and must not earn exploration points.
    if (!titled) locationInfo(player.vehicle && player.speed ? Math.abs(player.travel - travel) * 1000 / ms : 0);
    r.paint(ambient, lighting);
  }
  function locationCourse() {
    return rooms[player.room - 2]?.name;
  }
  return {
    start,
    stop,
    setTitle,
    leaveTitle,
    roster,
    wave,
    greet,
    highFive,
    outfit: explore.outfit,
    look: explore.look,
    refresh,
    visit,
    travel,
    enter,
    position: () => player,
    cameraYaw: () => angle + PI,
    resetInput,
    locationCourse
  };
}
