import test from "node:test";
import assert from "node:assert/strict";
import { airborne, altitude, flightStep, flightPose, takeOff } from "../flight.js";
import { blocks, canDrive, deck, footing, skyline, slide, stops, ground } from "../campus.js";
import { gates } from "../gates.js";
import { walkStep } from "../game.js";
import { readMove, packMove, spawn } from "../fleet.js";

const student = (x, z, yaw = 0) => ({ id: 0, x, z, yaw, y: ground(x, z), jump: 1, step: 0, bank: 0, landing: 0, vx: 0, vz: 0, vy: 2, run: 0, sprint: 0, flyBlend: 0, lean: 0, room: 0, rod: 0, vehicle: 0, braking: false });

const standing = (p) => {
  const roof = deck(p.x, p.z, p.y);
  return roof ? roof === p.y : canDrive(p.x, p.z, p.yaw, 1);
};
// The middle of a walkable roof with open space around it.
const roofSpot = (b) => {
  for (let x = b.left + 4; x < b.right - 3; x += 2) for (let z = b.back + 4; z < b.front - 3; z += 2) {
    const top = deck(x, z, 200, 3);
    if (top && top < Infinity && [[-3, 0], [3, 0], [0, -3], [0, 3]].every(([a, c]) => deck(x + a, z + c, 200) === top)) return { x, z, top };
  }
};
const landable = blocks.map((b) => ({ b, spot: roofSpot(b) })).filter((o) => o.spot);

test("flight clears every rooftop, stays shareable and always lands on open ground or a roof", () => {
  let where, worst = 0, longest = 0, fastest = 0;
  for (const [n, stop] of stops.entries()) for (const rate of [60, 20]) {
    const p = student(stop.spot.x, stop.spot.z, n);
    takeOff(p);
    let t = 0;
    const dt = 1 / rate / Math.ceil(60 / rate);
    const fly = (seconds, dx, dz, rise, fast) => {
      for (let i = 0; i < seconds / dt && p.flying; i++, t += dt) {
        flightStep(p, dt, dx, dz, p.yaw - Math.PI, rise, fast);
        flightPose(p, p.flying, Math.hypot(p.vx, p.vz), dt);
        const height = p.y + p.jump - 1.02;
        // The arch over a gate is open underneath, so taking off below it is allowed.
        // Above a walkable roof, deck reports Infinity for anything too tall to step onto.
        const roof = deck(p.x, p.z, height + 1.02);
        const steppable = roof > 0 && roof < Infinity;
        if (!steppable && gates.every((g) => Math.hypot(g.x - p.x, g.z - p.z) > 17)) {
          const inside = skyline(p.x, p.z, 0.3, height + 1.02) - height;
          if (inside > worst) { worst = inside; where = [stop.name, t, p.x, p.z, height]; }
        }
        fastest = Math.max(fastest, Math.hypot(p.vx, p.vz));
        assert.ok([p.x, p.z, p.jump, p.yaw, p.lean].every(Number.isFinite), stop.name);
        assert.ok(readMove(packMove({ ...spawn, ...p })), stop.name + " " + [p.x, p.z, p.jump, p.yaw]);
      }
    };
    fly(12, (n % 3 - 1) * 0.3, -1, true, n % 2);
    fly(4, 0, -1, false, true);
    const before = t;
    fly(90, 0, n % 2 ? 1 : 0, false, false);
    longest = Math.max(longest, t - before);
    assert.equal(p.flying, false, stop.name + " did not land " + [p.x, p.z, p.jump]);
    assert.ok(standing(p), stop.name + " landed inside something");
    assert.ok(Math.hypot(p.vx, p.vz) <= 7.01);
  }
  console.log({ where, worst, longest, fastest });
  assert.ok(worst < 0.6);
});

test("flat roofs can be walked on, uneven or unclear ones cannot", () => {
  assert.ok(landable.length > 150);
  for (const b of blocks)
    if (b.type === "mosque" || b.type === "greenhouse" || b.id === 431240544) assert.equal(deck(b.x, b.z, 200) || Infinity, Infinity, b.name);
  // On the ground beside the same building the roof changes nothing.
  for (const { spot } of landable) {
    assert.equal(deck(spot.x, spot.z, 1.02), 0);
    assert.equal(footing(spot.x, spot.z, spot.top), spot.top);
    assert.deepEqual(slide(spot.x, spot.z, 0.1, 0), [spot.x, spot.z]);
    assert.deepEqual(slide(spot.x, spot.z, 0.1, 0, spot.top), [spot.x + 0.1, spot.z]);
  }
});

test("a gown lands on a roof, walks there and leaves from it at any frame rate", () => {
  for (const { b, spot } of landable) for (const rate of [60, 144]) {
    const p = { ...student(spot.x, spot.z), y: spot.top, jump: 2.5, vy: 0 };
    takeOff(p);
    for (let i = 0; i < 8 * rate && p.flying; i++) flightStep(p, 1 / rate, 0, 1, 0, false, false);
    assert.equal(p.flying, false, b.name);
    assert.ok(standing(p), b.name + " " + [p.x, p.z, p.y]);
    if (p.y !== spot.top) continue;
    // Peers derive standing from the packet, so it must not read as flight.
    const sent = readMove(packMove({ ...spawn, ...p, jump: Math.round(altitude(p) * 100) / 100 }));
    const land = ground(sent.x, sent.z) + sent.jump;
    assert.ok(!airborne(land - footing(sent.x, sent.z, land)), b.name);
    takeOff(p);
    p.vy = 6;
    for (let i = 0; i < rate; i++) flightStep(p, 1 / rate, 0, -1, p.yaw - Math.PI, true, false);
    assert.ok(p.flying && altitude(p) > spot.top - 1, b.name);
  }
});

test("walking off a roof falls beside the building and never into it", () => {
  let left = 0;
  const times = new Map();
  for (const rate of [60, 144]) for (const { b, spot } of landable) for (let n = 0; n < 8; n++) {
    const p = { ...student(spot.x, spot.z), y: spot.top, jump: 0, vy: 0 };
    const name = [b.id, b.name, n].join(" ");
    let fell = 0;
    for (let i = 0; i < 40 * rate; i++) {
      walkStep(p, 1 / rate, 0, -1, (n * Math.PI) / 4, true);
      flightPose(p, airborne(p.jump), Math.hypot(p.vx, p.vz), 1 / rate);
      const roof = deck(p.x, p.z, p.y + p.jump);
      assert.ok(roof < Infinity, name + " inside " + [p.x, p.z, p.y, p.jump]);
      if (p.jump) fell += 1 / rate;
      if (altitude(p) < 0.01) break;
    }
    if (altitude(p) > 0.01) continue;
    left++;
    // The spot can be left on foot again.
    assert.ok([0, 1, 2, 3, 4, 5, 6, 7].some((k) => {
      const [x, z] = slide(p.x, p.z, 0.1 * Math.sin(k * 0.785), 0.1 * Math.cos(k * 0.785));
      return Math.hypot(x - p.x, z - p.z) > 0.05;
    }), name + " stuck " + [p.x, p.z]);
    if (rate === 60) times.set(name, fell);
    else if (times.has(name)) assert.ok(Math.abs(times.get(name) - fell) < 0.25, name + " " + [times.get(name), fell]);
  }
  console.log({ roofs: landable.length, left });
  assert.ok(left > landable.length * 15);
});
