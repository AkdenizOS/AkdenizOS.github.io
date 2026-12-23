import assert from "node:assert/strict";
import test from "node:test";
import { headway, timetable } from "../bus.js";
import { lines } from "../bus-routes.js";
import { canDrive } from "../campus.js";

for (const line of lines) {
  const plan = timetable(line);
  test(line.code + " keeps to a drivable loop", () => {
    for (let s = 0; s < plan.total; s++) assert.ok(canDrive(...plan.at(s), 0, 1), "blocked at " + s);
  });
  test(line.code + " moves smoothly and opens at every stop", () => {
    assert.equal(plan.period, line.buses * headway);
    assert.ok(plan.dwell > 6);
    let [x, z] = plan.at(plan.locate(0).s);
    for (let t = 0.1; t <= plan.period; t += 0.1) {
      const [a, b] = plan.at(plan.locate(t).s);
      assert.ok(Math.hypot(a - x, b - z) < 1.2, "jump at " + t);
      [x, z] = [a, b];
    }
    for (const call of plan.calls) {
      const { s, wait } = plan.locate(call.arrive + 1);
      assert.ok(wait > 0);
      assert.ok(Math.abs(s - call.index * plan.step) < 0.01);
    }
  });
}
