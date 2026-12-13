export const MINUTE = 60_000;
export const defaults = { focus: 25, short: 5, long: 15 };
export const modes = { focus: "Odak", short: "Kısa mola", long: "Uzun mola" };

export function newRound(mode, durations) {
  const span = durations[mode] * MINUTE;
  return { mode, span, left: span, until: 0, missed: 0 };
}

export function remaining(round, now) {
  return round.until ? Math.min(round.left, Math.max(0, round.until - now)) : round.left;
}

export function toggle(round, now) {
  if (round.until) return { ...round, left: remaining(round, now), until: 0 };
  return { ...round, until: now + round.left };
}

export function clockText(ms) {
  const seconds = Math.ceil(ms / 1000);
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, "0")).join(":");
}

export function dayKey(date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].join("-");
}

export function summary(log, date) {
  const key = dayKey(date);
  const entries = log.filter(entry => dayKey(new Date(entry.end)) === key);
  return { entries, minutes: Math.floor(entries.reduce((sum, entry) => sum + entry.ms, 0) / MINUTE) };
}

export const courseName = (task = "") => task.trim().replace(/\s+/g, " ").normalize("NFC") || "Serbest çalışma";
export const courseKey = task => courseName(task).toLocaleLowerCase("tr");

export function addCourse(courses, task, ms = 0) {
  const key = courseKey(task);
  const i = courses.findIndex(c => courseKey(c.name) === key);
  if (i < 0) return [...courses, { name: courseName(task), ms }];
  if (!ms) return courses;
  return courses.with(i, { ...courses[i], ms: courses[i].ms + ms });
}

// The journal expires after seven days. Course totals are independent of that window.
export function coursesOf(state) {
  return state.courses ?? state.log.reduce((list, entry) => addCourse(list, entry.task, entry.ms), []);
}

export function finish(state, now) {
  const { round, task, log } = state;
  if (!round.until || remaining(round, now) > 0) return state;
  const end = round.until;
  const cutoff = new Date(end);
  cutoff.setDate(cutoff.getDate() - 6);
  cutoff.setHours(0, 0, 0, 0);
  const entries = log.filter(entry => entry.end >= cutoff.getTime());
  let courses = coursesOf(state);
  if (round.mode === "focus" && round.span > round.missed) {
    courses = addCourse(courses, task, round.span - round.missed);
    entries.push({ end, task, ms: round.span - round.missed });
  }
  return { ...state, courses, round: { ...round, until: 0, left: 0 }, log: entries };
}

export function nextMode(state) {
  if (state.round.mode !== "focus") return "focus";
  const end = state.log.at(-1)?.end;
  const count = summary(state.log, new Date(end)).entries.length;
  return count && count % 4 === 0 ? "long" : "short";
}

// Send remaining time so different system clocks don't shift the countdown.
export function snapshot(round, now) {
  return { mode: round.mode, span: round.span, left: remaining(round, now), running: !!round.until };
}

export function follow(round, data, now, joining) {
  const { mode, span, left, running } = data;
  if (typeof mode !== "string" || !Object.hasOwn(modes, mode) ||
      !Number.isInteger(span) || span % MINUTE || span < MINUTE || span > 99 * MINUTE ||
      !Number.isInteger(left) || left < 0 || left > span || typeof running !== "boolean") return round;
  const missed = joining || mode !== round.mode || span !== round.span || left === span
    ? span - left : round.missed;
  return { mode, span, left, until: running && left ? now + left : 0, missed };
}
