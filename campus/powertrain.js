// Gear tops are road speeds in m/s, spaced to fit each vehicle's limit in vehicles.js.
const gearboxes = {
  1: { acceleration: 6 },
  2: { acceleration: 11, idle: 1150, launch: 1500, redline: 5200, tops: [5, 9.5, 14, 20] },
  3: { acceleration: 9.8, idle: 820, launch: 1100, redline: 4300, tops: [7.5, 13, 19, 30] }
};
const clamp = value => Math.max(0, Math.min(1, value));

// Derives crank speed and engine load from road speed, the only motion passengers receive.
export function powertrain(vehicle) {
  const box = gearboxes[vehicle];
  let gear = 0, last, pull = 0, shift = 0, rpm = box.idle || 0;
  return (speed, dt) => {
    if (dt > 0) pull += ((speed - (last ?? speed)) / dt / box.acceleration - pull) * (1 - Math.exp(-dt * 12));
    last = speed;
    // Regenerative braking loads an electric motor as much as acceleration does.
    if (vehicle === 1) return { rpm: 0, load: clamp(Math.abs(pull)) };
    shift = Math.max(0, shift - dt);
    const { tops, idle, launch, redline } = box;
    let next = gear;
    while (next < tops.length - 1 && speed > tops[next] * .99) next++;
    while (next && speed < tops[next - 1] * .78) next--;
    if (next !== gear) {
      gear = next;
      shift = .16;
    }
    const cruise = speed > .3 ? .22 + .18 * speed / tops.at(-1) : 0;
    const load = shift ? .04 : pull < -.08 ? 0 : clamp(cruise + .75 * pull);
    // A slipping clutch holds revs up until first gear catches the engine.
    const target = Math.max(idle + launch * clamp(pull), redline * speed / tops[gear]);
    rpm += (target - rpm) * (1 - Math.exp(-dt * 14));
    return { rpm, load };
  };
}
