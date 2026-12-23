const tau = 2 * Math.PI;

// Steel disc horns: dense harmonics, a plate resonance near 2-3 kHz and slight mistuning for roughness.
function disc(data, rate, pitch, plate, length, level) {
  for (let i = 1; i * pitch < Math.min(9500, rate * .45); i++) {
    const hertz = i * pitch + (i > 1 ? (Math.random() * 2 - 1) * 2.6 : 0);
    const peak = Math.exp(-(Math.log2(hertz / plate) ** 2) * 2.4);
    const strength = level * (.5 * i ** -.85 + .42 * peak) * (.8 + .4 * Math.random());
    const attack = .009 + .0035 * Math.min(i, 9), start = Math.random();
    let phase = start;
    for (let n = 0; n < data.length; n++) {
      const t = n / rate;
      // The diaphragm speaks slightly flat and settles as its contact finds a rhythm.
      phase += hertz * (1 - .022 * Math.exp(-t * 60)) / rate;
      const release = t < length ? 1 : Math.exp(-(t - length) * (48 + 5 * i));
      data[n] += Math.sin(tau * phase) * strength * (1 - Math.exp(-t / attack)) * release;
    }
  }
}

// Paired modes of an imperfect metal dome beat against each other as they fade.
function bell(data, rate, start, level) {
  for (const [hertz, strength, decay] of [
    [2130, .5, 6], [2137, .4, 6.5], [4870, .3, 11], [4884, .22, 12], [8020, .13, 24], [1190, .08, 18]
  ]) {
    for (let n = Math.round(start * rate); n < data.length; n++) {
      const t = n / rate - start;
      data[n] += Math.sin(tau * hertz * t) * strength * level * Math.exp(-decay * t) * Math.min(1, t * 2500);
    }
  }
}

export function hornSamples(vehicle, rate) {
  const data = new Float32Array(Math.ceil(rate * (vehicle === 1 ? .95 : vehicle === 2 ? .5 : .65)));
  if (vehicle === 1) {
    bell(data, rate, 0, .8);
    bell(data, rate, .13, 1);
  } else {
    const length = vehicle === 2 ? .27 : .4;
    if (vehicle === 2) disc(data, rate, 465, 2900, length, 1);
    else {
      disc(data, rate, 415, 2300, length, 1);
      disc(data, rate, 502, 2750, length, .9);
    }
    let sum = 0;
    for (let n = 0; n < length * rate; n++) sum += data[n] ** 2;
    // Measured horns carry non-harmonic noise about 18 dB below the tone.
    const hiss = Math.sqrt(3 * sum / (length * rate)) * 10 ** (-18 / 20);
    for (let n = 0; n < data.length; n++) {
      const t = n / rate;
      data[n] += (Math.random() * 2 - 1) * hiss * Math.min(1, t * 90) * (t < length ? 1 : Math.exp(-(t - length) * 60));
    }
    // Ground and nearby walls answer an outdoor horn. Read backwards so echoes stay single.
    for (let n = data.length - 1; n >= 0; n--) {
      for (const [delay, gain] of [[.019, .2], [.043, .13], [.071, .08]]) data[n] += (data[n - Math.round(delay * rate)] || 0) * gain;
    }
  }
  const fade = rate * .03;
  let peak = 0;
  for (const value of data) peak = Math.max(peak, Math.abs(value));
  for (let n = 0; n < data.length; n++) data[n] *= Math.min(1, (data.length - n) / fade) / peak;
  return data;
}
