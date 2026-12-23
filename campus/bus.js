import { lines } from "./bus-routes.js";
import { luminous, multiply, pose } from "./world.js";

const { PI, abs, sin, cos, hypot, atan2, sqrt } = Math;
const sides = [-1, 1];
// Seconds between two buses of the same line. Loop times are multiples of it, so meetings between lines repeat.
export const headway = 120;
const cruise = 10.7, pull = 1.1, brake = 1.3, cornering = 1.5;
const road = 1.005, floor = 0.36;

const kinds = {
  // Campus lines run the short electric bus. The city livery is red.
  small: { length: 8.4, width: 2.36, height: 2.86, axle: 2.3, paint: 0x4fae3c, roof: 0xf2f4ef },
  large: { length: 11.9, width: 2.5, height: 3, axle: 2.95, paint: 0xd5202b, roof: 0xf0eee9 }
};
const fleetKind = { "AÜ101": "large", "AÜ102": "small", "AÜ103": "large" };
const glass = 0x141b22, trim = 0x2b343d, metal = 0xaebac0, seat = 0x2f6fae, rail = 0xf0b429, panel = 0xe3e6e4;

const modulo = (a, n) => ((a % n) + n) % n;

// Sample the loop at whole metres, then limit speed by the bend ahead and by the next stop.
export function timetable({ path, stops, buses }) {
  const ring = [];
  for (let i = 0; i < path.length; i += 2) ring.push([path[i], path[i + 1]]);
  ring.push(ring[0]);
  const lengths = [0];
  for (let i = 1; i < ring.length; i++)
    lengths.push(lengths[i - 1] + hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]));
  const total = lengths.at(-1), count = Math.floor(total), step = total / count;
  const xs = new Float32Array(count), zs = new Float32Array(count);
  for (let i = 0, k = 1; i < count; i++) {
    const s = i * step;
    while (lengths[k] < s) k++;
    const f = (s - lengths[k - 1]) / (lengths[k] - lengths[k - 1] || 1);
    xs[i] = ring[k - 1][0] + (ring[k][0] - ring[k - 1][0]) * f;
    zs[i] = ring[k - 1][1] + (ring[k][1] - ring[k - 1][1]) * f;
  }
  function at(s) {
    const u = modulo(s / step, count), i = Math.floor(u) % count, j = (i + 1) % count, f = u - Math.floor(u);
    return [xs[i] + (xs[j] - xs[i]) * f, zs[i] + (zs[j] - zs[i]) * f];
  }
  const calls = stops.map(([name, d]) => ({ name, index: Math.round(d / step) % count }));
  const speed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const [a, b] = at((i - 5) * step), [x, z] = at(i * step), [c, d] = at((i + 5) * step);
    const bend = abs(atan2((x - a) * (d - z) - (z - b) * (c - x), (x - a) * (c - x) + (z - b) * (d - z))) / (5 * step);
    speed[i] = Math.min(cruise, Math.max(2.6, sqrt(cornering / Math.max(bend, 1e-4))));
  }
  for (const call of calls) speed[call.index] = 0;
  // Two laps carry both limits across the seam of the loop.
  for (let i = 0; i < 2 * count; i++) {
    const j = i % count, k = (j + 1) % count;
    speed[k] = Math.min(speed[k], sqrt(speed[j] ** 2 + 2 * pull * step));
  }
  for (let i = 2 * count; i > 0; i--) {
    const j = i % count, k = (i - 1) % count;
    speed[k] = Math.min(speed[k], sqrt(speed[j] ** 2 + 2 * brake * step));
  }
  // Spread the time left over driving across the stops, so buses stay evenly spaced without a long layover.
  const period = buses * headway;
  let driving = 0;
  for (let i = 0; i < count; i++) driving += (2 * step) / (speed[i] + speed[(i + 1) % count]);
  const dwell = (period - driving) / calls.length;
  const stopping = new Set(calls.map(call => call.index));
  const leave = new Float64Array(count + 1);
  for (let i = 0, t = 0; i < count; i++) {
    if (stopping.has(i)) t += dwell;
    leave[i] = t;
    t += (2 * step) / (speed[i] + speed[(i + 1) % count]);
  }
  leave[count] = period;
  for (const call of calls) {
    call.leave = leave[call.index];
    call.arrive = call.leave - dwell;
  }
  function locate(time) {
    const t = modulo(time, period);
    let low = 0, high = count;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (leave[mid] <= t) low = mid + 1;
      else high = mid;
    }
    // Sample "low" has not been left yet. The bus is standing there or approaching it.
    const i = low - 1, wait = stopping.has(low) ? dwell : 0;
    if (low < count && t >= leave[low] - wait) return { s: low * step, speed: 0, wait: leave[low] - t, stood: t - leave[low] + wait };
    const a = speed[i], b = speed[(i + 1) % count], u = t - leave[i];
    const push = (b * b - a * a) / (2 * step);
    return { s: i * step + a * u + 0.5 * push * u * u, speed: a + push * u, wait: 0, stood: 0 };
  }
  return { at, calls, period, dwell, step, total, locate };
}

const dots = {
  A: "01110100011000111111100011000110001", "Ü": "01010000001000110001100011000101110",
  0: "01110100011001110101110011000101110", 1: "00100011000010000100001000010001110",
  2: "01110100010000100010001000100011111", 3: "11111000100010000010000011000101110"
};
function lettering(m, code, size) {
  const width = code.length * 6 - 1;
  for (let c = 0; c < code.length; c++)
    for (let k = 0; k < 35; k++)
      if (dots[code[c]][k] === "1")
        m.box(luminous(0xffa62b), (c * 6 + (k % 5) - (width - 1) / 2) * size, (3 - Math.floor(k / 5)) * size, 0, size * 0.82, size * 0.82, 0.012);
}

// Local +Z is the front and -X the kerb side.
function doorways({ length, axle }) {
  return [length / 2 - 1.02, length > 10 ? 0.35 : -0.25].map(z => ({ z, width: 1.24, clear: abs(z - axle) > 1 }));
}
function shell(m, kind) {
  const { length, width, height, axle, paint } = kind;
  const w = width / 2, l = length / 2, sill = 1.12, top = height - 0.52;
  const doors = doorways(kind);
  m.box(trim, 0, floor - 0.06, 0, width - 0.1, 0.1, length - 0.16);
  for (const d of sides) {
    m.box(paint, d * (w - 0.06), height - 0.2, 0, 0.12, 0.16, length);
    m.box(paint, 0, height - 0.2, d * (l - 0.06), width - 0.24, 0.16, 0.12);
  }
  for (const d of sides) {
    const x = d * (w - 0.03);
    // Split the lower panels around wheel arches and the kerb-side doors.
    const gaps = [axle, -axle].map(z => [z - 0.56, z + 0.56, 0.98]);
    if (d < 0) for (const door of doors) gaps.push([door.z - door.width / 2, door.z + door.width / 2, 9]);
    gaps.sort((a, b) => a[0] - b[0]);
    let from = -l;
    for (const [a, b, arch] of [...gaps, [l, l, 9]]) {
      if (a > from) m.box(paint, x, (0.26 + sill) / 2, (from + a) / 2, 0.06, sill - 0.26, a - from);
      if (arch < sill) m.box(paint, x, (arch + sill) / 2, (a + b) / 2, 0.06, sill - arch, b - a);
      from = Math.max(from, b);
    }
    m.box(glass, x, (top + height - 0.28) / 2, 0, 0.062, height - 0.28 - top, length - 0.02);
    for (let z = -l + 0.05, n = Math.round(length / 1.45), i = 0; i <= n; i++) {
      const at = z + ((length - 0.1) * i) / n;
      if (d < 0 && doors.some(door => abs(at - door.z) < door.width / 2)) continue;
      m.box(glass, x, (sill + top) / 2, at, 0.062, top - sill, i === 0 || i === n ? 0.14 : 0.075);
    }
    if (d < 0) for (const door of doors) for (const e of sides)
      m.box(glass, x, (0.3 + top) / 2, door.z + (e * (door.width + 0.05)) / 2, 0.064, top - 0.3, 0.05);
    m.beam(metal, [d * (w - 0.36), top - 0.12, -l + 0.6], [d * (w - 0.36), top - 0.12, l - 1.9], 0.018);
    // Mirrors reach forward of the windscreen.
    m.beam(glass, [d * (w - 0.04), top + 0.05, l - 0.04], [d * (w + 0.16), top - 0.02, l + 0.2], 0.022);
    m.box(glass, d * (w + 0.17), top - 0.27, l + 0.2, 0.17, 0.42, 0.09);
    m.box(luminous(0xfff3cf), d * (w - 0.33), 0.72, l + 0.035, 0.34, 0.14, 0.05);
    m.box(0xf09a2a, d * (w - 0.1), 0.74, l + 0.03, 0.1, 0.12, 0.05);
    m.box(luminous(0xc22a22), d * (w - 0.18), 0.95, -l - 0.03, 0.17, 0.42, 0.05);
  }
  m.box(paint, 0, 0.72, l, width, 0.8, 0.07);
  m.box(trim, 0, 0.36, l + 0.02, width - 0.06, 0.18, 0.09);
  m.box(glass, 0, 1.04, l + 0.03, width * 0.62, 0.1, 0.03);
  m.box(panel, 0, 0.5, l + 0.07, 0.52, 0.11, 0.012);
  m.box(glass, 0, height - 0.42, l, width - 0.04, 0.32, 0.075);
  m.box(paint, 0, 0.74, -l, width, 0.92, 0.07);
  m.box(trim, 0, 0.34, -l, width - 0.1, 0.18, 0.09);
  m.box(glass, 0, height - 0.43, -l, width - 0.04, 0.34, 0.075);
  m.box(glass, 0, 1.24, -l, width - 0.04, 0.1, 0.075);
  m.box(panel, 0, 0.62, -l - 0.05, 0.52, 0.11, 0.012);
  for (const z of sides) m.box(0x3f6d86, 0, z > 0 ? sill : sill + 0.12, z * (l - 0.02), width - 0.24, 0.03, 0.04);
}
function lid(m, { length, width, height, roof }) {
  m.box(roof, 0, height - 0.12, 0, width - 0.16, 0.14, length - 0.2);
  m.box(roof, 0, height + 0.06, -length * 0.16, width * 0.66, 0.24, length * 0.34);
  m.box(metal, 0, height + 0.19, -length * 0.16, width * 0.5, 0.02, length * 0.27);
}
function cabin(m, kind) {
  const { length, width, height, axle } = kind;
  const w = width / 2, l = length / 2, doors = doorways(kind);
  m.box(0x59636b, 0, floor, 0, width - 0.14, 0.03, length - 0.2);
  for (const d of sides)
    for (let z = l - 2.45; z > -l + 0.7; z -= 0.82) {
      if (d < 0 && doors.some(door => abs(z - door.z) < door.width / 2 + 0.34)) continue;
      const raised = abs(abs(z) - axle) < 0.75 ? 0.2 : 0;
      if (raised) m.box(trim, d * (w - 0.42), floor + 0.13, z, 0.66, 0.24, 0.8);
      for (const x of [w - 0.32, w - 0.72]) {
        m.box(seat, d * x, floor + 0.44 + raised, z, 0.38, 0.07, 0.4);
        m.box(seat, d * x, floor + 0.76 + raised, z - 0.2, 0.38, 0.6, 0.06);
        m.box(trim, d * x, floor + 0.22 + raised / 2, z, 0.06, 0.4 + raised, 0.06);
      }
    }
  for (const door of doors) for (const e of sides)
    m.beam(rail, [-w + 0.34, floor, door.z + e * 0.7], [-w + 0.34, height - 0.3, door.z + e * 0.7], 0.018);
  // Driver on the left behind a partition.
  m.box(trim, w - 0.55, floor + 0.62, l - 1.72, 0.86, 1.2, 0.05);
  m.box(trim, w - 0.55, floor + 0.45, l - 0.42, 0.9, 0.86, 0.5);
  m.box(0x26323c, w - 0.55, floor + 0.44, l - 1.3, 0.48, 0.1, 0.46);
  m.box(0x3d5f86, w - 0.55, floor + 0.8, l - 1.32, 0.42, 0.58, 0.24);
  m.ball(0xc99572, w - 0.55, floor + 1.27, l - 1.3, 0.12, 0.15, 0.13);
  m.ball(0x2a211c, w - 0.55, floor + 1.34, l - 1.34, 0.13, 0.11, 0.13);
  for (const d of sides) m.beam(0x3d5f86, [w - 0.55 + d * 0.22, floor + 1, l - 1.28], [w - 0.55 + d * 0.15, floor + 0.95, l - 0.78], 0.045);
  m.beam(glass, [w - 0.55, floor + 0.9, l - 0.78], [w - 0.55, floor + 0.93, l - 0.74], 0.22, 0.22, 14);
}
function wheel(m) {
  m.beam(0x15191d, [-0.14, 0, 0], [0.14, 0, 0], 0.46, 0.46, 18);
  for (const d of sides) {
    m.beam(metal, [0, 0, 0], [d * 0.15, 0, 0], 0.27, 0.27, 12);
    for (let i = 0; i < 6; i++)
      m.box(trim, d * 0.153, 0.17 * sin((i * PI) / 3), 0.17 * cos((i * PI) / 3), 0.012, 0.07, 0.07);
  }
}
function leaf(m, { height }) {
  const top = height - 0.52, h = top - 0.32;
  for (const d of sides) m.box(glass, 0, 0.32 + h / 2, d * 0.27, 0.045, h, 0.05);
  m.box(glass, 0, 0.36, 0, 0.045, 0.1, 0.58);
  m.box(glass, 0, top - 0.04, 0, 0.045, 0.08, 0.58);
  m.beam(rail, [0.04, 0.95, 0.2], [0.04, 1.5, 0.2], 0.014);
}
function signpost(m) {
  m.beam(metal, [0, 0, 0], [0, 2.75, 0], 0.035);
  m.box(0x1f5fa8, 0, 2.5, 0, 0.62, 0.62, 0.05);
  for (const d of sides) {
    m.box(0xffffff, 0, 2.53, d * 0.03, 0.4, 0.3, 0.012);
    m.box(0x1f5fa8, 0, 2.58, d * 0.037, 0.32, 0.12, 0.012);
    for (const x of sides) m.box(0x1f5fa8, x * 0.12, 2.4, d * 0.037, 0.07, 0.07, 0.012);
  }
  m.box(panel, 0, 1.55, 0, 0.4, 0.56, 0.04);
}

const duration = seconds => {
  const s = Math.max(1, Math.round(seconds / 5) * 5);
  return s < 60 ? s + " sn" : Math.floor(s / 60) + " dk" + (s % 60 ? " " + (s % 60) + " sn" : "");
};

export function busNetwork(r) {
  const plans = new Map(lines.map(line => [line.code, timetable(line)]));
  const fleet = lines.flatMap(({ code, buses, phase }) => {
    const plan = plans.get(code), type = fleetKind[code];
    return Array.from({ length: buses }, (_, i) => ({ code, plan, type, ...kinds[type], offset: phase + i * headway }));
  });
  // A shared stop appears once, with every line that calls there.
  const stands = [];
  for (const { code } of lines) {
    const plan = plans.get(code);
    plan.calls.forEach((call, i) => {
      const s = call.index * plan.step, [a, b] = plan.at(s - 2), [c, d] = plan.at(s + 2), [x, z] = plan.at(s);
      const yaw = atan2(c - a, d - b);
      let stand = stands.find(o => o.name === call.name && hypot(o.x - x, o.z - z) < 25 && cos(o.yaw - yaw) > 0.5);
      if (!stand) stands.push((stand = { name: call.name, x, z, yaw, visits: [] }));
      stand.visits.push({ code, call, next: plan.calls[(i + 1) % plan.calls.length].name });
    });
  }
  const parts = new Map();
  const part = (id, build) => {
    if (!parts.has(id)) parts.set(id, r.mesh(build));
    return parts.get(id);
  };

  function update(now) {
    for (const bus of fleet) {
      const { plan, axle } = bus;
      const time = now / 1000 + bus.offset;
      const { s, speed, wait, stood } = plan.locate(time);
      const [a, b] = plan.at(s - axle), [c, d] = plan.at(s + axle), [e, f] = plan.at(s + axle + 0.8);
      bus.time = modulo(time, plan.period);
      bus.x = (a + c) / 2;
      bus.z = (b + d) / 2;
      bus.yaw = atan2(c - a, d - b);
      bus.steer = atan2(sin(atan2(e - c, f - d) - bus.yaw), cos(atan2(e - c, f - d) - bus.yaw));
      bus.travel = s;
      bus.speed = speed;
      bus.wait = wait;
      bus.open = Math.max(0, Math.min(1, stood / 0.9, wait / 0.9));
      const calls = plan.calls, i = calls.findIndex(call => call.leave > bus.time);
      bus.stop = calls[Math.max(0, i)].name;
    }
  }
  const local = (bus, x, z) => {
    const dx = x - bus.x, dz = z - bus.z;
    return [dx * cos(bus.yaw) - dz * sin(bus.yaw), dx * sin(bus.yaw) + dz * cos(bus.yaw)];
  };
  const world = (bus, u, v) => [bus.x + u * cos(bus.yaw) + v * sin(bus.yaw), bus.z - u * sin(bus.yaw) + v * cos(bus.yaw)];

  // Riders stand along the aisle. The place follows the player number, so every browser agrees.
  function carry(p, bus) {
    const [x, z] = world(bus, p.id % 2 ? 0.17 : -0.17, bus.length / 2 - 2.5 - (p.id % 10) * (bus.length - 4) / 10);
    Object.assign(p, { x, z, y: road + floor + 0.015, yaw: bus.yaw, run: 0, sprint: 0, landing: 0, bank: 0 });
  }
  return {
    update,
    carry,
    boardable(p) {
      if (p.room || p.vehicle || p.seat || p.jump || p.flying) return;
      return fleet.find(bus => {
        if (bus.open < 1 || hypot(p.x - bus.x, p.z - bus.z) > 9) return false;
        const [u, v] = local(bus, p.x, p.z);
        return u < 0 && u > -bus.width / 2 - 3.4 && doorways(bus).some(door => abs(v - door.z) < 1.9);
      });
    },
    exit(bus) {
      return doorways(bus).toReversed().map(door => world(bus, -bus.width / 2 - 0.85, door.z));
    },
    // A rider sends an ordinary position. Its heading and place identify the bus, including network delay.
    ridden(b) {
      if (b.room || b.vehicle || b.jump) return;
      return fleet.find(bus => {
        if (hypot(b.x - bus.x, b.z - bus.z) > 11 || cos(b.yaw - bus.yaw) < 0.97) return false;
        const [u, v] = local(bus, b.x, b.z);
        return abs(u) < 1 && v < bus.length / 2 && v > -bus.length / 2 - 3;
      });
    },
    // Buses keep to the clock, so anyone in the lane is moved to the nearer side.
    clearLane(p) {
      if (p.room || p.jump > 3.3 || p.passenger) return false;
      for (const bus of fleet) {
        if (hypot(p.x - bus.x, p.z - bus.z) > 9) continue;
        const [u, v] = local(bus, p.x, p.z), room = p.vehicle === 3 ? 1.3 : 0.36;
        const wide = bus.width / 2 + room, long = bus.length / 2 + room;
        if (abs(u) >= wide || abs(v) >= long) continue;
        const [x, z] = long - abs(v) < wide - abs(u) && bus.speed < 1
          ? world(bus, u, long * Math.sign(v || 1)) : world(bus, wide * Math.sign(u || -1), v);
        p.x = x;
        p.z = z;
        return true;
      }
      return false;
    },
    board(p) {
      let stand, best = 13;
      for (const o of stands) {
        const d = hypot(p.x - o.x, p.z - o.z);
        if (d < best) {
          best = d;
          stand = o;
        }
      }
      if (!stand) return;
      const info = stand.visits.map(({ code, call, next }) => {
        let wait = Infinity;
        for (const bus of fleet) {
          if (bus.code !== code) continue;
          if (bus.time >= call.arrive && bus.time < call.leave) wait = 0;
          else wait = Math.min(wait, modulo(call.arrive - bus.time, bus.plan.period));
        }
        return code + " → " + next + " · " + (wait ? duration(wait) : "durakta");
      });
      return [stand.name + " durağı", info.join("  |  ")];
    },
    // The rider's own bus is drawn without a roof, so nothing needs cutting away.
    draw({ x, z }, aboard) {
      for (const o of stands) {
        if (hypot(o.x - x, o.z - z) > 110 || !r.visible(o.x, 2.5, o.z, 5)) continue;
        // The post stands at the kerb, just ahead of the front door.
        const u = -2.95, v = 4.6;
        part("post", signpost)(
          pose(o.x + u * cos(o.yaw) + v * sin(o.yaw), 0.99, o.z - u * sin(o.yaw) + v * cos(o.yaw), o.yaw), 4);
      }
      for (const bus of fleet) {
        const far = hypot(bus.x - x, bus.z - z);
        if (far > 330 || !r.visible(bus.x, 2.5, bus.z, 7)) continue;
        const { type, code, width, length, height, axle } = bus, kind = kinds[type], mode = far < 60 && bus !== aboard ? 4 : 0;
        const base = pose(bus.x, road, bus.z, bus.yaw);
        part(type, m => shell(m, kind))(base, mode);
        if (bus !== aboard) part(type + "lid", m => lid(m, kind))(base, mode);
        if (far < 90) part(type + "cabin", m => cabin(m, kind))(base, mode);
        if (far < 140) {
          const sign = part(code, m => lettering(m, code, 0.036));
          sign(multiply(base, pose(0, height - 0.42, length / 2 + 0.045)), mode);
          sign(multiply(base, pose(0, height - 0.43, -length / 2 - 0.045, PI)), mode);
          sign(multiply(base, pose(-width / 2 - 0.006, height - 0.4, length / 2 - 2.35, -PI / 2, 0, 0, 0.72)), mode);
        }
        for (const door of doorways(kind)) for (const d of sides)
          part(type + "leaf", m => leaf(m, kind))(
            multiply(base, pose(-width / 2 + 0.03 - 0.07 * bus.open, 0, door.z + d * (0.31 + 0.56 * bus.open))), mode);
        for (const d of sides) for (const e of sides)
          part("wheel", wheel)(multiply(base, pose(d * (width / 2 - 0.17), 0.46, e * axle, e > 0 ? bus.steer : 0, bus.travel / 0.46)), mode);
      }
    }
  };
}
