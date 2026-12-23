import assert from "node:assert/strict";
import test from "node:test";
import { followRoute, frameTime, walkStep } from "../game.js";
import { canDrive, courtyardRoutes, slide, stops, walkingRoutes } from "../campus.js";
import { driveStep, parkingPath, rigs } from "../vehicles.js";
import { spawn } from "../fleet.js";

const walker = () => ({
  ...spawn, vx: 0, vz: 0, vy: 0, y: 1.02, step: 0, sprint: 0, run: 0, landing: 0
});
const driver = (vehicle = 3) => ({
  ...spawn, yaw: 0, vehicle, speed: 0, steer: 0, travel: 0, dive: 0
});
const open = () => true;

test("five seconds at cruising speed covers the same campus distance at each frame rate", () => {
  const metres = [17.5, 50, 90, 115];
  for (const fps of [5, 10, 30, 60, 144]) {
    const dt = frameTime(1000 / fps);
    for (const vehicle of [0, 1, 2, 3]) {
      const p = vehicle ? driver(vehicle) : walker();
      Object.assign(p, { x: -1080, z: 990, vz: 3.5, speed: rigs[vehicle]?.limit ?? 0 });
      const steps = Math.ceil(dt * (vehicle ? 90 : 60));
      for (let i = 0; i < 5 * fps * steps; i++) {
        if (vehicle) driveStep(p, dt / steps, 1, 0, false, canDrive);
        else walkStep(p, dt / steps, 0, 1, 0, false);
      }
      const distance = p.z - 990;
      assert.ok(Math.abs(distance - metres[vehicle]) < 0.001, `vehicle ${vehicle} at ${fps} fps`);
      if (vehicle) assert.ok(Math.abs(p.travel - distance) < 0.001);
    }
  }
  assert.equal(frameTime(4000), 0.25);
});

test("walking speed is independent of diagonal input and releasing stops without a long slide", () => {
  const forward = walker(), diagonal = walker(), running = walker();
  for (let i = 0; i < 60; i++) {
    walkStep(forward, 1/60, 0, -1, 0, false);
    walkStep(diagonal, 1/60, 1, -1, 0, false);
    walkStep(running, 1/60, 0, -1, 0, true);
  }
  const distance = spawn.z - forward.z;
  assert.ok(Math.abs(distance - Math.hypot(diagonal.x, spawn.z - diagonal.z)) < 0.001);
  assert.ok(spawn.z - running.z > distance * 1.9);
  assert.ok(running.sprint > 0.95 && forward.sprint < 0.01);
  const before = running.z;
  for (let i = 0; i < 30; i++) walkStep(running, 1/60, 0, 0, 0, false);
  assert.ok(before - running.z < 0.3 && running.vz === 0);
});

test("jump height and landing are stable at different frame rates", () => {
  for (const fps of [30, 60, 144]) {
    const p = walker();
    p.vy = 6.2;
    let apex = 0;
    for (let i = 0; i < fps; i++) {
      walkStep(p, 1/fps, 0, 0, 0, false);
      apex = Math.max(apex, p.jump);
    }
    assert.ok(Math.abs(apex - 1.2) < 0.005);
    assert.equal(p.jump, 0);
    assert.equal(p.vy, 0);
    assert.ok(p.landing > 0 && p.landing < 0.1);
  }
});

test("each vehicle coasts, brakes progressively and holds with throttle pressed", () => {
  for (const vehicle of [1, 2, 3]) {
    const p = driver(vehicle);
    for (let i = 0; i < 360; i++) driveStep(p, 1/90, 1, 0, false, open);
    assert.equal(p.speed, rigs[vehicle].limit);
    const coasting = { ...p };
    driveStep(coasting, 1/90, 0, 0, false, open);
    driveStep(p, 1/90, 1, 0, true, open);
    assert.ok(p.braking && p.speed > 0 && p.speed < coasting.speed);
    for (let i = 0; i < 180; i++) driveStep(p, 1/90, 1, 0, true, open);
    assert.equal(p.speed, 0);
    driveStep(p, 1/90, -1, 0, false, open);
    assert.ok(p.reversing && p.speed < 0);
  }
});

test("reverse changes the direction of yaw and an obstacle stops both travel and wheel rotation", () => {
  const a = driver(), b = driver();
  for (let i = 0; i < 45; i++) {
    driveStep(a, 1/90, 1, 1, false, open);
    driveStep(b, 1/90, -1, 1, false, open);
  }
  assert.ok(a.yaw > 0 && b.yaw < 0);
  const { x, z, travel, yaw } = a;
  assert.ok(driveStep(a, 1/90, 1, 1, false, () => false));
  assert.deepEqual([a.x, a.z, a.travel, a.yaw, a.speed], [x,z,travel,yaw,0]);
});

test("parking marks bend with the wheels and end at the first blocked pose", () => {
  const path = steer => {
    const points = [];
    parkingPath({ ...driver(), steer, speed: -3 }, (x,z) => z > spawn.z - 2.5,
      (x,z,yaw,blocked) => points.push({ x,z,yaw,blocked }));
    return points;
  };
  const straight = path(0), right = path(1), left = path(-1);
  assert.ok(straight.every(p => p.x === 0));
  assert.ok(right.at(-1).blocked && right.slice(0,-1).every(p => !p.blocked));
  assert.ok(right.at(-1).x > 0 && Math.abs(right.at(-1).x + left.at(-1).x) < 0.001);
});

test("students pause for a greeting and resume on the same path", () => {
  for (const route of courtyardRoutes) {
    const p = { ...walker(), route, distance: 0, walkTime: Infinity, pause: 0 };
    followRoute(p, 0.1);
    const { x, z, distance } = p;
    p.pause = 1;
    for (let i = 0; i < 4; i++) followRoute(p, 0.25, { x: x + 1, z });
    assert.deepEqual([p.x, p.z, p.distance], [x, z, distance]);
    assert.ok(Math.abs(p.yaw - Math.PI / 2) < 0.01);
    followRoute(p, 0.1);
    assert.ok(p.distance > distance);
    assert.ok(Math.abs(Math.hypot(p.x - x, p.z - z) - route.speed * 0.1) < 1e-6);
  }
});

test("a spontaneous wave can turn a student around without leaving the route", () => {
  const route = courtyardRoutes[0];
  const p = { ...walker(), route, yaw: 0, distance: 0, walkTime: 0.1, pause: 0 };
  const step = () => followRoute(p, 0.125, null, () => 0);
  step();
  const { x, z } = p;
  step();
  assert.equal(p.wave, true);
  assert.ok(p.yaw < 0);
  assert.deepEqual([p.x, p.z], [x, z]);
  for (let i = 0; i < 7; i++) step();
  assert.equal(p.wave, false);
  step();
  assert.equal(p.distance, 0);
  step();
  assert.ok(p.distance > route.length);
  assert.ok(Math.hypot(p.x - x, p.z - z) <= route.speed * 0.25);
});

test("campus walks vary between visits, persist within a session and stay on walkable ground", () => {
  function session(seed) {
    return walkingRoutes(() => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296));
  }
  const nearby = session(21002);
  const olbia = nearby(-363, 812);
  assert.ok(olbia.length);
  assert.notDeepEqual(olbia, session(123)(-363, 812));
  const routes = new Set(courtyardRoutes);
  for (const { spot } of stops) {
    for (const route of nearby(spot.x, spot.z)) routes.add(route);
  }
  assert.equal(nearby(-363, 812)[0], olbia[0]);
  assert.ok(routes.size > stops.length);
  for (const route of routes) {
    const p = { ...walker(), route, distance: 0, walkTime: Infinity, pause: 0 };
    const lap = 2 * (route.length + Math.PI * route.radius);
    for (let i = 0; i <= Math.ceil(lap / (route.speed * 0.2)); i++) {
      const { x, z } = p;
      followRoute(p, 0.2);
      assert.ok(Number.isFinite(p.y + p.yaw + p.step));
      if (!i) continue;
      const [u, v] = slide(x, z, p.x - x, p.z - z);
      assert.ok(Math.hypot(u - p.x, v - p.z) < 1e-6, JSON.stringify(route));
    }
  }
});

test("a fast turn banks the torso and straight running settles it", () => {
  const p = walker();
  p.yaw = 0;
  for (let i = 0; i < 6; i++) walkStep(p, 1/60, 1, 0, 0, true);
  assert.ok(p.bank > 0.1 && p.bank <= 1);
  for (let i = 0; i < 45; i++) walkStep(p, 1/60, 1, 0, 0, true);
  assert.ok(Math.abs(p.bank) < 0.01);
});
