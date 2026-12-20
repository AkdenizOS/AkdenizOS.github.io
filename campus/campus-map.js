import { colors } from "./students.js";
import { number } from "./classrooms.js";
import { gates } from "./gates.js";
import { olbia } from "./olbia.js";
import { boundary, areas, roads, buildings } from "./campus-data.js";
import { stops, footway } from "./campus.js";
const width = 2960,
  height = 1850,
  north = 590,
  west = -1480;
const palette = {
  land: "#aed09a",
  path: "#eee4bc",
  road: "#fbf6e6",
  building: "#586e79",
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
  drawMap(ctx, palette);
  return bitmap;
}
function drawMap(ctx, colors) {
  function path(p) {
    ctx.beginPath();
    for (let i = 0; i < p.length; i += 2) ctx.lineTo(p[i + 1], -p[i]);
  }
  function fill(p, c) {
    path(p);
    ctx.fillStyle = c;
    ctx.fill();
  }
  fill(boundary, colors.land);
  ctx.clip();
  for (const a of areas) fill(a.p, colors[a.type]);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const b of roads) {
    path(b.p);
    ctx.strokeStyle = footway(b) ? colors.path : colors.road;
    ctx.lineWidth = Math.max(3, b.w);
    ctx.stroke();
  }
  for (const b of [...buildings, ...olbia]) {
    fill(b.p, colors.building);
    if (colors.outline) {
      ctx.closePath();
      ctx.lineWidth = 0.9;
      ctx.strokeStyle = colors.outline;
      ctx.stroke();
    }
  }
  for (const g of gates) for (const b of g.supports) fill(b.p, "#304458");
}
function dot(ctx, x, y, color, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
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
    const here = mapPoint(game.position());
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

const streets = {
  land: "#55735e", trees: "#325b51", grass: "#628461", water: "#387c99",
  pitch: "#508674", parking: "#586671", plaza: "#9e967d", track: "#975c50",
  path: "#c5bb99", road: "#adb5b6", building: "#344253", outline: "#8998a3"
};

function mapPoint(p) {
  return p.room ? stops[0] : p;
}

// Cluster in screen pixels so passengers and nearby walkers share a readable marker.
function playerLayer(layer, nameOf) {
  const pins = new Map();
  const detail = nameOf && document.querySelector("#mapNames");
  let selected, w = 0, h = 0;
  new ResizeObserver(([{ contentRect }]) => {
    w = contentRect.width;
    h = contentRect.height;
    if (!w) {
      layer.replaceChildren();
      pins.clear();
      selected = undefined;
      if (detail) show("");
    }
  }).observe(layer);
  function show(text) {
    if (detail.textContent !== text) detail.textContent = text;
    if (detail.hidden !== !text) detail.hidden = !text;
  }
  return (self, players, left, top, span, depth) => {
    if (!w || (players.size < 2 && !pins.size)) return;
    const groups = new Map();
    const here = mapPoint(self);
    for (const p of players.values()) {
      if (p === self) continue;
      const pos = mapPoint(p);
      let x = (pos.z - left) * w / span, y = (top - pos.x) * h / depth;
      if (x < 0 || x > w || y < 0 || y > h) continue;
      if (!detail) {
        // Leave space for the heading arrow even when sharing a vehicle.
        const dx = x - w / 2, dy = y - h / 2;
        const d = Math.hypot(dx, dy);
        if (d < 19) {
          x = w / 2 + (d ? 19 * dx / d : 0);
          y = h / 2 + (d ? 19 * dy / d : -19);
        }
      }
      let group;
      for (const g of groups.values()) {
        if (Math.hypot(g.x - x, g.y - y) < (detail ? 21 : 13)) {
          group = g;
          break;
        }
      }
      if (group) group.members.push(p);
      else groups.set(p.id, { x, y, members: [p] });
    }
    for (const [id, pin] of pins) {
      if (groups.has(id)) continue;
      pin.remove();
      pins.delete(id);
    }
    if (detail && !groups.has(selected)) {
      selected = undefined;
      show("");
    }
    for (const [id, { x, y, members }] of groups) {
      let pin = pins.get(id);
      if (!pin) {
        pin = document.createElement(detail ? "button" : "span");
        pin.className = "mapPlayer";
        pin.style.setProperty("--player", "#" + colors[id].toString(16).padStart(6, "0"));
        if (detail) {
          pin.setAttribute("aria-controls", detail.id);
          pin.onclick = () => {
            selected = selected === id ? undefined : id;
            show(selected === id ? pin.title : "");
          };
        }
        layer.append(pin);
        pins.set(id, pin);
      }
      const count = members.length > 1 ? String(members.length) : "";
      if (pin.textContent !== count) pin.textContent = count;
      const move = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
      if (pin.style.transform !== move) pin.style.transform = move;
      if (!detail) continue;
      const label = members.map(p => {
        const location = p.room > 1 ? "Derslik " + number(p.room) : p.room ? "Mühendislik koridoru" :
          Math.round(Math.hypot(here.x - p.x, here.z - p.z)) + " m";
        return nameOf(p.id) + " · " + location;
      }).join("\n");
      if (pin.title !== label) {
        pin.title = label;
        pin.setAttribute("aria-label", label);
      }
      if (pin.getAttribute("aria-pressed") !== String(selected === id)) pin.setAttribute("aria-pressed", selected === id);
      if (selected === id) show(label);
    }
  };
}

export function setupMapOverlay(players, nameOf) {
  const atlas = document.querySelector("#atlas"), page = document.querySelector("#mapPage");
  const peers = document.querySelector("#mapPeers"), own = document.querySelector("#mapSelf");
  const fullLayer = playerLayer(peers, nameOf);
  const map = document.createElement("button");
  map.id = "miniMap";
  map.hidden = true;
  map.title = "Kampüs haritasını aç (M)";
  map.setAttribute("aria-label", map.title);
  map.setAttribute("aria-controls", "atlas");
  map.innerHTML = `
    <span class="streets">
      <canvas width="960" height="640"></canvas>
      <span class="sight" aria-hidden="true"></span>
      <span class="miniPeers" aria-hidden="true"></span>
      <svg class="heading" viewBox="0 0 32 32" aria-hidden="true">
        <path d="M16 2 29 28 16 22 3 28Z"/>
      </svg>
    </span>
    <span class="mapInfo">© OpenStreetMap
      <svg class="sun" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="5" fill="currentColor"/>
        <path d="M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>
      </svg>
      <svg class="moon" viewBox="0 0 24 24" aria-hidden="true">
        <path fill="currentColor" d="M21 14A10 10 0 0 1 10 3a9.5 9.5 0 1 0 11 11Z"/>
      </svg>
      <time></time>
    </span>`;
  const opener = document.querySelector("#atlasOpen");
  map.onclick = () => opener.click();
  document.querySelector("#cove").append(map);
  const canvas = map.querySelector("canvas"), ctx = canvas.getContext("2d");
  const miniLayer = playerLayer(map.querySelector(".miniPeers"));
  const sight = map.querySelector(".sight"), heading = map.querySelector(".heading"), time = map.querySelector("time");
  const small = matchMedia("(max-width:900px), (max-height:580px), (pointer:coarse)");
  let tileX, tileZ, x, z, yaw, view, minute, last = -Infinity;
  return (p, lighting, cameraYaw) => {
    const hide = !!p.room || small.matches;
    if (map.hidden !== hide) {
      map.hidden = hide;
      opener.hidden = !hide;
    }
    const full = !atlas.hidden && !page.hidden;
    if (hide && !full) return;
    const now = performance.now();
    if (now - last < 65) return;
    last = now;
    if (full) {
      const pos = mapPoint(p);
      own.style.left = (pos.z - west) * 100 / width + "%";
      own.style.top = (north - pos.x) * 100 / height + "%";
      fullLayer(p, players, west, north, width, height);
    }
    if (hide) return;
    if (view !== cameraYaw) {
      view = cameraYaw;
      sight.style.transform = `translate(-50%, -50%) rotate(${Math.PI / 2 - view}rad)`;
    }
    map.classList.toggle("night", lighting >= 1.5);
    const tick = Math.floor(Date.now() / 60000);
    if (tick !== minute) {
      minute = tick;
      const date = new Date();
      time.textContent = date.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
    }
    const w = 160, h = w * canvas.height / canvas.width;
    miniLayer(p, players, p.z - w / 2, p.x + h / 2, w, h);
    if (x === p.x && z === p.z && yaw === p.yaw) return;
    x = p.x;
    z = p.z;
    yaw = p.yaw;
    // Keep a double-size tile and pan it until the player approaches its edge.
    if (tileX === undefined || Math.abs(x - tileX) > h * 0.48 || Math.abs(z - tileZ) > w * 0.48) {
      tileX = x;
      tileZ = z;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.scale(canvas.width / (2 * w), canvas.height / (2 * h));
      ctx.translate(w - z, h + x);
      drawMap(ctx, streets);
      ctx.restore();
    }
    canvas.style.transform = `translate(${50 * (tileZ - z) / w - 50}%,${50 * (x - tileX) / h - 50}%)`;
    heading.style.transform = `translate(-50%, -50%) rotate(${Math.PI / 2 - yaw}rad)`;
  };
}
