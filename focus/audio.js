let context;
let waves;
let volume;

export function unlock() {
  if (!window.AudioContext) return false;
  context ??= new AudioContext();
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

export function gameTone(start, end, duration, level) {
  if (!level || !unlock()) return;
  const t = context.currentTime;
  const tone = context.createOscillator();
  const gain = context.createGain();
  tone.frequency.setValueAtTime(start,t);
  tone.frequency.exponentialRampToValueAtTime(end,t+duration);
  gain.gain.setValueAtTime(0,t);
  gain.gain.linearRampToValueAtTime(level*.002,t+.012);
  gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
  tone.connect(gain).connect(context.destination);
  tone.start(t);
  tone.stop(t+duration+.02);
}
