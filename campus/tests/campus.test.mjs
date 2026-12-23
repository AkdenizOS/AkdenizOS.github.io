import assert from "node:assert/strict";
import test from "node:test";
import { courtHeight, stairTilt, stairTop, facadeDistance, seats, standingPoint, tables } from "../faculty.js";
import { areas, boundary, buildings, places, roads } from "../campus-data.js";
import { digits, groves } from "../campus-trees.js";
import { edge, inside, triangles } from "../campus-geometry.js";
import { gates } from "../gates.js";
import { olbia, cafeSeats } from "../olbia.js";
import { canDrive, blocks, byPond, castDirection, ground, lake, slide, stops } from "../campus.js";
import { spawn } from "../fleet.js";
import { Mesh, pose, multiply } from "../world.js";

test("indexed faces share corners within a face while preserving normals and colour across buffer growth", () => {
  const m = new Mesh();
  m.at(pose(10, 2, -3), () => m.face(0x4987fe, [0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]));
  assert.equal(m.count, 4);
  assert.deepEqual(m.indices, [0, 1, 2, 0, 2, 3]);
  for (let i = 0; i < 20; i++) m.box(0xabcdef, i, 0, 0, 1, 1, 1);
  assert.equal(m.count, 4 + 20 * 24);
  assert.equal(m.indices.length, 6 + 20 * 36);
  assert.deepEqual([...m.vertices.slice(0, 6)], [10, 2, -3, 0, 0, 1]);
  assert.deepEqual([...m.bytes.slice(24, 28)], [0x49, 0x87, 0xfe, 255]);
  assert.equal(Math.max(...m.indices), m.count - 1);
});

function ringArea(p) {
  let sum = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    sum += p[j] * p[i + 1] - p[j + 1] * p[i];
  }
  return Math.abs(sum) / 2;
}

test("triangulation preserves the area of each campus polygon", () => {
  assert.ok(Math.abs(ringArea(boundary) - 3_397_000) < 10_000);
  for (const { p, id } of [{ p: boundary }, ...areas, ...buildings, ...olbia, ...blocks.filter(b => !b.id)]) {
    assert.ok(p.length >= 6 && p.length % 2 === 0 && p.every(Number.isFinite));
    const indices = triangles(p);
    assert.equal(indices.length % 3, 0);
    let sum = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const vertices = indices.slice(i, i + 3).flatMap(j => [p[j * 2], p[j * 2 + 1]]);
      const area = ringArea(vertices);
      assert.ok(area > 0);
      sum += area;
    }
    assert.ok(sum > 0 && Math.abs(sum - ringArea(p)) < 1e-6, "polygon " + id);
  }
});

test("campus routes use metre coordinates and stay within the mapped boundary", () => {
  assert.ok(roads.some(r => r.type === "footway"));
  assert.ok(roads.some(r => r.type === "service"));
  for (const { p, w } of roads) {
    assert.ok(w > 0 && Number.isFinite(w) && p.length >= 4 && p.length % 2 === 0 && p.every(Number.isFinite));
    for (let i = 0; i < p.length; i += 2) {
      const x = p[i], z = p[i + 1];
      // Road and boundary vertices are independently rounded to decimetres.
      assert.ok(inside(boundary, x, z) || edge(boundary, x, z).d < 0.15);
    }
  }
  const [x, z] = slide(spawn.x, spawn.z, 2000, 0);
  assert.ok(inside(boundary, x, z));
});

test("each named destination has one walkable arrival on dry ground", () => {
  const names = places.filter(p => p.type !== "bus_stop").map(p => p.name.replace(/^Akdeniz Üniversitesi /, ""));
  assert.equal(stops.length, new Set(names).size + 1 + gates.length);
  assert.equal(stops.length, new Set(stops.map(s => s.name)).size);
  const obstacles = [...blocks,...olbia, ...areas.filter(a => a.type === "water")];
  for (const { name, spot: { x, z, angle } } of stops) {
    assert.ok(Number.isFinite(angle) && inside(boundary, x, z), name);
    assert.ok(!obstacles.some(b => inside(b.p, x, z)), name);
    for (const [dx, dz] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) {
      assert.deepEqual(slide(x, z, dx, dz), [x + dx, z + dz], name);
    }
  }
});

test("fishing casts into the lake while collision keeps the student on shore", () => {
  let { x, z } = stops.find(s => s.name.includes("Göleti")).spot;
  assert.ok(byPond(x, z));
  assert.ok(!byPond(spawn.x, spawn.z));
  const angle = castDirection(x, z);
  const dx = Math.sin(angle), dz = Math.cos(angle);
  assert.ok(inside(lake.p, x + 3 * dx, z + 3 * dz));
  for (let i = 0; i < 40; i++) [x, z] = slide(x, z, dx * 0.1, dz * 0.1);
  assert.ok(!inside(lake.p, x, z));
  assert.ok(edge(lake.p, x, z).d < 0.4);
});

test("players spawn in the open courtyard", () => {
  assert.ok(ground(spawn.x, spawn.z));
  assert.deepEqual(slide(spawn.x, spawn.z, 0, 0), [spawn.x, spawn.z]);
  assert.ok(!blocks.some(o => inside(o.p, spawn.x, spawn.z)));
});

test("a rotated parent passes its orientation to a character joint", () => {
  const result = multiply(pose(1, 2, 3, Math.PI / 2), pose(0, 1, 2));
  assert.deepEqual(result.slice(12).map(Math.round), [3, 3, 3, 1]);
});

test("the main approach reaches all 22 steps and stops outside the entrance", () => {
  let { x, z } = spawn;
  const heights = new Set();
  for (let i = 0; i < 350; i++) {
    [x, z] = slide(x, z, 0, -0.1);
    heights.add(ground(x, z).toFixed(2));
  }
  assert.equal(x, 0);
  assert.equal(heights.size, 23);
  assert.equal(ground(x, z).toFixed(2), "5.20");
  assert.ok(z < -22 && z > -22.4);
  assert.ok(facadeDistance(x, z, 0, -1) < 0.4);
  assert.equal(facadeDistance(x, z, 0, 1), Infinity);
  for (let i = 0; i < 200; i++) [x, z] = slide(x, z, 0, 0.1);
  assert.equal(ground(x, z), 1.02);
});

test("the entire upper terrace is accessible without dropping to the canteen", () => {
  for (const side of [-1, 1]) {
    let x = 0,
      z = -16.25;
    for (let i = 0; i < 30; i++) [x, z] = slide(x, z, 0, -0.1);
    for (let i = 0; i < 125; i++) [x, z] = slide(x, z, side * 0.1, 0);
    assert.ok(Math.abs(x) > 12);
    for (let i = 0; i < 60; i++) [x, z] = slide(x, z, 0, 0.1);
    assert.ok(z < -16.25 && z > -18);
    assert.equal(ground(x, z).toFixed(2), "5.20");
  }
});

test("the wings and parapets bound two open aisles below the terrace", () => {
  for (const side of [-1, 1]) {
    let x = side * 13.1,
      z = -6;
    for (let i = 0; i < 110; i++) [x, z] = slide(x, z, 0, -0.1);
    assert.ok(z < -15 && z > -16.25);
    assert.equal(x, side * 13.1);
    assert.equal(ground(x, z), 1.02);
    for (let i = 0; i < 80; i++) [x, z] = slide(x, z, -side * 0.1, 0);
    assert.ok(Math.abs(x) > 7);
    assert.equal(ground(x, z), 1.02);
    for (let i = 0; i < 120; i++) [x, z] = slide(x, z, side * 0.1, 0);
    assert.ok(Math.abs(x) < 17.6);
    assert.equal(ground(x, z), 1.02);
  }
});

test("two rows of four picnic tables leave an uninterrupted path to the canteen", () => {
  assert.equal(tables.length, 8);
  assert.equal(new Set(tables.map((t) => t.x)).size, 2);
  assert.equal(new Set(tables.map((t) => t.z)).size, 4);
  for (const table of tables) {
    const places = seats.filter((s) => s.table === table);
    assert.equal(places.length, 4);
    for (const yaw of [0, Math.PI]) assert.equal(places.filter((s) => s.yaw === yaw).length, 2);
  }
  for (const lane of [-13.95, -13.1, -12.3]) {
    let x = lane,
      z = 0;
    for (let i = 0; i < 155; i++) {
      [x, z] = slide(x, z, 0, -0.1);
      assert.equal(x, lane);
      assert.equal(ground(x, z), 1.02);
    }
    assert.ok(z < -15.4);
  }
});

test("every seat is reachable from the aisle and has a clear exit outside its furniture", () => {
  assert.equal(seats.filter((s) => !s.table).length, 8);
  for (const seat of seats) {
    const [sx, sz] = standingPoint(seat);
    assert.deepEqual(slide(sx, sz, 0, 0), [sx, sz]);
    assert.equal(ground(sx, sz), 1.02);
    const aisle = seat.table ? -13.1 : 13.1;
    let x = aisle,
      z = sz;
    for (let i = 0; i < 50; i++) [x, z] = slide(x, z, (sx - aisle) / 50, 0);
    assert.ok(Math.hypot(x - sx, z - sz) < 0.01);
    const dx = sx - seat.x,
      dz = sz - seat.z;
    for (let i = 0; i < 24; i++) [x, z] = slide(x, z, -dx * 0.08, -dz * 0.08);
    assert.ok((x - seat.x) * dx + (z - seat.z) * dz > 0.35);
  }
});

test("the camera clears the stairs from every side without limiting the main approach", () => {
  const free = 0.21;
  assert.ok(7 * Math.cos(stairTilt(-11, -15.47, 0, -1, 2.6, 7, free)) < 0.5);
  assert.equal(stairTilt(-11, -13, 0, 1, 2.6, 5, free), free);
  assert.equal(stairTilt(0, -6, 0, 1, 2.6, 7, free), free);
  for (let x = -16; x <= 16; x++)
    for (let z = -15.8; z <= 4; z += 0.6) {
      const floor = courtHeight(x, z) || 1.02, y = floor + 1.58;
      if (stairTop(x, z) > floor + 0.3) continue;
      for (let a = 0; a < 6.28; a += 0.26) {
        const reach = 6, dx = Math.sin(a), dz = Math.cos(a);
        if (facadeDistance(x, z, dx, dz) < reach + 0.3) continue;
        const tilt = stairTilt(x, z, dx, dz, y, reach, free);
        const length = reach * Math.cos(tilt), eye = y + reach * Math.sin(tilt);
        for (let s = 0.3; s <= length; s += 0.1)
          assert.ok(stairTop(x + dx * s, z + dz * s) <= y - 0.5 + ((eye - y + 0.5) * s) / length, `${x},${z},${a}`);
      }
    }
});

test("drivers fit in the forecourt and stay off the stairs and lake",()=>{
  for(const vehicle of [1,2,3]){
    assert.ok(canDrive(spawn.x,spawn.z,0,vehicle));
    assert.ok(!canDrive(0,-12,0,vehicle));
    assert.ok(!canDrive(-537,962,0,vehicle));
    assert.ok(!canDrive(0,-51,0,vehicle));
  }
});
test("the twelve Olbia café seats have clear exits",()=>{
  assert.equal(cafeSeats.length,12);
  for(const seat of cafeSeats){
    const [x,z]=standingPoint(seat);
    assert.deepEqual(slide(x,z,0,.03),[x,z+.03]);
  }
});

test("gate piers block movement while lanes and walking passages stay clear", () => {
  for (const g of gates) {
    const a = Math.sin(g.angle), b = Math.cos(g.angle);
    const point = (u, v) => [g.x + u * b + v * a, g.z - u * a + v * b];
    const foot = g.walkOnly;
    if (foot) assert.equal(canDrive(g.x,g.z,g.angle,1), false);
    else {
      const {x,z,angle,gap} = g.spot;
      for (let i=0; i<=gap+3; i+=0.25) {
        assert.ok(canDrive(x-i*Math.sin(angle),z-i*Math.cos(angle),angle,3),g.name);
      }
    }
    for (const support of g.supports) {
      const [x,z,,,u,v] = support.p;
      assert.equal(canDrive((x+u)/2, (z+v)/2, g.angle, 1), false, g.name);
    }
    for (const lane of foot ? [0] : [-6.9, 6.9]) {
      for (let i = 5; i >= -4; i -= 0.25) {
        const [x,z] = point(lane,i);
        assert.deepEqual(slide(x,z,-a/4,-b/4), [x-a/4,z-b/4], g.name);
        if (!foot) assert.ok(canDrive(x,z,g.angle,3), g.name);
      }
    }
  }
});

test("mapped trees stand on campus, off the roads, buildings and water", () => {
  const wet = areas.filter(a => a.type === "water");
  let count = 0;
  for (const [id, planted] of Object.entries(groves)) {
    const [i, j] = id.split(",").map(Number);
    for (let k = 0; k < planted.length; k += 4) {
      const [u, v, height, crown] = [...planted.slice(k, k + 4)].map(c => digits.indexOf(c));
      const x = i * 64 + u, z = j * 64 + v, at = `${x}, ${z}`;
      assert.ok(inside(boundary, x, z), "outside at " + at);
      assert.ok(height >= 6 && crown > 0, "size at " + at);
      for (const b of [...buildings, ...wet]) assert.ok(!inside(b.p, x, z), "building or water at " + at);
      for (const road of roads) assert.ok(edge(road.p, x, z, true).d > road.w / 2, "road at " + at);
      count++;
    }
  }
  assert.ok(count > 20000);
});
