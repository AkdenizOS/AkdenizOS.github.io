// Rings are flat [north, east, ...] pairs in metres. Ear clipping preserves recessed courtyards.
export function triangles(p) {
  const ids = [],
    out = [];
  let area = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    area += p[j] * p[i + 1] - p[i] * p[j + 1];
    if (p[j] !== p[i] || p[j + 1] !== p[i + 1]) ids.push(i);
  }
  if (area < 0) ids.reverse();
  const cross = (a, b, c) => (p[b] - p[a]) * (p[c + 1] - p[a + 1]) - (p[b + 1] - p[a + 1]) * (p[c] - p[a]);
  let i = 0,
    miss = 0;
  while (ids.length >= 3 && miss < ids.length) {
    const n = ids.length;
    i %= n;
    const a = ids[(i + n - 1) % n],
      b = ids[i],
      c = ids[(i + 1) % n],
      d = cross(a, b, c);
    if (
      d < -0.0001 ||
      (d > 0.0001 &&
        ids.some(
          (k) => k !== a && k !== b && k !== c && cross(a, b, k) >= 0 && cross(b, c, k) >= 0 && cross(c, a, k) >= 0
        ))
    ) {
      i++;
      miss++;
      continue;
    }
    if (d > 0.0001) out.push(a / 2, b / 2, c / 2);
    ids.splice(i, 1);
    miss = 0;
  }
  return out;
}

export function bounds(p) {
  let left = Infinity,
    right = -Infinity,
    front = -Infinity,
    back = Infinity;
  for (let i = 0; i < p.length; i += 2) {
    left = Math.min(left, p[i]);
    right = Math.max(right, p[i]);
    back = Math.min(back, p[i + 1]);
    front = Math.max(front, p[i + 1]);
  }
  return {
    left,
    right,
    back,
    front,
    x: (left + right) / 2,
    z: (front + back) / 2,
    r: Math.hypot(right - left, front - back) / 2
  };
}

export function inside(p, x, z) {
  let hit = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2)
    if (p[i + 1] > z !== p[j + 1] > z && x < p[i] + ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]))
      hit = !hit;
  return hit;
}

export function edge(p, x, z, open = false) {
  let d = Infinity,
    dx = 0,
    dz = 0;
  for (let i = open ? 2 : 0, j = open ? 0 : p.length - 2; i < p.length; j = i, i += 2) {
    const u = p[i] - p[j],
      v = p[i + 1] - p[j + 1],
      a = x - p[j],
      b = z - p[j + 1];
    const t = Math.max(0, Math.min(1, (u * a + v * b) / (u * u + v * v || 1)));
    const h = a - u * t,
      k = b - v * t;
    if (h * h + k * k < d) {
      dx = h;
      dz = k;
      d = h * h + k * k;
    }
  }
  return { dx, dz, d: Math.sqrt(d) };
}

export function rayHit(p, x, z, dx, dz) {
  let hit = Infinity;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const u = p[i] - p[j],
      v = p[i + 1] - p[j + 1],
      a = p[j] - x,
      b = p[j + 1] - z;
    const det = dx * v - dz * u;
    if (!det) continue;
    const t = (a * v - b * u) / det,
      s = (a * dz - b * dx) / det;
    if (t > 0 && s >= 0 && s <= 1) hit = Math.min(hit, t);
  }
  return hit;
}
