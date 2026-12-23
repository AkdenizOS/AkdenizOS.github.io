const tau = 2 * Math.PI;

// A held horn repeats this span, so every partial must complete whole cycles within it.
export const sustain = { start: .25, end: .75 };
const grid = 1 / (sustain.end - sustain.start);

// Adds a sine by rotating a point, which avoids a trigonometric call per sample.
// Attack and decay are rates per second.
function partial(data, rate, start, hertz, strength, attack, decay = 0) {
  const angle = tau * hertz / rate, turnX = Math.cos(angle), turnY = Math.sin(angle);
  const rise = Math.exp(-attack / rate), fall = Math.exp(-decay / rate);
  const phase = attack > 1000 ? 0 : tau * Math.random();
  let x = Math.cos(phase), y = Math.sin(phase), closed = 1, level = strength;
  for (let n = Math.round(start * rate); n < data.length; n++) {
    data[n] += y * level * (1 - closed);
    const next = x * turnX - y * turnY;
    y = x * turnY + y * turnX;
    x = next;
    closed *= rise;
    level *= fall;
  }
}

// Steel disc horns: dense harmonics, a plate resonance near 2-3 kHz and slight mistuning for roughness.
function disc(data, rate, pitch, plate, level) {
  for (let i = 1; i * pitch < Math.min(9500, rate * .45); i++) {
    const hertz = grid * Math.round((i * pitch + (i > 1 ? (Math.random() * 2 - 1) * 2.6 : 0)) / grid);
    const peak = Math.exp(-(Math.log2(hertz / plate) ** 2) * 2.4);
    const strength = level * (.5 * i ** -.85 + .42 * peak) * (.8 + .4 * Math.random());
    partial(data, rate, 0, hertz, strength, 1 / (.009 + .0035 * Math.min(i, 9)));
  }
}

// Paired modes of an imperfect metal dome beat against each other as they fade.
function bell(data, rate, start, level) {
  for (const [hertz, strength, decay] of [
    [2130, .5, 6], [2137, .4, 6.5], [4870, .3, 11], [4884, .22, 12], [8020, .13, 24], [1190, .08, 18]
  ]) partial(data, rate, start, hertz, strength * level, 4000, decay);
}

export function hornSamples(vehicle, rate) {
  const data = new Float32Array(Math.ceil(rate * (vehicle === 1 ? .95 : sustain.end + .01)));
  if (vehicle === 1) {
    bell(data, rate, 0, .8);
    bell(data, rate, .13, 1);
    const fade = rate * .03;
    for (let n = 0; n < data.length; n++) data[n] *= Math.min(1, (data.length - n) / fade);
  } else {
    if (vehicle === 2) disc(data, rate, 465, 2900, 1);
    else {
      disc(data, rate, 415, 2300, 1);
      disc(data, rate, 502, 2750, .9);
    }
    let sum = 0;
    for (const value of data) sum += value ** 2;
    // Measured horns carry non-harmonic noise about 18 dB below the tone.
    const hiss = Math.sqrt(3 * sum / data.length) * 10 ** (-18 / 20);
    for (let n = 0; n < data.length; n++) data[n] += (Math.random() * 2 - 1) * hiss * Math.min(1, n / rate * 90);
  }
  let peak = 0;
  for (const value of data) peak = Math.max(peak, Math.abs(value));
  for (let n = 0; n < data.length; n++) data[n] /= peak;
  return data;
}
