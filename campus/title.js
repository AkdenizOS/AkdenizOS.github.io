import { clamp } from "./world.js";
import { canDrive, castDirection, ground, stops } from "./campus.js";
import { driveStep, rigs } from "./vehicles.js";

const $ = selector => document.querySelector(selector);
const { sin, cos, hypot, atan2, PI } = Math;
const length = 7.5;
// The wave hides the whole scene around its midpoint. The next shot is set up there.
const waveTime = 1.5;

// from: bearing in degrees relative to the viewpoint's camera, then metres. 180 is beyond the player, 90 is screen right.
// camera: opening and closing [turn in radians, distance, height]. settle: seconds taken by the move.
// speed: metres per second. Riders cross the viewpoint, walkers stop there and act.
const tour = [
  { name: "Mustafa Sak Mühendislik Fakültesi", line: "Derse geç kaldın. Ama göle uğrayacak vaktin var.",
    from: [180, 15], fast: true, jump: true, pinned: true, camera: [[-0.25, 30, 15], [0.3, 4.1, 1.25]], settle: 3.6 },
  { name: "Olbia Çarşısı", line: "Bir çay içip kalkacaktın. Akşam oldu.",
    from: [210, 13], camera: [[0.35, 7.5, 3.4], [-0.45, 4.1, 1.2]], settle: 6 },
  { name: "Merkez Kütüphane", line: "Kütüphanede yer kapmak için biraz hızlı olman gerek.",
    from: [90, 22], vehicle: 1, speed: 5.5, camera: [[-0.95, 3.7, 0.7], [0.55, 5, 1.9]], settle: 7.5 },
  { name: "Üniversite Göleti", line: "Vizeler bekler, balık beklemez.",
    fish: true, camera: [[-0.35, 9, 4.5], [1, 4, 1.1]], settle: 4.5 },
  { name: "Yakut Çarşısı", line: "Sadece bakıp çıkacaktın.",
    from: [70, 17], fast: true, jump: true, camera: [[0.75, 4.4, 0.6], [0.2, 4.4, 1.3]], settle: 4 },
  { name: "İletişim Fakültesi", line: "Ders iki dakika sonra. Fakülte öbür uçta.",
    from: [90, 38], vehicle: 2, speed: 9.5, camera: [[-1.1, 4.2, 0.55], [0.6, 6.5, 2.4]], settle: 7.5 },
  { name: "Rektörlük Binası", line: "Kampüsü gezmek kolay. Park yeri bulmak zor.",
    from: [90, 36], vehicle: 3, speed: 9, camera: [[0.7, 11, 6], [-0.7, 6.4, 1.3]], settle: 7 }
].map(shot => ({ ...stops.find(s => s.name === shot.name).spot, ...shot }));

function splitTitle() {
  return [...document.querySelectorAll("#title h1 span")].flatMap(word => {
    const glyphs = [...word.textContent].map(glyph => {
      const item = document.createElement("i");
      item.textContent = glyph;
      return item;
    });
    word.replaceChildren(...glyphs);
    return glyphs;
  });
}

function wave(letters) {
  // Foam arrives first and leaves last, so its crest outlines both edges.
  for (const [i, layer] of [...$("#titleWave").children].entries()) {
    layer.animate([
      { transform: "translate(-7%,112vh)", easing: "cubic-bezier(.3,.1,.3,1)" },
      { transform: "translate(-1%,-25vh)", offset: 0.38 + i * 0.04, easing: "linear" },
      { transform: "translate(1%,-32vh)", offset: 0.62 - i * 0.04, easing: "cubic-bezier(.7,0,.8,.7)" },
      { transform: "translate(7%,-185vh)" }
    ], waveTime * 1000);
  }
  for (const [i, letter] of letters.entries()) {
    letter.animate([{ translate: "0 0" }, { translate: "0 -.13em" }, { translate: "0 0" }],
      { duration: 620, delay: 260 + i * 32, easing: "ease-in-out" });
  }
}

export function titleTour({ walkStep, greet }) {
  const letters = splitTitle();
  let index = 0, time = 0, waving = false, greeted = false, leaving;

  function show(p, next, still = false) {
    index = next;
    time = still ? length : 0;
    waving = greeted = false;
    const shot = tour[index];
    const [bearing, metres] = !still && shot.from || [0, 0];
    const side = shot.angle + bearing * PI / 180;
    const x = shot.x + metres * sin(side), z = shot.z + metres * cos(side);
    const speed = shot.speed ?? (metres ? (shot.fast ? 7 : 3.5) : 0);
    Object.assign(p, {
      x, z, y: ground(x, z), jump: 0, vy: 0, landing: 0, run: 0, sprint: 0, bank: 0, waveUntil: 0,
      yaw: shot.fish ? castDirection(x, z) : metres ? side + PI : shot.angle + shot.camera[1][0],
      vx: shot.vehicle ? 0 : -sin(side) * speed, vz: shot.vehicle ? 0 : -cos(side) * speed,
      vehicle: shot.vehicle ?? 0, speed: shot.vehicle ? speed : 0, steer: 0, dive: 0, rod: shot.fish ? 1 : 0
    });
    $("#titlePlace").textContent = shot.name;
    $("#titleLine").textContent = shot.line;
  }

  function act(p, dt, elapsed) {
    const shot = tour[index];
    if (shot.fish) {
      if (p.rod === 1 && time > 2.8) p.rod = 2;
      else if (p.rod === 2 && time > 3.7) {
        p.rod = 3;
        p.caught = elapsed;
      }
    } else if (shot.vehicle) {
      driveStep(p, dt, shot.speed / rigs[shot.vehicle].limit, 0.16 * sin(time * 1.7), false, canDrive);
    } else {
      const dx = shot.x - p.x, dz = shot.z - p.z;
      const arrived = greeted || hypot(dx, dz) < (shot.fast ? 0.7 : 0.4);
      walkStep(p, dt, 0, arrived ? 0 : 1, atan2(dx, dz), shot.fast);
      if (!arrived) return;
      const facing = shot.angle + shot.camera[1][0] - p.yaw;
      p.yaw += atan2(sin(facing), cos(facing)) * (1 - Math.exp(-dt * 9));
      if (!greeted) {
        greeted = true;
        if (shot.jump) p.vy = 6.2;
        greet();
      }
    }
  }

  return {
    show,
    // Returns a function once the wave covers a departing visitor, so the game can take over unseen.
    step(p, dt, elapsed) {
      time += dt;
      if (leaving) {
        leaving.left -= dt;
        if (leaving.left <= 0) {
          const { done } = leaving;
          leaving = null;
          return done;
        }
      } else if (!waving && time >= length - waveTime / 2) {
        waving = true;
        wave(letters);
      }
      if (time >= length && !leaving) show(p, (index + 1) % tour.length);
      else {
        const steps = Math.ceil(dt * 60);
        for (let i = 0; i < steps; i++) act(p, dt / steps, elapsed);
      }
    },
    leave(done) {
      if (leaving) return;
      if (waving) leaving = { left: Math.max(0, length - time), done };
      else {
        wave(letters);
        leaving = { left: waveTime / 2, done };
      }
    },
    cancel() { leaving = null; },
    camera(p, portrait) {
      const shot = tour[index];
      const f = clamp(time / shot.settle, 0, 1);
      const eased = f * f * (3 - 2 * f);
      const [turn, near, height] = shot.camera[0].map((a, i) => a + (shot.camera[1][i] - a) * eased);
      const direction = shot.angle + turn + 0.05 * sin(time * 0.6);
      const reach = near * (portrait ? 1.3 : 1);
      const { x, z } = shot.pinned ? shot : p;
      const range = hypot(reach, height - 1.25);
      // Aim beside the player in landscape and below them in portrait to leave room for the title.
      const side = portrait ? 0 : 0.305 * range;
      const y = p.y - (shot.pinned ? p.y - ground(shot.x, shot.z) : 0);
      return {
        eye: [x + reach * sin(direction), y + height, z + reach * cos(direction)],
        aim: [x - side * cos(direction), y + (portrait ? 1.3 - 0.36 * range : 1.3), z + side * sin(direction)]
      };
    }
  };
}
