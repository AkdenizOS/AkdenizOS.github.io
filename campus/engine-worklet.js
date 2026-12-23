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
  const cylinders = spec.firing.map((offset, i) => ({ phase: (1 - offset) % 1, strength: spec.strength[i], late: 0 }));
  const pipe = new Float32Array(Math.round(spec.pipe * sampleRate));
  const [bodyA, bodyB, bodyC] = spec.body.map(([hertz, q]) => resonator(hertz, q));
  const [gainA, gainB, gainC] = spec.body.map(([, , gain]) => gain * 2);
  const airbox = resonator(310, 1.6), tappet = resonator(3400, 2.2);
  const wall = smoothing(1500), rumble = smoothing(150);
  const tickFade = 1 - 900 / sampleRate, bangFade = 1 - 260 / sampleRate;
  let slot = 0, echo = 0, soft = 0, softer = 0, dc = 0, breath = 0, tick = 0, cam = 0, gearing = 0, bang = 0, road = 0;
  let burn = 0, swell = 0, tail = 0;
  return (samples, rpm, load, speed) => {
    const cycle = rpm / 120 / sampleRate;
    const pace = 1 / (.0004 + .007 * 120 / Math.max(rpm, 300)) / sampleRate, fade = Math.exp(-pace);
    const overrun = spec.pops && load < .06 && rpm > 2300;
    const spread = spec.jitter * (1.7 - load), force = .44 + .56 * load, grain = .18 + .5 * load;
    const open = smoothing(spec.muffler[0] + (spec.muffler[1] - spec.muffler[0]) * load + rpm * .06);
    const intake = spec.intake * (.12 + load) * 2, valves = spec.valves * 6, camStep = cycle * spec.firing.length * 2;
    const drive = spec.drive * (.62 + .38 * load + Math.min(rpm, 6000) * .00005);
    const whine = spec.whine * Math.min(1, speed / 8), tyre = spec.tyre * speed / 6;
    for (let i = 0; i < samples.length; i++) {
      let suction = 0;
      for (const c of cylinders) {
        c.phase += cycle;
        if (c.phase >= 1 + c.late) {
          c.phase -= 1;
          // No two burns match. Idle mixture is the least regular.
          c.late = noise() * spread * .035;
          burn += c.strength * force * (1 + noise() * spread);
          if (overrun && Math.random() < .07) bang = 1;
        }
        const stroke = c.phase < .5 ? c.phase + .5 : c.phase - .5;
        if (stroke < .25) suction += 64 * stroke * (.25 - stroke);
      }
      // Recurrences for x and x² times exp(-x) shape each blowdown pulse and its rarefaction.
      tail = fade * (tail + pace * (2 * swell + pace * burn));
      swell = fade * (swell + pace * burn);
      burn *= fade;
      let pressure = Math.E * (swell - .2 * tail) * (1 + noise() * grain);
      if (bang > .001) {
        pressure += bang * noise() * 1.1;
        bang *= bangFade;
      }
      // The open pipe end returns each pulse inverted, with its highs lost to the walls.
      echo += wall * (pipe[slot] - echo);
      const exhaust = pressure - spec.reflection * echo;
      pipe[slot] = exhaust;
      if (++slot === pipe.length) slot = 0;
      soft += open * (exhaust - soft);
      softer += open * (soft - softer);
      let sound = softer + bodyA(softer) * gainA + bodyB(softer) * gainB + bodyC(softer) * gainC;
      // Throttle opens the airbox, letting pulsed intake hiss through.
      const white = noise();
      breath += .25 * (white - breath);
      sound += airbox(suction * (breath + .3)) * intake;
      // Two valve seats per cylinder close in every cycle.
      cam += camStep;
      if (cam >= 1) {
        cam -= 1;
        tick = .6 + .4 * Math.random();
      }
      tick *= tickFade;
      sound += tappet(white * tick) * valves;
      if (whine) {
        gearing = (gearing + speed * 47 / sampleRate) % 1;
        sound += Math.sin(tau * gearing) * whine;
      }
      dc += .0012 * (sound - dc);
      road += rumble * (white - road);
      samples[i] = Math.tanh((sound - dc) * drive) * spec.trim + road * tyre;
    }
  };
}

// Hub motor with 15 pole pairs on a 12.3 cm wheel. Torque ripples six times per electrical cycle.
function electric() {
  const hum = smoothing(420), grit = resonator(780, .8), deck = resonator(165, 4);
  let electrical = 0, wheel = 0, rough = 0;
  return (samples, rpm, load, speed) => {
    // A parked scooter is silent.
    if (speed < .01) return;
    const turn = speed / (tau * .123), pace = Math.min(1, speed / 10);
    const level = (.03 + .1 * load) * Math.min(1, speed / 1.2);
    for (let i = 0; i < samples.length; i++) {
      electrical = (electrical + turn * 15 / sampleRate) % 1;
      wheel = (wheel + turn / sampleRate) % 1;
      const a = tau * electrical, eccentric = 1 + .16 * Math.sin(tau * wheel), white = noise();
      const whine = Math.sin(a) * .2 + Math.sin(2 * a) * .3 + Math.sin(6 * a + .35 * Math.sin(a)) * .36 +
        Math.sin(12 * a) * .1 + Math.sin(18 * a) * .035;
      rough += hum * (white - rough);
      samples[i] = eccentric * (whine * level + (rough * .16 + grit(white) * .045 + deck(white) * .2) * pace);
    }
  };
}

// Brake pads hiss with wheel speed. Sliding rubber sticks and slips, which gives a rough, wandering howl.
function tyres(vehicle) {
  const pads = resonator(vehicle === 1 ? 2900 : 2100, .9), rotor = resonator(520, 1.1);
  const howl = resonator(930, 2.2), edge = resonator(1950, 2.4), scrub = resonator(1250, .8);
  const wander = smoothing(5), radius = vehicle === 1 ? .123 : .297;
  let wheel = 0, front = 0, rear = 0, drift = 0, chatter = 0;
  return (brake, slip, speed) => {
    if (brake + slip < .002) return 0;
    const white = noise();
    wheel = (wheel + speed / (tau * radius) / sampleRate) % 1;
    drift += wander * (noise() - drift);
    chatter += .02 * (white - chatter);
    const pitch = 720 + 190 * slip + drift * 2600;
    front = (front + pitch / sampleRate) % 1;
    rear = (rear + pitch * 1.17 / sampleRate) % 1;
    const rubber = Math.tanh(2.5 * Math.sin(tau * front)) + .7 * Math.tanh(2.5 * Math.sin(tau * rear));
    const cry = (howl(rubber) + .5 * edge(rubber)) * (.8 + 2.5 * chatter) + scrub(white) * .7;
    const grip = (pads(white) * .32 + rotor(white) * .3) * (1 + .3 * Math.sin(tau * wheel));
    return cry * .11 * slip ** 1.4 + grip * brake * Math.min(1, speed / 11);
  };
}

const describe = names => names.map(name => ({ name, defaultValue: 0, automationRate: "k-rate" }));

registerProcessor("vehicle-tyres", class extends AudioWorkletProcessor {
  static parameterDescriptors = describe(["brake", "slip", "speed"]);
  constructor({ processorOptions: { vehicle } }) {
    super();
    this.render = tyres(vehicle);
    this.port.onmessage = ({ data }) => { this.end = data; };
  }
  process(_, [[samples]], { brake: [brake], slip: [slip], speed: [speed] }) {
    for (let i = 0; i < samples.length; i++) samples[i] = this.render(brake, slip, speed);
    return !(currentTime > this.end);
  }
});

registerProcessor("vehicle-engine", class extends AudioWorkletProcessor {
  static parameterDescriptors = describe(["rpm", "load", "speed"]);
  constructor({ processorOptions: { vehicle } }) {
    super();
    this.render = vehicle === 1 ? electric() : combustion(engines[vehicle]);
    this.port.onmessage = ({ data }) => { this.end = data; };
  }
  process(_, [[samples]], { rpm: [rpm], load: [load], speed: [speed] }) {
    this.render(samples, rpm, load, speed);
    return !(currentTime > this.end);
  }
});
