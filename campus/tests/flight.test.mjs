import test from "node:test";
import assert from "node:assert/strict";
import { flightStep, flightPose, takeOff } from "../flight.js";
import { canDrive, skyline, stops, ground } from "../campus.js";
import { gates } from "../gates.js";
import { readMove, packMove, spawn } from "../fleet.js";

const student = (x, z, yaw = 0) => ({ id: 0, x, z, yaw, y: ground(x, z), jump: 1, vx: 0, vz: 0, vy: 2, run: 0, sprint: 0, flyBlend: 0, lean: 0, room: 0, rod: 0, vehicle: 0, braking: false });

test("flight clears every rooftop, stays shareable and always lands on open ground", () => {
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
        if (gates.every((g) => Math.hypot(g.x - p.x, g.z - p.z) > 17)) {
          const inside = skyline(p.x, p.z, 0.4) - height;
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
    assert.ok(canDrive(p.x, p.z, p.yaw, 1), stop.name + " landed inside something");
    assert.ok(Math.hypot(p.vx, p.vz) <= 7.01);
  }
  console.log({ where, worst, longest, fastest });
  assert.ok(worst < 0.6);
});
