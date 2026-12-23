import test from "node:test";
import assert from "node:assert/strict";
import { MINUTE, addCourse, coursesOf, finish, defaults, newRound, toggle } from "../timer.js";
import { classroom, doors, indoors, chairs } from "../classrooms.js";

test("course names and credit survive journal expiry without double counting", () => {
  const log = [{ end: 1000, task: "  İleri   Fizik ", ms: MINUTE }];
  const courses = coursesOf({ log });
  const round = toggle(newRound("focus", defaults), 10 * 1440 * MINUTE);
  round.missed = 12 * MINUTE;
  const entry = { courses, task: "ileri fizik", log, round };
  assert.equal(finish(entry, round.until - 1), entry);
  const done = finish(entry, round.until);
  assert.equal(done.log.length, 1);
  assert.deepEqual(done.courses, [{ name: "İleri Fizik", ms: 14 * MINUTE }]);
  assert.equal(finish(done, round.until + 10), done);
  assert.equal(coursesOf(done), done.courses);
  const rest = toggle(newRound("short", defaults), round.until);
  assert.equal(finish({ ...done, round: rest }, rest.until).courses, done.courses);
  assert.equal(addCourse([], " ")[0].name, "Serbest çalışma");
});

test("course order fixes the room number regardless of study time", () => {
  for (const i of [0, 1, 7, 8, 18]) {
    for (const [level, mins] of [0, 25, 75, 150, 300].entries()) {
      const course = classroom({ name: "Ders", ms: mins * MINUTE }, i);
      assert.equal(course.level, level);
      assert.equal(course.room, i + 2);
      if (i < 8) assert.equal(doors[i].room, course.room);
    }
  }
});
test("desk aisles and corridor doors stay reachable", () => {
  assert.equal(chairs.length, 12);
  for (const { x, table } of chairs) {
    let p = { x, z: table.z + 1.6, room: 2 };
    for (let j = 0; j < 10; j++) [p.x, p.z] = indoors(p, 0, -0.08);
    assert.ok(p.z >= table.z + 1.29);
    assert.ok(p.z < table.z + 1.4);
  }
  for (const door of doors) {
    const [x, z] = indoors({ room: 1, x: 0, z: door.z }, door.x, 0);
    assert.ok(Math.abs(x - door.x) < 0.5);
    assert.equal(z, door.z);
  }
});
