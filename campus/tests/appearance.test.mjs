import test from "node:test";
import assert from "node:assert/strict";
import { looks, plainLook, readLook, wearing, wearerKey } from "../appearance.js";
import { acceptView, harbor, spawn } from "../fleet.js";
import { colors, students } from "../students.js";

const hello = { type: "hello", id: 0, ...spawn, rounds: 0, mode: "idle", span: 1500000, until: 0, alias: "" };

test("a missing or damaged look falls back to a black gown and cap on the chosen character", () => {
  for (const value of [undefined, null, 7, "1111111", {}, [], [-1, 99, 1.5, "1", null, NaN, Infinity], [[1]]])
    assert.deepEqual(readLook(value), plainLook);
  const { gown, cap, hairStyle, bag } = wearing(plainLook);
  assert.equal(gown.label, "Siyah");
  assert.equal(cap, gown);
  assert.equal(hairStyle, bag);
});

test("every option survives storage, and one unknown choice leaves the others alone", () => {
  for (const [i, options] of Object.values(looks).entries()) {
    assert.ok(options.length <= 16 && options.every(o => o.label));
    for (let n = 0; n < options.length; n++) {
      const look = plainLook.with(i, n);
      assert.deepEqual(readLook(JSON.parse(JSON.stringify(look))), look);
    }
  }
  assert.deepEqual(readLook([1, 99, 2, 3, 4, 5, 1, 8, 8]), [1, 0, 2, 3, 4, 5, 1]);
});

test("the lobby shares a look on joining and on change, and checks it on both sides", () => {
  const lobby = harbor(), sent = [];
  const look = [3, 5, 2, 6, 4, 1, 1];
  lobby.receive("new", { ...hello, look }, p => sent.push(p));
  lobby.receive("plain", { ...hello, id: 1 }, () => {});
  let view = acceptView(sent.at(-1));
  assert.deepEqual(view.boats.map(b => b.look), [look, plainLook]);
  lobby.receive("plain", { ...hello, type: "status", look: [1, 1, 1, 1, 1, 7, 99] });
  assert.deepEqual(sent.at(-1).boats[1].look, [1, 1, 1, 1, 1, 7, 0]);
  sent.at(-1).boats[0].look = "<img>";
  assert.deepEqual(acceptView(sent.at(-1)).boats[0].look, plainLook);
  lobby.close();
});

test("dressing changes keep the mesh cache bounded and never dispose of a mesh drawn in the same frame", () => {
  let live = 0, peak = 0, drawn = new Set();
  const mesh = () => {
    peak = Math.max(peak, ++live);
    const draw = () => { assert.ok(!draw.gone); drawn.add(draw); };
    draw.dispose = () => { assert.ok(!drawn.has(draw) && !draw.gone); draw.gone = true; live--; };
    return draw;
  };
  const actor = students({ mesh, eye: () => [0, 0, 0], lightweight: () => false });
  const sizes = Object.values(looks).map(o => o.length);
  for (let frame = 0; frame < 60; frame++) {
    drawn = new Set();
    for (let id = 0; id < colors.length + 9; id++) {
      const look = id < colors.length ? sizes.map((n, i) => (frame * (i + 1) + id) % n) : undefined;
      actor({ id, look, x: 0, y: 0, z: 0, yaw: 0, jump: 0, step: 0, run: 0, sprint: 0, landing: 0 }, frame);
    }
  }
  assert.ok(peak <= 30 * 8 + 1, String(peak));
  assert.notEqual(wearerKey(20), wearerKey(0, [0, 0, 0, 1, 4, 0, 0]));
});
