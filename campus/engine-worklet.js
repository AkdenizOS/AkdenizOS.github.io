// Physical engine model. Each cylinder fires a pressure pulse into a reflecting exhaust pipe,
// so pitch, throb and growl follow crank speed and load together.
const engines = {
  // Uneven 270 degree parallel twin with short, open pipes.
  2: {
    firing: [0, .375], strength: [1, .9], pipe: .0068, reflection: .6, jitter: .1,
    muffler: [950, 3800], body: [[118, 3, .4], [265, 3, .6], [690, 2.5, .6]],
    intake: .2, valves: .05, whine: 0, pops: 1, tyre: .035, drive: 1.5, trim: .3
  },
  // Inline four. Slightly unequal cylinders leave the half orders heard in a real block.
  3: {
    firing: [0, .25, .5, .75], strength: [1, .87, 1.06, .93], pipe: .0118, reflection: .5, jitter: .055,
    muffler: [750, 2600], body: [[92, 3, .35], [210, 3, .6], [480, 2.5, .75]],
    intake: .26, valves: .018, whine: .006, pops: 0, tyre: .075, drive: 1.25, trim: .34
  }
};
const tau = 2 * Math.PI;
const noise = () => Math.random() * 2 - 1;
const smoothing = hertz => 1 - Math.exp(-tau * hertz / sampleRate);

function resonator(hertz, q) {
  const w = tau * hertz / sampleRate, alpha = Math.sin(w) / (2 * q);
  const b = alpha / (1 + alpha), a1 = -2 * Math.cos(w) / (1 + alpha), a2 = (1 - alpha) / (1 + alpha);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return x => {
    const y = b * (x - x2) - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
}

function combustion(spec) {
  const cylinders = spec.firing.map((offset, i) => ({
    phase: (1 - offset) % 1, strength: spec.strength[i], age: 1, power: 0, late: 0
  }));
  const pipe = new Float32Array(Math.round(spec.pipe * sampleRate));
  const body = spec.body.map(([hertz, q, gain]) => [resonator(hertz, q), gain]);
  const airbox = resonator(310, 1.6), tappet = resonator(3400, 2.2);
  const wall = smoothing(1500), rumble = smoothing(150);
  let slot = 0, echo = 0, soft = 0, softer = 0, dc = 0, breath = 0, tick = 0, cam = 0, gearing = 0, bang = 0, road = 0;
  return (rpm, load, speed) => {
    const cycle = rpm / 120 / sampleRate;
    const rise = .0004 + .007 * 120 / Math.max(rpm, 300);
    const overrun = load < .06 && rpm > 2300;
    let pressure = 0, suction = 0;
    for (const c of cylinders) {
      c.phase += cycle;
      if (c.phase >= 1 + c.late) {
        c.phase -= 1;
        // No two burns match. Idle mixture is the least regular.
        const spread = spec.jitter * (1.7 - load);
        c.late = noise() * spread * .035;
        c.power = c.strength * (.44 + .56 * load) * (1 + noise() * spread);
        c.age = 0;
        if (overrun && spec.pops && Math.random() < .07) bang = 1;
      }
      c.age += 1 / sampleRate;
      const x = c.age / rise;
      if (x < 12) {
        const pulse = x * Math.exp(1 - x);
        pressure += c.power * (pulse - .2 * x * pulse) * (1 + noise() * (.18 + .5 * load));
      }
      const stroke = (c.phase + .5) % 1;
      if (stroke < .25) suction += Math.sin(stroke * 4 * Math.PI);
    }
    if (bang > .001) {
      pressure += bang * noise() * 1.1;
      bang *= 1 - 260 / sampleRate;
    }
    // The open pipe end returns each pulse inverted, with its highs lost to the walls.
    echo += wall * (pipe[slot] - echo);
    const exhaust = pressure - spec.reflection * echo;
    pipe[slot] = exhaust;
    slot = (slot + 1) % pipe.length;
    const open = smoothing(spec.muffler[0] + (spec.muffler[1] - spec.muffler[0]) * load + rpm * .06);
    soft += open * (exhaust - soft);
    softer += open * (soft - softer);
    let sound = softer;
    for (const [ring, gain] of body) sound += ring(softer) * gain * 2;
    // Throttle opens the airbox, letting pulsed intake hiss through.
    breath += .25 * (noise() - breath);
    sound += airbox(suction * (breath + .3)) * spec.intake * (.12 + load) * 2;
    // Two valve seats per cylinder close in every cycle.
    cam += cycle * spec.firing.length * 2;
    if (cam >= 1) {
      cam -= 1;
      tick = .6 + .4 * Math.random();
    }
    tick *= 1 - 900 / sampleRate;
    sound += tappet(noise() * tick) * spec.valves * 6;
    gearing = (gearing + speed * 47 / sampleRate) % 1;
    sound += Math.sin(tau * gearing) * spec.whine * Math.min(1, speed / 8);
    dc += .0012 * (sound - dc);
    const level = .62 + .38 * load + Math.min(rpm, 6000) * .00005;
    road += rumble * (noise() - road);
    return Math.tanh((sound - dc) * spec.drive * level) * spec.trim + road * spec.tyre * speed / 6;
  };
}

// Hub motor with 15 pole pairs on a 12.3 cm wheel. Torque ripples six times per electrical cycle.
function electric() {
  const hum = smoothing(420), grit = resonator(780, .8), deck = resonator(165, 4);
  let electrical = 0, wheel = 0, rough = 0;
  return (rpm, load, speed) => {
    const turn = speed / (tau * .123);
    electrical = (electrical + turn * 15 / sampleRate) % 1;
    wheel = (wheel + turn / sampleRate) % 1;
    const a = tau * electrical, eccentric = 1 + .16 * Math.sin(tau * wheel);
    const whine = Math.sin(a) * .2 + Math.sin(2 * a) * .3 + Math.sin(6 * a + .35 * Math.sin(a)) * .36 +
      Math.sin(12 * a) * .1 + Math.sin(18 * a) * .035;
    const pace = Math.min(1, speed / 10), white = noise();
    rough += hum * (white - rough);
    return whine * eccentric * (.03 + .1 * load) * Math.min(1, speed / 1.2) +
      (rough * .16 + grit(white) * .045 + deck(white) * .2) * pace * eccentric;
  };
}

registerProcessor("vehicle-engine", class extends AudioWorkletProcessor {
  static parameterDescriptors = ["rpm", "load", "speed"].map(name => ({ name, defaultValue: 0, automationRate: "k-rate" }));
  constructor({ processorOptions: { vehicle } }) {
    super();
    this.render = vehicle === 1 ? electric() : combustion(engines[vehicle]);
    this.port.onmessage = ({ data }) => { this.end = data; };
  }
  process(_, [[samples]], { rpm: [rpm], load: [load], speed: [speed] }) {
    for (let i = 0; i < samples.length; i++) samples[i] = this.render(rpm, load, speed);
    return !(currentTime > this.end);
  }
});
