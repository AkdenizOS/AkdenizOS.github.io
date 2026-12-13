import { gates } from "./gates.js";
import { olbia } from "./olbia.js";
import { boundary, areas, roads, buildings } from "./campus-data.js";
import { stops, footway } from "./campus.js";
import { doors } from "./classrooms.js";
const width = 2960,
  height = 1850,
  north = 590,
  west = -1480;
const palette = {
  trees: "#639779",
  grass: "#9bc280",
  water: "#479eb0",
  pitch: "#64af87",
  parking: "#bcc0b0",
  plaza: "#eddcb7",
  track: "#d48165"
};
let bitmap;
function baseMap() {
  if (bitmap) return bitmap;
  bitmap = document.createElement("canvas");
  bitmap.width = width;
  bitmap.height = height;
  const ctx = bitmap.getContext("2d");
  ctx.translate(-west, north);
  function path(p) {
    ctx.beginPath();
    for (let i = 0; i < p.length; i += 2) ctx.lineTo(p[i + 1], -p[i]);
  }
  function fill(p, c) {
    path(p);
    ctx.fillStyle = c;
    ctx.fill();
  }
  fill(boundary, "#aed09a");
  ctx.clip();
  for (const a of areas) fill(a.p, palette[a.type]);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const b of roads) {
    path(b.p);
    ctx.strokeStyle = footway(b) ? "#eee4bc" : "#fbf6e6";
    ctx.lineWidth = Math.max(3, b.w);
    ctx.stroke();
  }
  for (const b of [...buildings, ...olbia]) fill(b.p, "#586e79");
  for (const g of gates) for (const b of g.supports) fill(b.p, "#304458");
  return bitmap;
}
function dot(ctx, x, y, color, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}
export function drawRadar(ctx, p, players, colors, angle, x, z, desks, run) {
  const k = p.room ? 5 : 1.22;
  ctx.clearRect(0, 0, 200, 200);
  ctx.save();
  ctx.translate(100, 100);
  ctx.rotate(angle);
  ctx.scale(k, k);
  ctx.translate(-p.x, -p.z);
  if (!p.room) {
    ctx.save();
    ctx.rotate(Math.PI / 2);
    const u = p.z - west,
      v = north - p.x;
    ctx.drawImage(baseMap(), u - 120, v - 120, 240, 240, p.z - 120, -p.x - 120, 240, 240);
    ctx.restore();
  } else {
    ctx.fillStyle = "#c4d5bf";
    if (p.room === 1) {
      ctx.fillRect(-4, -29, 8, 33);
      ctx.fillStyle = "#f6cd79";
      for (const d of doors) ctx.fillRect(d.x - 1, d.z - 1, 2, 2);
    } else {
      ctx.fillRect(-8, -8, 16, 16);
      ctx.fillStyle = "#8b6754";
      for (const d of desks) ctx.fillRect(d.x - 0.88, d.z - 0.44, 1.76, 1);
    }
  }
  for (const b of players.values())
    if (b !== p && p.room === b.room) {
      dot(ctx, b.x, b.z, "white", 4 / k);
      dot(ctx, b.x, b.z, "#" + colors[b.id].toString(16).padStart(6, "0"), 3 / k);
    }
  dot(ctx, x, z, "#683c1c", 5 / k);
  dot(ctx, x, z, p.room && !run ? "#50f7e2" : "#ffd948", 3.8 / k);
  ctx.translate(p.x, p.z);
  ctx.rotate(Math.PI - p.yaw);
  ctx.scale(1 / k, 1 / k);
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.lineTo(6, 6);
  ctx.lineTo(0, 3.5);
  ctx.lineTo(-6, 6);
  ctx.closePath();
  ctx.strokeStyle = "#16354a";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = "white";
  ctx.fill();
  ctx.restore();
}

export function campusMap(game, close) {
  const canvas = document.querySelector("#campusPlan"),
    ctx = canvas.getContext("2d");
  const list = document.querySelector("#places"),
    search = document.querySelector("#placeSearch");
  const scale = canvas.width / width;
  let filtered = stops;
  function mark(p, c, r) {
    const x = (p.z - west) * scale,
      y = (north - p.x) * scale;
    dot(ctx, x, y, "#fffde9", r + 3);
    dot(ctx, x, y, c, r);
  }
  function paint(target) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(baseMap(), 0, 0, canvas.width, canvas.height);
    for (const item of filtered) mark(item, "#134e62", 6);
    const p = game.position();
    mark(p.room ? stops[0] : p, "#db503c", 12);
    if (target) mark(target, "#ffa519", 15);
  }
  function go(item) {
    close();
    game.travel(item);
  }
  const key = (text) =>
    text
      .toLocaleLowerCase("tr")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replaceAll("ı", "i");
  function update() {
    const query = key(search.value.trim());
    filtered = stops.filter((s) => key(s.name).includes(query));
    list.replaceChildren();
    const pos = game.position(),
      here = pos.room ? stops[0] : pos;
    for (const item of filtered) {
      const row = document.createElement("button"),
        distance = document.createElement("small");
      distance.textContent = Math.round(Math.hypot(here.x - item.spot.x, here.z - item.spot.z)) + " m ↗";
      row.append(item.name, distance);
      row.onclick = () => go(item);
      row.onmouseenter = row.onfocus = () => paint(item);
      list.append(row);
    }
    if (!filtered.length) list.textContent = "Eşleşen yer bulunamadı.";
    paint(query ? filtered[0] : null);
  }
  search.oninput = update;
  search.onkeydown = (e) => {
    if (e.key === "Enter" && filtered.length) {
      e.preventDefault();
      go(filtered[0]);
    }
  };
  canvas.onclick = (e) => {
    const rect = canvas.getBoundingClientRect(),
      z = ((e.clientX - rect.left) * width) / rect.width + west,
      x = north - ((e.clientY - rect.top) * height) / rect.height;
    let d = 110,
      best;
    filtered.forEach((s, i) => {
      const r = Math.hypot(x - s.x, z - s.z);
      if (r < d) {
        d = r;
        best = i;
      }
    });
    if (best !== undefined) {
      const row = list.children[best];
      row.focus({ preventScroll: true });
      row.scrollIntoView({ block: "nearest" });
      paint(filtered[best]);
    }
  };
  return () => {
    search.value = "";
    update();
    list.scrollTop = 0;
  };
}
