import { MINUTE } from "./timer.js";

export const names = ["Mercan", "Meltem", "Limon", "Poyraz", "Defne", "Lodos", "Deniz", "İnci"];
export const hues = [0, 176, 37, 228, 101, 278, 203, 321];
export const stars = [[-.78, 7.8], [1, -4], [-16, 10], [0, -18], [0, 16], [11, 11], [6, 8], [5, -6], [3, -10], [1, 4]];
export const spawn = { x: 0, z: 12, yaw: 3.14, jump: 0, rod: 0, room: 0, vehicle: 0, braking: false };
export const inReach = (player, score) => {
  const [x,z] = stars[score % stars.length];
  return !player.room && Math.hypot(player.x-x, player.z-z) <= 1.15;
};
const validId = id => Number.isInteger(id) && id >= 0 && id < names.length;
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
      Math.abs(yaw)>6.29 || jump<0 || jump>2 || ![0,1,2,3].includes(rod)) return;
  return { x, z, yaw, jump, rod, room, vehicle, braking };
}

function activity(data) {
  if (!Number.isInteger(data.rounds) || data.rounds < 0 || data.rounds > 1440 ||
      !["focus", "rest", "idle"].includes(data.mode) ||
      !Number.isInteger(data.span) || data.span % MINUTE || data.span < MINUTE || data.span > 99 * MINUTE ||
      !Number.isSafeInteger(data.until) || data.until < 0 || data.until > Date.now() + data.span + 5000) return;
  const ready = data.ready ?? 0;
  if (!Number.isSafeInteger(ready) || ready < 0 || ready % MINUTE ||
      ready > Date.now() + MINUTE + 5000 || (data.mode === "focus" && ready)) return;
  return { rounds: data.rounds, mode: data.mode, span: data.span, until: data.until, ready };
}

function boat(data) {
  if (!data || !validId(data.id)) return;
  const coords = position(data);
  const info = activity(data);
  if (info && coords) return { id: data.id, ...coords, ...info };
}

function cleanText(value) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, 120) : "";
}

// The first tab owns the roster. A connection only controls its assigned boat.
export function harbor(score = 0) {
  const members = new Map();

  function broadcast(packet) {
    for (const member of members.values()) member.send(packet);
  }

  function publish() {
    const boats = Array.from(members.values(), m => m.boat);
    for (const m of members.values()) m.send({ type: "view", me: m.boat.id, boats, score });
  }

  return {
    receive(key, data, send) {
      if (!data || typeof data !== "object") return;
      const member = members.get(key);
      if (!member) {
        if (data.type !== "hello") return;
        const requested = boat(data);
        if (!requested) return;
        const busy = new Set(Array.from(members.values(), m => m.boat.id));
        if (busy.size === names.length) return send({ type: "full" });
        while (busy.has(requested.id)) requested.id = (requested.id + 1) % names.length;
        const taken = Array.from(members.values(), m => m.boat);
        if (!requested.room && taken.some(b => !b.room && Math.hypot(requested.x - b.x, requested.z - b.z) < 1.3)) {
          const slots = [[-1.54,9.54],[1.54,9.54],[-1.48,12.45],[1.48,12.45],[-3.88,6.5],[3.88,6.5],[0,4.8],[0,15.25]];
          const [x,z] = slots.find(([x,z])=>taken.every(b=>b.room || Math.hypot(x-b.x,z-b.z)>1.28));
          Object.assign(requested, {x, z, yaw: Math.atan2(-x,12-z)});
        }
        members.set(key, { boat: requested, send });
        publish();
        return;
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
      if (data.type === "move") {
        const coords = position(data);
        if (!coords || now - member.lastMove < 50) return;
        member.lastMove = now;
        Object.assign(ship, coords);
        broadcast({ type: "move", id: ship.id, ...coords });
        return;
      } else if (data.type === "catch" && data.score === score) {
        if (!inReach(ship, score) || now - member.lastCatch < 500) return;
        member.lastCatch = now;
        score++;
      } else if (data.type === "status") {
        const info = activity(data);
        if (!info || now - member.lastStatus < 150) return;
        member.lastStatus = now;
        Object.assign(ship, info);
      } else return;
      publish();
    },
    remove(key) {
      if (members.delete(key)) publish();
    }
  };
}

// Clients validate the coordinator's packets too. Only fixed aliases and text reach the UI.
export function acceptView(packet) {
  if (!validId(packet.me) || !Array.isArray(packet.boats) || packet.boats.length > names.length ||
      !Number.isSafeInteger(packet.score) || packet.score < 0) return;
  const boats = packet.boats.map(boat);
  if (boats.some(b => !b) || !boats.some(b => b.id === packet.me) ||
      new Set(boats.map(b => b.id)).size !== boats.length) return;
  return { boats, me: packet.me, score: packet.score };
}

export function openFleet(code, events) {
  const address = "akdenizos-lobi-" + code;
  let peer, upstream, harborState, timeout, retry;
  let stopped = false;
  let ready = false;
  let retries = 0;

  function cleanup() {
    clearTimeout(timeout);
    clearTimeout(retry);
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
    } else if (packet.type === "move" && validId(packet.id)) {
      const coords = position(packet);
      if (coords) events.move(packet.id, coords);
    } else if (packet.type === "say" && validId(packet.id)) {
      const text = cleanText(packet.text);
      if (text) events.message(packet.id, text);
    }
  }

  function transmit(data) {
    if (harborState) harborState.receive("host", data, deliver);
    else if (upstream?.open) upstream.send(data);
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
      conn.on("data", data => { if (peer === current) hub.receive(conn, data, send); });
      conn.on("close", () => { if (peer === current) hub.remove(conn); });
      conn.on("error", () => conn.close());
    });
    current.on("open", () => {
      if (current !== peer) return;
      if (candidate) {
        harborState = harbor(events.score());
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
      channel.on("data", data => { if (peer === current) deliver(data); });
      channel.on("close", () => { if (peer === current) lost(); });
      channel.on("error", () => { if (peer === current) lost(); });
    });
  }

  import("./assets/peerjs.min.js").then(() => connect(true)).catch(lost);
  return { send: transmit, leave: () => stop("") };
}
