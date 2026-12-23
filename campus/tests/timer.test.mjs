import test from "node:test";
import assert from "node:assert/strict";
import { MINUTE, defaults, newRound, remaining, toggle, finish, nextMode, summary, clockText, snapshot, follow } from "../timer.js";

const start = new Date(2026, 0, 1, 9).getTime();
const round = newRound("focus", defaults);
const running = toggle(round, start);
const state = { round: running, task: "Graf kuramı", log: [] };

test("pause, resume and a late background tick preserve elapsed time", () => {
  const paused = toggle(running, start + 5012);
  assert.equal(clockText(remaining(paused, start + 80_000)), "24:55");
  const resumed = toggle(paused, start + 85_012);
  assert.equal(remaining(resumed, start + 25 * MINUTE), 80_000);
  assert.equal(clockText(remaining(resumed, start + 60 * MINUTE)), "00:00");
  assert.equal(clockText(1), "00:01");
});

test("one completion, dated by deadline even after midnight, and no break credit", () => {
  assert.equal(finish(state, start), state);
  const completed = finish(state, start + 24 * 60 * MINUTE);
  assert.equal(finish(completed, start + 25 * 60 * MINUTE), completed);
  assert.deepEqual(completed.log, [{ ms: 25 * MINUTE, end: running.until, task: state.task }]);
  const rest = toggle(newRound(nextMode(completed), defaults), running.until);
  const rested = finish({ ...completed, round: rest }, rest.until);
  assert.deepEqual(rested.log, completed.log);
  assert.equal(nextMode(rested), "focus");
});

test("long break on every fourth focus, log window uses local days", () => {
  const log = Array.from({length: 3}, (_, i) => ({ end: start - i * MINUTE, ms: MINUTE }));
  log.push({ end: start - 7 * 24 * 60 * MINUTE, ms: MINUTE });
  const result = finish({ ...state, log }, running.until);
  assert.equal(nextMode(result), "long");
  assert.equal(result.log.length, 4);
  assert.equal(summary(result.log, new Date(start)).minutes, 28);
});

test("a late joiner gets credit only for shared time and no private task is sent", () => {
  const packet = snapshot(running, start + 20 * MINUTE);
  assert.deepEqual(Object.keys(packet), ["mode","span","left","running"]);
  const guest = follow(round, packet, start, true);
  const paused = follow(guest, { ...packet, left: 4 * MINUTE, running: false }, start + MINUTE, false);
  const resumed = follow(paused, { ...packet, left: 4 * MINUTE }, start + 2 * MINUTE, false);
  assert.equal(finish({ ...state, round: resumed }, resumed.until).log[0].ms, 5 * MINUTE);
  assert.equal(follow(resumed, { ...packet, left: -1 }, start, false), resumed);
  assert.equal(follow(resumed, { ...packet, mode: "__proto__" }, start, false), resumed);
});

test("idle, paused and finished rounds don't accrue time", () => {
  const paused = toggle(running, start + MINUTE);
  const later = start + 100 * MINUTE;
  for (const idle of [round, paused, finish(state, later).round]) {
    assert.equal(remaining(idle, later), idle.left);
    assert.deepEqual(finish({ ...state, round: idle }, later).log, []);
  }
});

test("a new focus round after a shared break starts with full credit", () => {
  const partial = follow(round, snapshot(running, start + 22 * MINUTE), start, true);
  const rest = newRound("short", defaults);
  const resting = follow(partial, snapshot(rest, start), start, false);
  const fresh = follow(resting, snapshot(running, start), start, false);
  assert.deepEqual(fresh, running);
  assert.equal(follow(fresh, { mode: { toString: null } }, start, false), fresh);
});

test("a focus ending at midnight belongs to the new day", () => {
  const end = new Date(2026, 11, 14, 0, 0);
  const late = toggle(round, +end - round.span);
  const completed = finish({ ...state, round: late }, +end);
  assert.equal(summary(completed.log, end).minutes, 25);
  assert.equal(summary(completed.log, new Date(+end - 1)).minutes, 0);
});
