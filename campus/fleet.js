import { readLook } from "./appearance.js";
import { MINUTE } from "./timer.js";

export const hues = [0, 176, 37, 228, 101, 278, 203, 321, 162, 264, 73, 344, 196, 26, 238, 334, 139, 292, 48, 211];
// Centres are over two clearance radii apart, so one player can block at most one slot.
const slots = [
  [-1.54,9.54], [1.54,9.54], [-1.48,12.45], [1.48,12.45], [-3.88,6.5], [3.88,6.5], [0,4.8], [0,15.25],
  [-4.2,9.54], [4.2,9.54], [-4.2,12.45], [4.2,12.45], [-2.7,15.25], [2.7,15.25], [-6.9,9.54], [6.9,9.54],
  [-6.9,12.45], [6.9,12.45], [-5.4,15.25], [5.4,15.25]
];
export const spawn = { x: 0, z: 12, yaw: 3.14, jump: 0, rod: 0, room: 0, vehicle: 0, braking: false };
export const passengerSeats = [0, 0, 1, 3];
export const boardingDistance = 3.6;
const validId = id => Number.isInteger(id) && id >= 0 && id < hues.length;
export const departure = now => (Math.floor(now / MINUTE) + 1) * MINUTE;

// Everyone boards on the same minute boundary. No per-second packets are needed.
export function voyage(start, now) {
  const span = 25 * MINUTE;
  if (!start || now < start || now >= start + span) return;
  return { mode: "focus", span, left: span, until: start + span, missed: 0 };
}

function position({ x, z, yaw, jump, rod, room=0, vehicle=0, braking=false }) {
  if (![x,z,yaw,jump].every(Number.isFinite) || !Number.isInteger(room) || room<0 || room>100000 ||
      ![0,1,2,3].includes(vehicle) || (vehicle && (room || jump || rod)) ||
      typeof braking !== "boolean" || (braking && !vehicle) ||
      (room ? rod!==0 || Math.abs(x)>8 || z < (room===1?-29:-8) || z>8 : Math.abs(x)>1500 || Math.abs(z)>1600) ||
      Math.abs(yaw)>6.29 || jump<0 || jump>140 || ![0,1,2,3].includes(rod)) return;
  return { x, z, yaw, jump, rod, room, vehicle, braking };
}

// Each browser packs its own position. The lobby binds the row to the sender.
export function packMove({ x, z, yaw, jump, rod, room, vehicle, braking }) {
  return [x, z, yaw, jump, rod, room, vehicle, braking];
}

export function readMove(row) {
  if (!Array.isArray(row) || row.length !== 8) return;
  const [x, z, yaw, jump, rod, room, vehicle, braking] = row;
  return position({ x, z, yaw, jump, rod, room, vehicle, braking });
}

export function playerName(value) {
  if (typeof value !== "string") return "";
  const name = value.slice(0, 80).normalize("NFC").replace(/[^\p{L}\p{M}\p{N} .’'_-]/gu, "").trim().replace(/ +/g, " ");
  return Array.from(name).slice(0, 18).join("").trim();
}

function activity(data) {
  if (!Number.isInteger(data.rounds) || data.rounds < 0 || data.rounds > 1440 ||
      !["focus", "rest", "idle"].includes(data.mode) ||
      !Number.isInteger(data.span) || data.span % MINUTE || data.span < MINUTE || data.span > 99 * MINUTE ||
      !Number.isSafeInteger(data.until) || data.until < 0 || data.until > Date.now() + data.span + 5000) return;
  const ready = data.ready ?? 0;
  if (!Number.isSafeInteger(ready) || ready < 0 || ready % MINUTE ||
      ready > Date.now() + MINUTE + 5000 || (data.mode === "focus" && ready)) return;
  const outfit = [0, 1, 2, 6].includes(data.outfit) ? data.outfit : null;
  return { outfit, look: readLook(data.look), alias: playerName(data.alias), rounds: data.rounds, mode: data.mode, span: data.span, until: data.until, ready };
}

function boat(data) {
  if (!data || !validId(data.id)) return;
  const coords = position(data);
  const info = activity(data);
  if (info && coords) return { id: data.id, ...coords, ...info };
}

function cleanText(value) {
  return typeof value === "string" ? value.slice(0, 512).replace(/\s+/g, " ").trim().slice(0, 120) : "";
}

function dismount(ship) {
  delete ship.driver;
  delete ship.passenger;
  ship.vehicle = 0;
  ship.braking = false;
}

// The first tab owns the roster. A connection only controls its assigned boat.
export function harbor() {
  const members = new Map();
  const moves = new Map();
  let flushTimer;

  function clearMoves() {
    clearTimeout(flushTimer);
    flushTimer = undefined;
    moves.clear();
  }

  function flush() {
    const batch = Array.from(moves);
    clearMoves();
    broadcast({ type: "moves", batch });
  }

  function release(driver) {
    let occupied = false;
    for (const { boat } of members.values()) {
      if (boat.driver !== driver) continue;
      dismount(boat);
      occupied = true;
    }
    return occupied;
  }

  function broadcast(packet) {
    for (const member of members.values()) member.send(packet);
  }

  function publish() {
    // A roster snapshot already includes all positions, including seat changes.
    clearMoves();
    const boats = Array.from(members.values(), m => m.boat);
    for (const m of members.values()) m.send({ type: "view", me: m.boat.id, boats });
  }

  return {
    close: clearMoves,
    receive(key, data, send) {
      if (!data || typeof data !== "object") return;
      const member = members.get(key);
      if (!member) {
        if (data.type !== "hello") return;
        const requested = boat(data);
        if (!requested) return;
        // A reconnecting passenger needs a seat in the new roster first.
        if (data.passenger !== undefined || data.driver !== undefined) dismount(requested);
        const busy = new Set(Array.from(members.values(), m => m.boat.id));
        if (busy.size === hues.length) return send({ type: "full" });
        while (busy.has(requested.id)) requested.id = (requested.id + 1) % hues.length;
        const taken = Array.from(members.values(), m => m.boat);
        if (!requested.room && taken.some(b => !b.room && Math.hypot(requested.x - b.x, requested.z - b.z) < 1.3)) {
          const [x,z] = slots.find(([x,z]) => taken.every(b => b.room || Math.hypot(x-b.x,z-b.z) > 1.28));
          Object.assign(requested, {x, z, yaw: Math.atan2(-x,12-z)});
        }
        members.set(key, { boat: requested, send });
        publish();
        return true;
      }
      const now = Date.now();
      const ship = member.boat;
      if (data.type === "say") {
        const text = cleanText(data.text);
        if (!text || now - member.lastMessage < 800) return;
        member.lastMessage = now;
        broadcast({ type: "say", id: ship.id, text });
        return;
      }
      if (data.type === "horn") {
        if (!ship.vehicle || ship.passenger || now - member.lastHorn < 650) return;
        member.lastHorn = now;
        member.honking = true;
        broadcast({ type: "horn", id: ship.id });
        return;
      }
      if (data.type === "hush") {
        if (!member.honking) return;
        member.honking = false;
        broadcast({ type: "hush", id: ship.id });
        return;
      }
      if (data.type === "board") {
        const group = [...members.values()];
        const driver = group.find(m => m.boat.id === data.driver);
        const car = driver?.boat;
        if (!car || car.passenger || ship.vehicle || ship.room || ship.jump || ship.rod ||
            Math.hypot(car.x - ship.x, car.z - ship.z) > boardingDistance ||
            (driver.speed > 2 && now - driver.lastMove < 300)) return member.send({ type: "denied" });
        let seat = 1;
        while (group.some(m => m.boat.driver === car.id && m.boat.passenger === seat)) seat++;
        if (seat > passengerSeats[car.vehicle]) return member.send({ type: "denied" });
        Object.assign(ship, position(car), { driver: car.id, passenger: seat });
        member.lastMove = undefined;
      } else if (data.type === "unboard") {
        if (!ship.passenger) return;
        dismount(ship);
      } else if (Array.isArray(data)) {
        if (ship.passenger) return;
        const coords = readMove(data);
        if (!coords) return;
        const changed = coords.vehicle !== ship.vehicle;
        const elapsed = now - member.lastMove;
        if (!changed && elapsed < 50) return;
        const released = changed && release(ship.id);
        // A stopped vehicle sends no further updates. Expire the estimate after a short silence.
        const seconds = Math.min(elapsed || 86, 300) / 1000;
        member.speed = changed || !coords.vehicle ? 0 : Math.hypot(ship.x - coords.x, ship.z - coords.z) / seconds;
        member.lastMove = now;
        Object.assign(ship, coords);
        if (released) return publish();
        // Only the driver transmits movement. Keep snapshots current for late arrivals.
        if (passengerSeats[ship.vehicle]) {
          for (const { boat } of members.values()) if (boat.driver === ship.id) Object.assign(boat, coords);
        }
        moves.set(ship.id, data);
        // Background tabs throttle timers. Keep small groups and hidden hosts immediate.
        if (members.size <= 3 || globalThis.document?.hidden) flush();
        else flushTimer ??= setTimeout(flush, 32);
        return;
      } else if (data.type === "status") {
        const info = activity(data);
        if (!info || now - member.lastStatus < 150) return;
        member.lastStatus = now;
        Object.assign(ship, info);
      } else return;
      publish();
    },
    remove(key) {
      const member = members.get(key);
      if (!member) return;
      release(member.boat.id);
      members.delete(key);
      publish();
    }
  };
}

// Clients validate the coordinator's packets too. Only the public name and session fields reach the UI.
export function acceptView(packet) {
  if (!validId(packet.me) || !Array.isArray(packet.boats) || packet.boats.length > hues.length) return;
  const boats = packet.boats.map(boat);
  if (boats.some(b => !b) || !boats.some(b => b.id === packet.me) ||
      new Set(boats.map(b => b.id)).size !== boats.length) return;
  for (const [i, rider] of boats.entries()) {
    const { driver, passenger } = packet.boats[i];
    if (driver === undefined && passenger === undefined) continue;
    const j = boats.findIndex(b => b.id === driver);
    const car = boats[j];
    if (!car || packet.boats[j].passenger !== undefined || !Number.isInteger(passenger) ||
        passenger < 1 || passenger > passengerSeats[car.vehicle] ||
        boats.some(b => b.driver === driver && b.passenger === passenger) ||
        rider.vehicle !== car.vehicle || rider.x !== car.x || rider.z !== car.z ||
        rider.yaw !== car.yaw || rider.braking !== car.braking) return;
    Object.assign(rider, { driver, passenger });
  }
  return { boats, me: packet.me };
}

// Each guest normally sends up to 12 moves per second. Leave room for bursts after a tab wakes.
export function limitPackets(conn, deliver, rate = 24) {
  let credit = rate * 2, last = performance.now(), closed = false;
  conn.on("data", packet => {
    if (closed) return;
    const now = performance.now();
    credit = Math.min(rate * 2, credit + (now - last) * rate / 1000);
    last = now;
    if (credit < 1) {
      closed = true;
      conn.close();
      return;
    }
    credit--;
    deliver(packet);
  });
}

export function openFleet(code, events) {
  const address = "akdenizos-campus-" + hues.length + "-" + code;
  let peer, upstream, harborState, timeout, retry;
  let stopped = false;
  let ready = false;
  let retries = 0;

  function cleanup() {
    clearTimeout(timeout);
    clearTimeout(retry);
    harborState?.close();
    const active = peer;
    peer = upstream = harborState = null;
    active?.destroy();
  }

  function stop(reason) {
    if (stopped) return;
    stopped = true;
    cleanup();
    events.end(reason);
  }

  function lost() {
    if (stopped) return;
    cleanup();
    if (!ready || retries >= 2) {
      stop("Lobiye ulaşılamadı. Bağlantını kontrol edip tekrar dene.");
      return;
    }
    retries++;
    events.waiting();
    retry = setTimeout(() => connect(true), 800 + Math.random() * 1300);
  }

  function deliver(packet) {
    if (!packet || stopped) return;
    if (packet.type === "full") return stop("Lobi şu an dolu. Biraz sonra yeniden dene.");
    if (packet.type === "view") {
      const scene = acceptView(packet);
      if (!scene) return;
      clearTimeout(timeout);
      ready = true;
      retries = 0;
      events.view(scene);
    } else if (packet.type === "moves") {
      if (!Array.isArray(packet.batch) || packet.batch.length > hues.length) return;
      for (const entry of packet.batch) {
        if (!Array.isArray(entry) || !validId(entry[0])) continue;
        const coords = readMove(entry[1]);
        if (coords) events.move(entry[0], coords);
      }
    } else if (packet.type === "horn" && validId(packet.id)) {
      events.horn(packet.id);
    } else if (packet.type === "hush" && validId(packet.id)) {
      events.hush(packet.id);
    } else if (packet.type === "denied") {
      events.denied();
    } else if (packet.type === "say" && validId(packet.id)) {
      const text = cleanText(packet.text);
      if (text) events.message(packet.id, text);
    }
  }

  function transmit(data) {
    const packet = data.type === "move" ? packMove(data) : data;
    if (harborState) harborState.receive("host", packet, deliver);
    else if (upstream?.open) upstream.send(packet);
  }

  function connect(candidate) {
    if (stopped) return;
    const current = new window.Peer(candidate ? address : "sail-" + crypto.randomUUID(), { secure: true });
    peer = current;
    timeout = setTimeout(lost, 16_000);
    current.on("error", error => {
      if (peer !== current || stopped) return;
      if (candidate && error.type === "unavailable-id") {
        cleanup();
        connect(false);
      } else if (error.type !== "webrtc" || !harborState) lost();
    });
    current.on("disconnected", () => {
      if (peer === current && candidate) lost();
    });
    current.on("connection", conn => {
      if (!harborState || peer !== current || conn.serialization !== "json") return conn.close();
      const hub = harborState;
      const send = packet => {
        if (conn.open) conn.send(packet);
      };
      const handshake = setTimeout(() => conn.close(), 16_000);
      limitPackets(conn, data => {
        if (peer !== current) return;
        if (hub.receive(conn, data, send)) clearTimeout(handshake);
      });
      conn.on("close", () => {
        clearTimeout(handshake);
        if (peer === current) hub.remove(conn);
      });
      conn.on("error", () => conn.close());
    });
    current.on("open", () => {
      if (current !== peer) return;
      if (candidate) {
        harborState = harbor();
        transmit(events.hello());
        return;
      }
      const channel = current.connect(address, { reliable: true, serialization: "json" });
      upstream = channel;
      channel.on("open", () => {
        if (peer !== current) return;
        current.disconnect();
        transmit(events.hello());
      });
      // A hidden host forwards moves individually for the entire lobby.
      limitPackets(channel, data => { if (peer === current) deliver(data); }, hues.length * 24);
      channel.on("close", () => { if (peer === current) lost(); });
      channel.on("error", () => { if (peer === current) lost(); });
    });
  }

  import("./assets/peerjs.min.js").then(() => connect(true)).catch(lost);
  return { send: transmit, leave: () => stop("") };
}
