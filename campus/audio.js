import { hornSamples, sustain } from "./horns.js";
import { powertrain } from "./powertrain.js";

let context;
let engineReady = false;
let waves;
let volume;

export function unlock() {
  if (!window.AudioContext) return false;
  if (!context) {
    context = new AudioContext();
    // Worklets need a secure context. Driving stays playable without engine sound elsewhere.
    context.audioWorklet?.addModule(new URL("./engine-worklet.js", import.meta.url))
      .then(() => { engineReady = true; }, console.warn);
  }
  if (context.state === "suspended") context.resume();
  return true;
}

export function chime() {
  if (!context) return;
  [523.25, 659.25, 783.99].forEach((pitch, index) => {
    const start = context.currentTime + index * .21;
    const tone = context.createOscillator();
    const gain = context.createGain();
    tone.frequency.value = pitch;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(.14, start + .025);
    gain.gain.exponentialRampToValueAtTime(.0001, start + 1.6);
    tone.connect(gain).connect(context.destination);
    tone.start(start);
    tone.stop(start + 1.65);
  });
}

export function setVolume(level) {
  if (volume) volume.gain.setTargetAtTime(level / 100, context.currentTime, .1);
}

export function toggleWaves(level) {
  if (!unlock()) return false;
  if (waves) {
    setVolume(0);
    waves.stop(context.currentTime + .5);
    waves = volume = null;
    return false;
  }
  // A stereo noise loop with a slow swell. No audio files or per-frame work.
  const rate = context.sampleRate;
  const buffer = context.createBuffer(2, rate * 18, rate);
  for (let channel = 0; channel < 2; channel++) {
    const samples = buffer.getChannelData(channel);
    let low = 0;
    for (let i = 0; i < samples.length; i++) {
      const phase = 2 * Math.PI * i / samples.length;
      const swell = (1 + Math.sin(phase * 3 + .6 * Math.sin(phase) + channel * .25)) / 2;
      const noise = Math.random() * 2 - 1;
      low += (.05 + swell * .08) * (noise - low);
      samples[i] = low * (.1 + .38 * swell) + noise * .023 * swell;
    }
  }
  waves = context.createBufferSource();
  waves.buffer = buffer;
  waves.loop = true;
  volume = context.createGain();
  volume.gain.value = 0;
  setVolume(level);
  waves.connect(volume).connect(context.destination);
  waves.start();
  return true;
}

// Game sounds share the context but keep their own level and lifetime.
let gameLevel = .35;
let bus, engine, rubber, air, previousVehicle = 0, previousFoot, previousLanding;
// Other drivers' engines and every sounding horn, keyed by player. "self" is the local horn.
const traffic = new Map();
const horns = new Map();
const earshot = 48;
const sounds = new Map();
const mutedEffects = new Set();

export function setEffectEnabled(effect, enabled) {
  if (enabled) mutedEffects.delete(effect);
  else {
    mutedEffects.add(effect);
    if (effect === "engine") {
      quietEngine();
      quietTraffic();
    }
    if (effect === "horn") quietHorns();
    if (effect === "brake") quietTyres();
    if (effect === "wind") quietWind();
  }
}

function output() {
  if (!bus) {
    bus = context.createGain();
    bus.gain.value = gameLevel;
    bus.connect(context.destination);
  }
  return bus;
}

export function setGameVolume(percent) {
  gameLevel = Math.max(0, Math.min(100, percent)) / 100;
  if (!gameLevel) stopGameAudio();
  else if (bus) bus.gain.setTargetAtTime(gameLevel, context.currentTime, .015);
}

function tone(start, end, duration, level, hold = 0) {
  const t = context.currentTime;
  const source = context.createOscillator();
  const gain = context.createGain();
  source.type = hold ? "triangle" : "sine";
  source.frequency.setValueAtTime(start, t);
  source.frequency.exponentialRampToValueAtTime(end, t + duration);
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(level, t + .012);
  if (hold) gain.gain.setValueAtTime(level, t + hold);
  gain.gain.exponentialRampToValueAtTime(.00001, t + duration);
  source.connect(gain).connect(output());
  source.start(t);
  source.stop(t + duration + .01);
}

export function gameTone(effect, start, end, duration) {
  if (!mutedEffects.has(effect) && gameLevel && context?.state === "running") tone(start, end, duration, .2);
}

// Sound starts at once but lasts at least a short beep, so a quick tap is still heard.
export function hornOn(id, vehicle, near = 1) {
  if (mutedEffects.has("horn") || !gameLevel || context?.state !== "running") return;
  hornOff(id);
  const kind = "horn" + vehicle;
  if (!sounds.has(kind)) {
    const samples = hornSamples(vehicle, context.sampleRate);
    const buffer = context.createBuffer(1, samples.length, context.sampleRate);
    buffer.copyToChannel(samples, 0);
    sounds.set(kind, buffer);
  }
  const t = context.currentTime;
  const source = context.createBufferSource();
  const press = context.createGain();
  const place = placement(near);
  source.buffer = sounds.get(kind);
  source.connect(press).connect(place.haze);
  if (vehicle === 1) press.gain.value = .3;
  else {
    press.gain.value = .5;
    // The diaphragm speaks slightly flat and settles as its contact finds a rhythm.
    source.playbackRate.setValueAtTime(.978, t);
    source.playbackRate.setTargetAtTime(1, t, .017);
    source.loop = true;
    source.loopStart = sustain.start;
    source.loopEnd = sustain.end;
    // Ground and nearby walls answer an outdoor horn, and still ring after its release.
    for (const [seconds, level] of [[.019, .2], [.043, .13], [.071, .08]]) {
      const delay = context.createDelay(.1), echo = context.createGain();
      delay.delayTime.value = seconds;
      echo.gain.value = level;
      press.connect(delay).connect(echo).connect(place.haze);
    }
  }
  source.start(t);
  // A lost release message must not leave a horn sounding.
  const timer = setTimeout(hornOff, 4000, id);
  horns.set(id, { source, press, place, timer, bell: vehicle === 1, start: t });
}

export function hornOff(id) {
  const voice = horns.get(id);
  if (!voice) return;
  horns.delete(id);
  clearTimeout(voice.timer);
  // A struck bell rings out by itself.
  if (voice.bell) return;
  const end = Math.max(context.currentTime, voice.start + .16);
  voice.press.gain.setTargetAtTime(0, end, .02);
  voice.source.stop(end + .2);
}

function quietHorns() {
  for (const id of [...horns.keys()]) hornOff(id);
}

// Bake the soft impact and shoe scuff once. Each hit only needs a short source.
function contact(rate, level) {
  if (!sounds.has("step")) {
    const size = Math.ceil(context.sampleRate * .17);
    const buffer = context.createBuffer(1, size, context.sampleRate);
    const data = buffer.getChannelData(0);
    let low = 0;
    for (let i = 0; i < size; i++) {
      const t = i / context.sampleRate;
      low += (Math.random() * 2 - 1 - low) * .12;
      const body = Math.sin(2 * Math.PI * (142 - 295 * t) * t) * .38;
      data[i] = (body + low) * Math.min(1, t * 350) * Math.exp(-39 * t);
    }
    sounds.set("step", buffer);
  }
  const source = context.createBufferSource();
  source.buffer = sounds.get("step");
  source.playbackRate.value = rate;
  const gain = context.createGain();
  gain.gain.value = level;
  source.connect(gain).connect(output());
  source.start();
}

function worklet(processor, vehicle, destination) {
  const source = new AudioWorkletNode(context, processor, {
    numberOfInputs: 0, outputChannelCount: [1], processorOptions: { vehicle }
  });
  const gain = context.createGain();
  gain.gain.value = 0;
  gain.gain.setTargetAtTime(1, context.currentTime, .04);
  source.connect(gain).connect(destination);
  return { source, gain, delay: 0 };
}

function silence(voice) {
  voice.gain.gain.setTargetAtTime(0, context.currentTime, .018);
  voice.source.port.postMessage(context.currentTime + .15);
}

function set(voice, name, value, time) {
  voice.source.parameters.get(name).setTargetAtTime(value, context.currentTime, time);
}

// Smooth changes at audio rate, even when rendering at a low frame rate.
function due(voice, dt) {
  voice.delay -= dt;
  if (voice.delay > 0) return false;
  voice.delay = .04;
  return true;
}

// Distance dulls a sound as well as quieting it.
const clarity = near => 1400 + 16000 * near;

function placement(near) {
  const haze = context.createBiquadFilter(), level = context.createGain(), pan = context.createStereoPanner();
  haze.frequency.value = clarity(near);
  level.gain.value = near;
  haze.connect(level).connect(pan).connect(output());
  return { haze, level, pan };
}

function locate({ haze, level, pan }, near, side) {
  const t = context.currentTime;
  haze.frequency.setTargetAtTime(clarity(near), t, .05);
  level.gain.setTargetAtTime(near, t, .05);
  pan.pan.setTargetAtTime(side, t, .05);
}

export const nearness = distance => Math.max(0, 1 - distance / earshot) ** 2;

function quietEngine() {
  if (engine) silence(engine);
  engine = null;
}

function quietTyres() {
  if (rubber) silence(rubber);
  rubber = null;
}

function quietTraffic() {
  for (const voice of traffic.values()) silence(voice);
  traffic.clear();
}

function quietWind() {
  if (!air) return;
  air.gain.gain.setTargetAtTime(0, context.currentTime, .12);
  air.source.stop(context.currentTime + .7);
  air = null;
}

function wind(speed) {
  if (!air) {
    const size = context.sampleRate * 3;
    const buffer = context.createBuffer(1, size, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < size; i++) data[i] = Math.random() * 2 - 1;
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    source.buffer = buffer;
    source.loop = true;
    filter.type = "bandpass";
    filter.Q.value = .6;
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(output());
    source.start();
    air = { source, filter, gain };
  }
  const t = context.currentTime;
  air.filter.frequency.setTargetAtTime(220 + speed * 9, t, .15);
  air.gain.gain.setTargetAtTime(Math.min(.42, .03 + speed * .0045), t, .15);
}

export function stopGameAudio() {
  quietEngine();
  quietTyres();
  quietTraffic();
  quietHorns();
  quietWind();
  if (bus) bus.gain.setTargetAtTime(0, context.currentTime, .008);
  bus = previousVehicle = previousFoot = previousLanding = undefined;
}

function ignite(vehicle, destination, flare = 0) {
  return { ...worklet("vehicle-engine", vehicle, destination), vehicle, step: powertrain(vehicle), flare };
}

function rev(voice, speed, dt, doppler = 1) {
  const { rpm, load } = voice.step(speed, dt);
  voice.flare = Math.max(0, voice.flare - dt);
  if (!due(voice, dt)) return;
  // A fresh start revs past idle before settling.
  set(voice, "rpm", (voice.flare ? rpm * 1.9 : rpm) * doppler, voice.flare ? .12 : .035);
  set(voice, "load", voice.flare ? .5 : load, .04);
  set(voice, "speed", speed * doppler, .05);
}

function motor(vehicle, speed, dt, starting) {
  if (!engineReady) return;
  engine ??= ignite(vehicle, output(), starting ? .45 : 0);
  rev(engine, speed, dt);
}

// Sideways pull in m/s² where each vehicle's tyres begin to slide. A kick scooter never gets there.
const slide = [0, Infinity, 22, 19];

function grip({ vehicle, yaw, braking }, speed, dt) {
  if (!engineReady) return;
  rubber ??= { ...worklet("vehicle-tyres", vehicle, output()), yaw, pull: 0 };
  const turned = Math.atan2(Math.sin(yaw - rubber.yaw), Math.cos(yaw - rubber.yaw));
  rubber.yaw = yaw;
  if (dt > 0) rubber.pull += (speed * Math.abs(turned) / dt - rubber.pull) * (1 - Math.exp(-dt * 9));
  if (!due(rubber, dt)) return;
  const skid = braking && vehicle !== 1 ? Math.max(0, speed - 7) / 22 : 0;
  const slip = Math.min(1, Math.max(0, (rubber.pull - slide[vehicle]) / 18) + skid);
  set(rubber, "brake", braking ? 1 : 0, .03);
  set(rubber, "slip", slip, .06);
  set(rubber, "speed", speed, .04);
}

// Drivers carry position and velocity. The listener adds the camera angle, which decides left and right.
export function trafficAudio(drivers, listener, dt, limit) {
  if (!gameLevel || context?.state !== "running") return;
  const heard = new Map();
  for (const driver of drivers) {
    const dx = driver.x - listener.x, dz = driver.z - listener.z;
    const distance = Math.hypot(dx, dz);
    if (distance >= earshot) continue;
    const reach = Math.max(distance, 4);
    const side = .85 * (dx * Math.cos(listener.angle) - dz * Math.sin(listener.angle)) / reach;
    const parting = v => (v.vx * dx + v.vz * dz) / reach;
    heard.set(driver.id, {
      driver, distance, side, near: nearness(distance),
      doppler: (343 + parting(listener)) / (343 + parting(driver))
    });
  }
  for (const [id, voice] of horns) {
    if (id === "self") continue;
    const spot = heard.get(id);
    if (spot) locate(voice.place, spot.near, spot.side);
    else hornOff(id);
  }
  if (!engineReady || mutedEffects.has("engine")) return;
  // Each voice costs audio time, so distant parked engines are left out.
  // A sounding engine holds its place against a slightly nearer one.
  const rank = ({ driver, distance }) => distance - (traffic.has(driver.id) ? 4 : 0);
  const chosen = new Map([...heard]
    .filter(([, { driver, distance }]) => distance < 18 || Math.abs(driver.speed) > .3)
    .sort((a, b) => rank(a[1]) - rank(b[1])).slice(0, limit));
  for (const [id, voice] of traffic) {
    if (chosen.get(id)?.driver.vehicle === voice.vehicle) continue;
    silence(voice);
    traffic.delete(id);
  }
  for (const [id, { driver, near, side, doppler }] of chosen) {
    let voice = traffic.get(id);
    if (!voice) {
      const place = placement(near);
      voice = { ...ignite(driver.vehicle, place.haze), place };
      traffic.set(id, voice);
    }
    locate(voice.place, near * .85, side);
    rev(voice, Math.abs(driver.speed), dt, doppler);
  }
}

export function gameAudio(player, dt) {
  if (!gameLevel || context?.state !== "running") return;
  const { vehicle, speed, step, jump, landing, sprint, room, seat } = player;
  const starting = previousVehicle !== undefined && vehicle !== previousVehicle;
  if (vehicle !== previousVehicle) {
    quietEngine();
    quietTyres();
    if (starting && !mutedEffects.has("doors")) {
      contact(vehicle ? .71 : .92, .83);
      tone(vehicle ? 260 : 435, vehicle ? 435 : 260, .145, .085);
    }
    previousVehicle = vehicle;
  }
  // Foot contact in students.js happens at quarter and three-quarter stride.
  const foot = Math.cos(step) < 0;
  if (player.flying && !mutedEffects.has("wind")) wind(Math.hypot(player.vx, player.vz));
  else quietWind();
  if (vehicle) {
    const pace = Math.abs(speed);
    if (!mutedEffects.has("engine")) motor(vehicle, pace, dt, starting);
    if (!mutedEffects.has("brake")) grip(player, pace, dt);
  } else if (!seat && !jump) {
    if (landing > previousLanding) {
      if (!mutedEffects.has("landing")) contact(.74, .99);
    } else if (foot !== previousFoot && previousFoot !== undefined && player.run > .1 &&
               !mutedEffects.has(sprint > .5 ? "run" : "walk")) {
      contact((room ? 1.18 : 1) * (foot ? .96 : 1.04), .12 + .08 * sprint);
    }
  }
  previousFoot = foot;
  previousLanding = landing;
}
