const missions = [
  ["Olbia Çarşısı", "Olbia Çarşısı’nı bul", 30],
  ["Yakut Çarşısı", "Yakut Çarşısı’na uğra", 30],
  ["hall", "Mühendislik Fakültesi’ne gir", 20],
  ["fish", "Gölette balık yakala", 40],
  ["five", "Aranızda en fazla 5 m olsun ve 5 saniye içinde karşılıklı 🙌 gönderin", 30]
];

export function skyLight(mode, hour) {
  if (mode === "day") return 0;
  if (mode === "sunset") return 1;
  if (mode === "night") return 2;
  return Math.min(2, Math.max(0, 7 - hour, hour - 17));
}

export function setupExploration(events, resetInput, canvas) {
  const $ = selector => document.querySelector(selector);
  const journal = $("#exploration"), outfit = $("#outfit"), sky = $("#skyMode");
  const key = "akdenizos-campus-explore";
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key)); } catch { /* Session only. */ }
  const found = new Set(Array.isArray(saved?.found) ? saved.found : []);
  for (const select of [outfit, sky]) {
    const value = saved?.[select.id];
    if ([...select.options].some(o => o.value === value)) select.value = value;
    select.onchange = () => {
      save();
      if (select === outfit) events.sync();
    };
  }
  function save() {
    try {
      localStorage.setItem(key, JSON.stringify({ found: [...found], outfit: outfit.value, skyMode: sky.value }));
    } catch { /* Session only. */ }
  }
  function render() {
    let xp = found.size * 10;
    $("#missions").replaceChildren(...missions.map(([id, label, points]) => {
      const item = document.createElement("li");
      const done = found.has(id);
      if (done) xp += points - 10;
      item.classList.toggle("done", done);
      item.textContent = (done ? "✓ " : "○ ") + label;
      const score = document.createElement("strong");
      score.textContent = "+" + points;
      item.append(score);
      return item;
    }));
    const level = "Seviye " + (1 + Math.floor(xp / 100)) + " · " + xp + " XP";
    $("#journey strong").textContent = xp + " XP";
    $("#titleProgress").textContent = level;
    $("#progress").textContent = level + " · Diğer duraklar +10";
  }
  let rewardTimer;
  function discover(id) {
    if (found.has(id)) return;
    found.add(id);
    save();
    render();
    const points = missions.find(m => m[0] === id)?.[2] ?? 10;
    const name = { hall:"Mühendislik Fakültesi", fish:"İlk balık", five:"Çak bir beşlik" }[id] || id;
    const reward = $("#reward");
    reward.textContent = name + " · +" + points + " XP";
    reward.hidden = false;
    clearTimeout(rewardTimer);
    rewardTimer = setTimeout(() => reward.hidden = true, 2800);
  }
  $("#journey").onclick = () => {
    resetInput();
    events.clear();
    journal.showModal();
  };
  journal.onclose = () => { if ($("#atlas").hidden) canvas.focus(); };
  $("#exploreMap").onclick = () => {
    journal.close();
    $("#atlasOpen").click();
  };
  $("#freeLook").hidden = !canvas.requestPointerLock || matchMedia("(pointer:coarse)").matches;
  async function freeLook() {
    if (journal.open) journal.close();
    canvas.focus();
    if (document.pointerLockElement === canvas) return document.exitPointerLock();
    try {
      await canvas.requestPointerLock();
      events.hint("Serbest bakış · Esc ile çık", 1800);
    } catch { events.hint("Etrafa bakmak için fareyi sürükle."); }
  }
  $("#freeLook").onclick = freeLook;
  render();
  return { freeLook, discover, outfit: () => outfit.value === "" ? null : Number(outfit.value), sky };
}
