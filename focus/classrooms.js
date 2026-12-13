import { MINUTE } from "./timer.js";
import { clamp } from "./world.js";
import { desks } from "./interior.js";

export const stages = [
  { name: "Etüt sınıfı", minutes: 0, light: 0x7bf3de },
  { name: "Okuma salonu", minutes: 25, light: 0xffd249 },
  { name: "Yeşil sınıf", minutes: 75, light: 0xa4ef87 },
  { name: "Onur sınıfı", minutes: 150, light: 0xf7adff },
  { name: "Akademi", minutes: 300, light: 0xffbd80 }
];
export function classroom(course, index) {
  const minutes = Math.floor(course.ms / MINUTE);
  const level = stages.findLastIndex((s) => s.minutes <= minutes);
  return { ...course, minutes, level, room: index + 2, stage: stages[level] };
}
export const doors = Array.from({ length: 8 }, (_, i) => ({
  x: i % 2 ? 3.8 : -3.8,
  z: -4 - 6 * Math.floor(i / 2),
  room: i + 2
}));
export const number = (room) => String(room - 1).padStart(2, "0");
export const chairs = desks.map((table) => ({ x: table.x, z: table.z + 0.72, table, yaw: Math.PI }));
export function indoors(p, dx, dz) {
  const hall = p.room === 1,
    limit = hall ? 3.55 : 7.52;
  let x = clamp(p.x + dx, -limit, limit),
    z = clamp(p.z + dz, hall ? -28.4 : -7.1, limit);
  if (!hall)
    for (const table of desks) {
      if (Math.abs(x - table.x) >= 1.13 || z <= table.z - 0.71 || z >= table.z + 1.29) continue;
      if (Math.abs(p.x - table.x) >= 1.13 - 1e-6) x = p.x;
      else z = p.z;
    }
  return [x, z];
}
export function trial(course, now) {
  const gates = [
    [6.9, 5.9],
    [6.9, -5.5],
    [0, -5.5],
    [-6.9, -5.5],
    [-6.9, 5.9],
    [0, 5.9],
    [0, 0]
  ].slice(0, course.level + 3);
  return { course, gates, step: 0, now, deadline: now + 12 + course.level * 3 };
}
export function advanceTrial(run, p, elapsed) {
  if (elapsed > run.deadline) return "lost";
  const [x, z] = run.gates[run.step];
  if (Math.hypot(p.x - x, p.z - z) < 1.05) return ++run.step === run.gates.length ? "won" : "gate";
}
