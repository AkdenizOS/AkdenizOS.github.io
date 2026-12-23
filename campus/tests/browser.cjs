const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { chromium } = require("playwright");
const { test } = require("node:test");

const url = "http://127.0.0.1:48173/campus/";

async function launch(t, localSignalling = process.env.TEST_ROOM === "local") {
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());
  if (!localSignalling) return browser;
  // Keep bulk signalling local so the test does not depend on a public service's rate limit.
  const { Worker } = require("node:worker_threads");
  const server = new Worker(`
    const { parentPort } = require("node:worker_threads");
    require("peer").PeerServer({ host: "127.0.0.1", port: 0 }, server => parentPort.postMessage(server.address().port));
  `, { eval: true });
  t.after(() => server.terminate());
  const [port] = await require("node:events").once(server, "message");
  async function newPage(options) {
    const page = await browser.newPage(options);
    await page.route("**/peerjs.min.js", async route => {
      const response = await route.fetch();
      const setup = `
      window.Peer = class extends window.Peer {
        constructor(id) {
          super(id, { host: "127.0.0.1", port: ${port}, secure: false, config: { iceServers: [] } });
        }
      };`;
      await route.fulfill({ response, body: await response.text() + setup });
    });
    return page;
  }
  return { newPage };
}

async function enterCampus(page) {
  await page.click("#enterCampus");
  await page.waitForSelector("#title", {state:"hidden"});
}

async function enterFaculty(page) {
  await page.focus("#water");
  await page.keyboard.down("Shift");
  await page.keyboard.down("w");
  await page.waitForFunction(() => {
    const button = document.querySelector("#prompt");
    return !button.hidden && button.textContent.includes("Fakülteye gir");
  }, null, {timeout:13000});
  await page.keyboard.up("w");
  await page.keyboard.up("Shift");
  await page.keyboard.press("e");
  await page.waitForSelector("#boarding:visible");
}

test("a slow campus launch hides the timer and reload keeps an active round in the HUD", async t => {
  const browser = await launch(t);
  const page = await browser.newPage({serviceWorkers:"block"});
  await page.route("**/campus-lobi.txt", r => r.fulfill({body:""}));
  const gate = Promise.withResolvers();
  await page.route("**/app.js", async r => { await gate.promise; await r.continue(); });
  const ready = page.goto(url);
  await page.waitForSelector("#launch");
  assert.equal(await page.isVisible("#timer"), false);
  gate.resolve();
  await ready;
  await enterCampus(page);
  await page.click("#playOffline");
  assert.equal(await page.isVisible("#launch"), false);
  await page.goto(url + "#sayac");
  await page.click("#start");
  await page.click("#coveOpen");
  await page.reload();
  await enterCampus(page);
  await page.click("#playOffline");
  assert.equal(await page.isVisible(".scene"), false);
  assert.match(await page.innerText("#returnTimer"), /^\d+:\d{2}$/);
});

test("solo timer, refresh, mobile layout, offline completion and break", async t => {
  const browser = await launch(t);
  const page = await browser.newPage({ viewport: { width: 320, height: 568 } });
  const errors = [];
  const origins = new Set();
  page.on("pageerror", e => errors.push(e.message));
  page.context().on("request", req => origins.add(new URL(req.url()).origin));
  await page.clock.install();
  await page.goto(url + "#sayac");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.click("#settings");
  await page.fill("[name=focus]", "1");
  await page.click("#prefsForm button");
  await page.click("#editTask");
  await page.fill("#task", "Algoritmalar");
  await page.press("#task", "Enter");
  await page.click("#start");
  await page.clock.fastForward(12_000);
  await page.click("#start");
  const paused = await page.textContent("#timer");
  await page.clock.fastForward(15_000);
  assert.equal(await page.textContent("#timer"), paused);
  await page.click("#start");
  await page.context().setOffline(true);
  await page.reload();
  await page.clock.fastForward(60_000);
  assert.equal(await page.textContent("#timer"), "00:00");
  assert.equal(await page.textContent("#rounds"), "1 tur");
  const reset = await page.locator("#reset").boundingBox();
  assert.ok(reset.x + reset.width <= 320);
  await page.click("#journal");
  assert.match(await page.textContent("#entries"), /Algoritmalar/);
  await page.keyboard.press("Escape");
  await page.click("#start");
  assert.equal(await page.textContent("#timer"), "05:00");
  assert.deepEqual([...origins], [new URL(url).origin]);
  assert.deepEqual(errors, []);
});

test("two private contexts share the clock and messages but not tasks", {
  skip: !process.env.TEST_ROOM
}, async t => {
  const browser = await launch(t);
  const host = await browser.newPage();
  await host.goto(url + "#sayac");
  await host.click("#editTask");
  await host.fill("#task", "Matrisler");
  await host.press("#task", "Enter");
  await host.click("#together");
  await host.click("#create");
  await host.waitForSelector("#link");
  const guest = await browser.newPage();
  await guest.goto(await host.inputValue("#link"));
  await guest.click("#join button");
  await guest.click("#pings button:first-child");
  await host.waitForSelector("#chat li");
  assert.equal(await host.textContent("#chat li"), "Hazırım!");
  await host.fill("#message input", "<b>Merhaba</b>");
  await host.press("#message input", "Enter");
  await guest.waitForSelector("#chat li:nth-child(2)");
  assert.equal(await guest.innerText("#chat li:last-child"), "<b>Merhaba</b>");
  await guest.click("#back");
  await host.click("#back");
  assert.doesNotMatch(await guest.innerText("main"), /Matrisler/);
  await host.click("#start");
  await guest.waitForFunction(() => document.querySelector("#timer").textContent !== "25:00");
  await host.click("#start");
  await guest.waitForFunction(() => document.querySelector("#guest").textContent.includes("duraklatıldı"));
  assert.equal(await guest.textContent("#timer"), await host.textContent("#timer"));
  await host.click("#start");
  await host.click("#together");
  await host.click("#leave");
  await guest.waitForSelector("#start");
  assert.match(await guest.textContent("#start"), /Duraklat/);
});

test("focus dims the scene, pause and breaks restore it, cove works offline", async t => {
  const browser = await launch(t);
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(url + "#sayac");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  const opacity = () => page.locator(".scene").evaluate(el => getComputedStyle(el, "::before").opacity);
  await page.click("#start");
  assert.equal(await opacity(), "1");
  await page.reload();
  assert.equal(await opacity(), "1");
  await page.click("#start");
  assert.equal(await opacity(), "0");
  await page.click("[data-mode=short]");
  await page.click("#discard");
  await page.click("#start");
  assert.equal(await opacity(), "0");
  await page.context().setOffline(true);
  await page.reload();
  await page.click("#visitBay");
  await page.focus("#water");
  await page.keyboard.down("w");
  await page.waitForSelector("#prompt:visible");
  await page.keyboard.up("w");
  await page.waitForSelector("#prompt");
  await page.keyboard.press("e");
  assert.match(await page.innerText("#bayHint"), /^Selam! /);
  assert.match(await page.innerText("#bayError"), /internet/);
  await page.keyboard.press("Escape");
  assert.equal(await page.isVisible("#cove"), true);
  assert.deepEqual(errors, []);
});

function isolatedLobby(browser) {
  const code = randomBytes(16).toString("hex");
  return async () => {
    const page = await browser.newPage();
    await page.route("**/campus-lobi.txt", route => route.fulfill({ body: code }));
    return page;
  };
}

test("corridor NPCs answer Q and the wave button without posting to the lobby", async t => {
  const browser = await launch(t, true);
  const page = await isolatedLobby(browser)();
  await page.goto(url);
  await enterCampus(page);
  await page.waitForSelector("#cove.connected");
  await page.click("#crewToggle");
  assert.equal(await page.locator("#privacy").count(), 0);
  assert.ok(await page.isVisible("#exitBay"));
  await page.click("#crewToggle");
  await enterFaculty(page);
  await page.keyboard.down("w");
  await page.locator("#prompt").filter({hasText:"Selam ver"}).waitFor({timeout:12000});
  await page.keyboard.up("w");
  await page.keyboard.press("q");
  assert.match(await page.innerText("#bayHint"), /^Selam! /);
  await page.waitForSelector("#prompt", {state:"hidden"});
  await page.click("#reactions");
  await page.locator("#signals button").filter({hasText:"👋"}).click();
  assert.equal(await page.locator("#sails .vessel").count(), 1);
  assert.doesNotMatch(await page.innerText("#bayChat"), /👋/);
});

test("three students share one lobby, start a focus session and recover after the host leaves", {
  skip: !process.env.TEST_ROOM
}, async t => {
  const browser = await launch(t);
  const invite = url;
  const newStudent = isolatedLobby(browser);
  const pages = [];
  const errors = [];
  for (let index = 0; index < 3; index++) {
    const page = await newStudent();
    page.on("pageerror", e => errors.push(e.message));
    pages.push(page);
    await page.goto(invite);
    await enterCampus(page);
    await page.waitForSelector("#cove.connected");
    assert.match(await page.innerText("#headcount"), new RegExp("^" + (index + 1) + " kişi"));
  }
  const [host, first, second] = pages;
  assert.equal(await first.locator(".vessel.own b").innerText(), "Sen");
  assert.equal(await first.locator("#sails .guide").count(), 0);
  await first.click(".vessel.own");
  await first.fill("#playerName", "Efe");
  await first.press("#playerName", "Enter");
  await second.locator(".vessel:not(.own)").filter({hasText:"Efe"}).waitFor({state:"attached"});
  assert.equal(await first.locator(".vessel.own b").innerText(),"Efe · Sen");
  await first.keyboard.press("Enter");
  assert.equal(await first.evaluate(() => document.activeElement.matches("#writeBay input")), true);
  await first.keyboard.type("<b>Merhaba</b>");
  await first.press("#writeBay input", "Enter");
  await second.waitForSelector("#bayChat li strong");
  assert.equal(await second.innerText("#bayChat li span"), "<b>Merhaba</b>");
  assert.equal(await second.innerText("#bayChat li strong"), "Efe");
  assert.equal(await first.evaluate(() => document.activeElement.id), "water");
  await second.waitForSelector(".vessel .speech");
  await Promise.all([host,first].map(enterFaculty));
  await host.click("#bayFocus");
  await first.click("#quickJoin");
  await first.waitForSelector(".scene.focusing");
  await host.waitForSelector(".companion");
  assert.match(await host.innerText("#coveOpen"), /2 kişi aynı turda/);
  const deadline = page => page.evaluate(() => JSON.parse(localStorage.getItem("akdenizos-odak")).round.until);
  assert.equal(await deadline(first), await deadline(host));
  await host.close();
  for (const p of [first, second]) {
    await p.waitForFunction(() => document.querySelector("#headcount").textContent.startsWith("2 kişi"));
  }
  await first.click("#coveOpen");
  await first.keyboard.press("q");
  await second.waitForFunction(() => document.querySelector("#bayChat").textContent.includes("👋"));
  assert.equal(await second.isVisible("#quickJoin"), false);
  assert.equal(await second.textContent("#headcount"), "2 kişi çevrimiçi");
  await second.click("#crewToggle");
  await second.click("#exitBay");
  assert.equal(await second.isVisible("#cove"), true);
  assert.equal(await second.textContent("#headcount"), "Çevrimdışı");
  assert.equal(await second.isVisible("#coveOpen.live"), false);
  assert.deepEqual(errors, []);
});

test("ready starts a shared 25 minute timer even outside the lobby, cancellation stays idle", {
  skip: !process.env.TEST_ROOM
}, async t => {
  const browser = await launch(t);
  const newStudent = isolatedLobby(browser);
  const pages = [];
  const at = new Date();
  at.setSeconds(51, 0);
  const start = at.getTime() + 9000;
  for (let index = 0; index < 2; index++) {
    const page = await newStudent();
    pages.push(page);
    await page.clock.setFixedTime(at);
    await page.goto(url + "#lobi");
    await page.waitForSelector("#cove.connected");
    await enterFaculty(page);
    await page.click("#ready");
  }
  const [a, b] = pages;
  await a.waitForFunction(() => document.querySelector("#readyCount").textContent === "2 kişi hazır");
  for (const page of pages) await page.clock.setFixedTime(new Date(start - 8000));
  await b.click("#returnTimer");
  await b.click("#cancelBoarding");
  await a.waitForFunction(() => document.querySelector("#readyCount").textContent === "1 kişi hazır");
  await a.clock.setFixedTime(new Date(start - 3200));
  await a.waitForSelector("#countIn");
  assert.equal(await a.innerText("#countIn"), "4");
  await a.click("#returnTimer");
  for (const page of pages) await page.clock.setFixedTime(new Date(start + 500));
  await a.waitForSelector(".scene.focusing");
  const round = await a.evaluate(() => JSON.parse(localStorage.getItem("akdenizos-odak")).round);
  assert.equal(round.until, start + 25 * 60_000);
  assert.equal(round.missed, 0);
  assert.equal(await b.innerText("#start"), "Başlat");
  assert.equal(await b.isVisible("#cancelBoarding"), false);
});

test("a student can cast, react to a bite and stay by the lake", {
  skip: !process.env.TEST_ROOM
}, async t => {
  const browser = await launch(t);
  const page = await isolatedLobby(browser)();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(url);
  await enterCampus(page);
  await page.waitForSelector("#cove.connected");
  await page.keyboard.press("m");
  await page.fill("#placeSearch","Göleti");
  await page.locator("#places button").first().click();
  await page.locator("#prompt").filter({hasText:"Olta at"}).waitFor({timeout:5000});
  await page.keyboard.press("e");
  await page.keyboard.press("e");
  assert.match(await page.innerText("#bayHint"), /Erken/);
  await page.keyboard.press("e");
  await page.waitForSelector("#prompt.bite");
  await page.keyboard.press("e");
  assert.match(await page.innerText("#bayHint"), /yakaladın/);
  assert.equal(await page.isVisible("#returnTimer"), false);
  await page.locator("#prompt").filter({hasText:"Olta at"}).waitFor({timeout:5000});
  assert.deepEqual(errors, []);
});

test("the timer remains available without WebGL", async t => {
  const browser = await launch(t);
  const page = await browser.newPage();
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type,...options) {
      return type === "webgl2" ? null : get.call(this,type,...options);
    };
  });
  await page.goto(url);
  await page.waitForSelector("#start");
  assert.equal(await page.isVisible("#cove"), false);
  await page.click("#start");
  await page.waitForSelector(".scene.focusing");
});

test("an offline focus upgrades a classroom and preserves progress on reload", async t => {
  const browser = await launch(t);
  const page = await browser.newPage({viewport:{width:390,height:844}});
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.clock.install();
  await page.goto(url + "#sayac");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.context().setOffline(true);
  await page.click("#coveOpen");
  await page.click("#playOffline");
  await enterFaculty(page);
  await page.keyboard.press("m");
  await page.fill("#createClass input", "İstatistik");
  await page.press("#createClass input", "Enter");
  await page.locator("#region").filter({hasText:"Etüt sınıfı"}).waitFor();
  await page.click("#bayFocus");
  assert.equal(await page.innerText("#editTask"), "İstatistik");
  await page.clock.fastForward(25*60_000+1000);
  await page.click("#roundNote");
  await page.click("#playOffline");
  await page.waitForSelector("#region");
  assert.match(await page.textContent("#region"), /Okuma salonu · 25 dk/);
  await page.reload();
  await enterCampus(page);
  await page.click("#playOffline");
  await enterFaculty(page);
  await page.click("#atlasOpen");
  assert.match(await page.textContent("#destinations"), /25 dk/);
  await page.click("#homeCampus");
  await page.waitForSelector("#region", {state:"hidden"});
  assert.deepEqual(errors, []);
});

test("visiting a ninth classroom cannot redirect a running focus", async t => {
  const browser = await launch(t);
  const page = await browser.newPage();
  await page.route("**/campus-lobi.txt", route => route.fulfill({body:""}));
  await page.goto(url);
  await enterCampus(page);
  await page.click("#playOffline");
  await enterFaculty(page);
  async function travel(name) {
    await page.click("#atlasOpen");
    await page.click("#roomTab");
    await page.fill("#createClass input", name);
    await page.press("#createClass input", "Enter");
    await page.waitForFunction(name => document.querySelector("#region strong").textContent === name, name);
  }
  await travel("Fizik");
  await page.click("#bayFocus");
  await page.click("#coveOpen");
  await page.click("#playOffline");
  for (let n = 2; n <= 9; n++) await travel("Ders " + n);
  await page.click("#atlasOpen");
  assert.equal(await page.locator("#destinations button").count(), 9);
  await page.locator("#destinations button").first().click();
  await page.waitForFunction(() => document.querySelector("#region strong").textContent === "Fizik");
  await page.click("#returnTimer");
  assert.equal(await page.textContent("#editTask span"), "Fizik");
  assert.equal(await page.isVisible(".scene.focusing"), true);
});

test("walk from the forecourt through the hall, sit, and return outside", async t => {
  const browser = await launch(t);
  const page = await browser.newPage();
  await page.route("**/campus-lobi.txt", r => r.fulfill({body:""}));
  await page.goto(url);
  await enterCampus(page);
  await page.click("#playOffline");
  const walk = async (key, label) => {
    await page.keyboard.down(key);
    await page.waitForFunction(s => {
      const prompt = document.querySelector("#prompt");
      return !prompt.hidden && prompt.textContent.includes(s);
    }, label, {timeout:11000});
    await page.keyboard.up(key);
  };
  await page.keyboard.press("r");
  await page.keyboard.press("Escape");
  assert.equal(await page.title(), "Akdeniz Kampüsü · AkdenizOS");
  assert.equal(await page.locator("#boarding:visible,.timerLinks:visible,#chartMap,#radar,#needle,#score").count(),0);
  await page.keyboard.press("m");
  assert.equal(await page.isVisible("#roomTab"),false);
  await page.keyboard.press("Escape");
  await enterFaculty(page);
  assert.equal(await page.isVisible("#bayFocus"),true);
  await page.waitForSelector("#leaveRoom");
  await page.keyboard.down("w");
  await page.waitForTimeout(1270);
  await page.keyboard.up("w");
  await walk("a","01");
  await page.keyboard.press("e");
  await page.waitForFunction(()=>document.querySelector("#region").textContent.includes("Derslik 01"));
  await walk("a","Sıraya otur");
  await page.keyboard.press("e");
  await page.waitForFunction(()=>document.querySelector("#prompt").textContent.includes("Ayağa kalk"));
  await page.keyboard.press("e");
  await page.click("#leaveRoom");
  await page.click("#leaveRoom");
  await page.waitForSelector("#leaveRoom",{state:"hidden"});
  assert.match(await page.innerText("#prompt"),/Fakülteye gir/);
  assert.equal(await page.isVisible("#boarding"),false);
  assert.equal(await page.isVisible("#bayFocus"),false);
  await page.keyboard.press("e");
  await page.click("#bayFocus");
  await page.click("#coveOpen");
  await page.click("#playOffline");
  await page.click("#leaveRoom");
  const clock = page.locator("#returnTimer");
  const time = await clock.innerText();
  assert.match(time,/^\d+:\d{2}$/);
  await page.waitForFunction(t => document.querySelector("#returnTimer").textContent !== t,time,{timeout:3000});
  assert.equal(await page.isVisible("#boarding"),false);
  await clock.click();
  assert.equal(await page.isVisible(".scene.focusing"),true);
});

test("students share a classroom by number without transmitting personal course names", {
  skip: !process.env.TEST_ROOM
}, async t => {
  const browser=await launch(t);
  const next=isolatedLobby(browser);
  const host=await next(), guest=await next();
  for(const page of [host,guest]){
    await page.goto(url);
    await enterCampus(page);
    await page.waitForSelector("#cove.connected");
  }
  await enterFaculty(host);
  await host.click("#atlasOpen");
  await host.click("#roomTab");
  await host.fill("#createClass input","Gizli konu");
  await host.press("#createClass input","Enter");
  await host.waitForSelector("#region");
  await guest.click("#miniMap");
  await guest.click('#mapPeers button[title*="Derslik 01"]');
  assert.match(await guest.innerText("#mapNames"), /Derslik 01/);
  assert.doesNotMatch(await guest.innerText("#mapNames"), /Gizli konu/);
  await guest.keyboard.press("Escape");
  await guest.click("#crewToggle");
  await guest.locator(".crewName:not([title='Adını düzenle'])").first().click();
  await guest.waitForSelector("#joinRoom");
  await guest.click("#joinRoom");
  await guest.waitForSelector("#region");
  assert.match(await guest.textContent("#region"),/Derslik 01/);
  assert.doesNotMatch(await guest.textContent("#cove"),/Gizli konu/);
  await guest.waitForSelector(".vessel:not(.own):visible");
  await host.click("#leaveRoom");
  await guest.waitForSelector(".vessel:not(.own)",{state:"hidden"});
  await host.waitForSelector(".vessel:not(.own)",{state:"hidden"});
});

test("switch vehicles, accelerate, brake, dismount and visit the markets and tech park",async t=>{
  const browser=await launch(t);
  const page=await browser.newPage();
  const errors=[];
  page.on("pageerror",err=>errors.push(err.message));
  await page.route("**/campus-lobi.txt",r=>r.fulfill({body:""}));
  await page.goto(url);
  await enterCampus(page);
  await page.click("#playOffline");
  await page.keyboard.press("v");
  await page.click("[data-ride='1']");
  await page.waitForSelector("#cove.driving");
  await page.keyboard.press("2");
  assert.match(await page.textContent("#bayHint"),/Motosiklet/);
  await page.keyboard.press("3");
  await page.keyboard.down("w");
  await page.waitForFunction(()=>parseInt(document.querySelector("#ride span").textContent)>28);
  await page.keyboard.down("Space");
  await page.waitForFunction(()=>document.querySelector("#ride span").textContent==="0 km/sa");
  await page.keyboard.up("w");await page.keyboard.up("Space");
  assert.ok(await page.locator(".guide,.vessel").evaluateAll(els=>els.every(el=>getComputedStyle(el).transitionDuration==="0s")));
  await page.keyboard.down("s");
  await page.waitForFunction(()=>document.querySelector("#ride span").textContent.startsWith("R ·"));
  await page.keyboard.down("d");
  await page.waitForTimeout(350);
  const exit=await page.locator("#prompt").boundingBox();
  assert.ok(exit.x>page.viewportSize().width/2);
  assert.equal(await page.evaluate(()=>document.querySelector("#water").getContext("webgl2").getError()),0);
  await page.keyboard.up("d");await page.keyboard.up("s");
  await page.keyboard.press("e");
  await page.waitForSelector("#cove.driving",{state:"hidden"});
  for(const place of ["Olbia","Yakut","Teknokent Ar-Ge 1","Uluğbey","Ar-Ge 4","Meltem","Uncalı","Toros","Kuzey Kapısı","Kuzey 2"]){
    await page.keyboard.press("m");
    await page.fill("#placeSearch",place);
    await page.press("#placeSearch","Enter");
    await page.waitForFunction(name=>document.querySelector("#region strong").textContent.includes(name),place,{timeout:3000});
  }
  assert.deepEqual(errors,[]);
});

test("a player can save a name on their card and clear it after reloading", async t => {
  const browser = await launch(t);
  const page = await browser.newPage();
  await page.route("**/campus-lobi.txt", r => r.fulfill({ body: "" }));
  await page.goto(url);
  await enterCampus(page);
  await page.click("#playOffline");
  const card = page.locator(".vessel.own");
  for (const value of ["Yağmur", ""]) {
    await card.click();
    await page.fill("#playerName", value);
    await page.press("#playerName", "Enter");
    await page.keyboard.press("Space");
    assert.equal(await page.isVisible("#profile"), false);
    await page.reload();
    await enterCampus(page);
    await page.click("#playOffline");
    assert.equal(await card.locator("b").innerText(), value ? value + " · Sen" : "Sen");
  }
});

test("graphics choice persists and changes WebGL resolution without rejoining", async t => {
  const browser = await launch(t);
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.route("**/campus-lobi.txt", r => r.fulfill({ body: "" }));
  async function check(mode) {
    await page.waitForFunction(low => {
      const c = document.querySelector("#water");
      return document.querySelector("#cove").classList.contains("lightweight") === low &&
        (low ? c.width > 1000 && c.width < 1200 : c.width === 1600);
    }, mode === "low");
    assert.equal(await page.inputValue("#graphics"), mode);
    assert.equal(await page.evaluate(() => document.querySelector("#water").getContext("webgl2").getError()), 0);
  }
  await page.goto(url);
  await enterCampus(page);
  await page.click("#playOffline");
  assert.equal(await page.inputValue("#graphics"), "high");
  await page.click("#campusSettings");
  await page.press("#gameVolume", "Home");
  await page.selectOption("#graphics", "low");
  await check("low");
  await page.reload();
  await enterCampus(page);
  await page.click("#playOffline");
  await check("low");
  await page.click("#campusSettings");
  assert.equal(await page.inputValue("#gameVolume"), "0");
  await page.selectOption("#graphics", "high");
  await check("high");
  await page.click("#campusOptions [data-close]");
  assert.equal(await page.isVisible("#atlasOpen"), false);
  await page.click("#miniMap");
  assert.ok(await page.isVisible("#atlas"));
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForSelector("#miniMap", { state: "hidden" });
  await page.click("#atlasOpen");
  assert.ok(await page.isVisible("#atlas"));
  assert.deepEqual(errors, []);
});

test("touch brake holds the vehicle still while the joystick stays forward",async t=>{
  const browser=await launch(t);
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  await page.route("**/campus-lobi.txt",r=>r.fulfill({body:""}));
  await page.goto(url);
  await enterCampus(page);
  await page.tap("#playOffline");
  await page.tap("#water", { position: { x: 145, y: 225 } });
  assert.ok(await page.evaluate(() => !document.pointerLockElement));
  await page.tap("#ride");
  await page.tap("[data-ride='3']");
  const pad=await page.locator("#stick").boundingBox();
  const brake=await page.getByRole("button",{name:"Fren"}).boundingBox();
  const gas={x:pad.x+pad.width/2,y:pad.y+pad.height/2-35,id:1};
  const stop={x:brake.x+brake.width/2,y:brake.y+brake.height/2,id:2};
  const client=await page.context().newCDPSession(page);
  const touch=(type,...touchPoints)=>client.send("Input.dispatchTouchEvent",{type,touchPoints});
  const moving=()=>page.waitForFunction(()=>parseInt(document.querySelector("#ride span").textContent)>8,null,{timeout:3000});
  await touch("touchStart",gas);
  await moving();
  await touch("touchStart",gas,stop);
  await page.waitForTimeout(350);
  assert.equal(await page.textContent("#ride span"),"0 km/sa");
  await touch("touchEnd",stop);
  await moving();
  await touch("touchEnd");
  for (const [width,height] of [[390,844],[844,390],[568,320]]) {
    await page.setViewportSize({width,height});
    await page.tap("#horn");
    const ride=await page.locator("#ride").boundingBox();
    const exit=await page.locator("#prompt").boundingBox();
    assert.ok(ride.y+ride.height<=exit.y && exit.y+exit.height<=height);
  }
  await page.tap("#prompt");
  await page.waitForSelector("#cove.driving",{state:"hidden"});
});

test("students hear a horn, ride together, leave and recover when the driver disconnects", {
  skip: !process.env.TEST_ROOM
}, async t => {
  const browser = await launch(t);
  const newStudent = isolatedLobby(browser);
  const driver = await newStudent();
  const passenger = await newStudent();
  const errors = [];
  await passenger.addInitScript(() => {
    window.horns = window.hornsEnded = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      // Only a horn loops a span inside its buffer.
      if (this.loop && this.loopEnd) {
        window.horns++;
        this.addEventListener("ended", () => window.hornsEnded++);
      }
      return start.apply(this, args);
    };
  });
  for (const page of [driver, passenger]) {
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(url);
    await enterCampus(page);
    await page.waitForSelector("#cove.connected");
    await page.click("#water", { position: { x: 450, y: 200 } });
  }
  await driver.keyboard.press("3");
  await passenger.locator("#prompt").filter({ hasText: "Arabaya bin" }).waitFor();
  await driver.keyboard.down("h");
  await passenger.waitForFunction(() => window.horns === 1);
  await passenger.waitForTimeout(700);
  assert.equal(await passenger.evaluate(() => window.hornsEnded), 0);
  await driver.keyboard.up("h");
  await passenger.waitForFunction(() => window.hornsEnded === 1, null, { timeout: 2000 });

  await passenger.keyboard.press("e");
  await passenger.waitForSelector("#cove.driving");
  assert.equal(await passenger.isVisible("#transport"), false);
  assert.equal(await passenger.isVisible("#horn"), false);
  await passenger.keyboard.press("Escape");
  await passenger.waitForFunction(() => !document.pointerLockElement, null, {timeout:3000});
  await passenger.click("#miniMap");
  await passenger.fill("#placeSearch", "Teknokent Ar-Ge 1");
  await passenger.press("#placeSearch", "Enter");
  assert.equal(await passenger.textContent("#bayHint"), "Önce araçtan in.");
  await passenger.waitForSelector(".miniPeers .mapPlayer");
  assert.equal(await passenger.locator(".miniPeers .mapPlayer").count(), 1);
  const start = await passenger.locator("#miniMap canvas").evaluate(el => el.style.transform);
  await driver.keyboard.down("w");
  await driver.waitForFunction(() => parseInt(document.querySelector("#ride span").textContent) > 20);
  await passenger.waitForFunction(value => document.querySelector("#miniMap canvas").style.transform !== value, start);
  await driver.keyboard.down("Space");
  await driver.waitForFunction(() => document.querySelector("#ride span").textContent === "0 km/sa");
  await driver.keyboard.up("w");
  await driver.keyboard.up("Space");
  await passenger.keyboard.press("e");
  await passenger.waitForSelector("#cove:not(.driving)");
  await driver.keyboard.press("2");
  await passenger.locator("#prompt").filter({ hasText: "Motora bin" }).waitFor();
  await passenger.keyboard.press("e");
  await passenger.waitForSelector("#cove.driving");
  await driver.close();
  await passenger.waitForSelector("#cove:not(.driving)");
  assert.deepEqual(errors, []);
});

test("keyboard hints expire and walking can be muted independently of running", async t => {
  const browser = await launch(t);
  const page = await browser.newPage();
  await page.route("**/campus-lobi.txt", r => r.fulfill({ body: "" }));
  await page.clock.install();
  await page.goto(url);
  await enterCampus(page);
  await page.click("#playOffline");
  assert.ok(await page.isVisible("#controls"));
  await page.clock.fastForward(8100);
  assert.equal(await page.isVisible("#controls"), false);
  await page.click("#campusSettings");
  await page.click("#shortcuts summary");
  assert.ok(await page.locator("#shortcuts").getByText("Etkileşim").isVisible());
  const walk = page.getByRole("switch", { name: "Yürüyüş" });
  await walk.uncheck();
  await page.reload();
  await enterCampus(page);
  await page.click("#playOffline");
  await page.click("#campusSettings");
  assert.equal(await walk.isChecked(), false);
  assert.ok(await page.getByRole("switch", { name: "Koşu" }).isChecked());
  assert.equal(await page.inputValue("#gameVolume"), "35");
  await page.click("#campusOptions [data-close]");
  const contacts = await page.evaluate(async () => {
    const audio = await import("./audio.js");
    audio.unlock();
    let hits = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      hits++;
      return start.apply(this, args);
    };
    const player = { vehicle: 0, step: 0, sprint: 0, run: 1, landing: 0 };
    audio.gameAudio(player, .016);
    audio.gameAudio({ ...player, step: Math.PI }, .016);
    const walking = hits;
    audio.gameAudio({ ...player, sprint: 1 }, .016);
    return [walking, hits];
  });
  assert.deepEqual(contacts, [0, 1]);
});

test("players cluster on the map, split while moving and disappear on disconnect", {
  skip: !process.env.TEST_ROOM
}, async t => {
  const browser = await launch(t);
  const next = isolatedLobby(browser);
  const host = await next(), first = await next(), second = await next();
  for (const page of [host, first, second]) {
    await page.goto(url);
    await enterCampus(page);
    await page.waitForSelector("#cove.connected");
  }
  await first.click(".vessel.own");
  await first.fill("#playerName", "Efe");
  await first.press("#playerName", "Enter");
  await host.waitForSelector(".miniPeers .mapPlayer");
  await host.click("#miniMap");
  await host.locator('#mapPeers button[title*="Efe"]').filter({ hasText: "2" }).click();
  assert.match(await host.innerText("#mapNames"), /Oyuncu 3/);
  await second.keyboard.press("m");
  await second.fill("#placeSearch", "Olbia");
  await second.press("#placeSearch", "Enter");
  await host.waitForSelector("#mapPeers button:nth-child(2)");
  assert.doesNotMatch(await host.innerText("#mapNames"), /Oyuncu 3/);
  await host.waitForFunction(() => document.querySelectorAll(".miniPeers .mapPlayer").length === 1);
  await host.setViewportSize({ width: 390, height: 844 });
  await host.waitForSelector("#miniMap", { state: "hidden" });
  await host.click('#mapPeers button[title*="Oyuncu 3"]');
  assert.match(await host.innerText("#mapNames"), /Oyuncu 3 · \d+ m/);
  await second.close();
  await host.waitForSelector("#mapNames", { state: "hidden" });
  assert.equal(await host.locator("#mapPeers button").count(), 1);
  await first.close();
  await host.waitForSelector("#mapPeers button", { state: "detached" });
  assert.ok(await host.isVisible("#mapSelf"));
});

test("two guests can board a car and a motorcycle under a separate lobby host", {
  skip: !process.env.TEST_ROOM
}, async t => {
  const browser = await launch(t);
  const next = isolatedLobby(browser);
  const host = await next(), driver = await next(), passenger = await next();
  for (const page of [host, driver, passenger]) {
    await page.goto(url);
    await enterCampus(page);
    await page.waitForSelector("#cove.connected");
  }
  for (const [key, label] of [["3", "Arabaya bin"], ["2", "Motora bin"]]) {
    await driver.keyboard.press(key);
    const prompt = passenger.locator("#prompt").filter({ hasText: label });
    await prompt.waitFor();
    if (key === "3") await passenger.keyboard.press("e");
    else await prompt.click();
    await passenger.waitForSelector("#cove.driving", { timeout: 5000 });
    assert.equal(await passenger.isVisible("#transport"), false);
    assert.match(await passenger.textContent("#bayHint"), /Yolcusun/);
    await passenger.keyboard.press("e");
    await passenger.waitForSelector("#cove:not(.driving)");
  }
});

test("twenty WebRTC participants share the map and the last player can ride", {
  skip: !process.env.TEST_ROOM, timeout: 90000
}, async t => {
  const browser = await launch(t, true);
  const next = isolatedLobby(browser);
  const clients = await next();
  // Exercise real channels without allocating twenty WebGL contexts on one machine.
  await clients.goto(url + "style.css");
  await clients.evaluate(async () => {
    const { openFleet, spawn } = await import("./fleet.js");
    const code = await (await fetch("/campus-lobi.txt")).text();
    window.students = [];
    for (let id = 0; id < 19; id++) {
      await new Promise((resolve, reject) => {
        const student = { moves: new Map() };
        students.push(student);
        student.link = openFleet(code, {
          hello: () => ({ type: "hello", id, ...spawn, mode: "idle", span: 1500000, until: 0, rounds: 0 }),
          view(scene) { student.scene = scene; resolve(); },
          move(key, coords) { student.moves.set(key, coords); },
          end(reason) { reject(new Error("Participant " + (id + 1) + " " + reason)); }
        });
      });
    }
  });
  const page = await next();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(url);
  await enterCampus(page);
  await page.waitForFunction(() => document.querySelector("#headcount").textContent.startsWith("20 kişi"));
  assert.equal(await page.locator(".crewRow").count(), 20);
  await page.waitForSelector(".miniPeers .mapPlayer");
  await clients.evaluate(async () => {
    const { spawn } = await import("./fleet.js");
    const player = students[0].scene.boats.find(b => b.id === 19);
    for (const [id, s] of students.entries()) {
      s.link.send({ type: "move", ...spawn, x: id === 18 ? player.x + 1 : 60 + id,
        z: player.z, vehicle: id === 18 ? 3 : 0 });
    }
  });
  await clients.waitForFunction(() => students.every(s => s.moves.has(18) && s.moves.has(0)));
  await page.locator("#prompt").filter({ hasText: "Arabaya bin" }).waitFor();
  await page.keyboard.press("e");
  await page.waitForSelector("#cove.driving", { timeout: 5000 });
  assert.equal(await page.isVisible("#transport"), false);
  await page.keyboard.press("e");
  await page.waitForSelector("#cove:not(.driving)");
  assert.deepEqual(errors, []);
});

test("in-game contributions copy prompts and prefill a GitHub draft without publishing", async t => {
  const browser = await launch(t);
  const page = await browser.newPage();
  await page.route("**/campus-lobi.txt", r => r.fulfill({body:""}));
  await page.addInitScript(() => {
    window.open = url => { window.draft = url; };
    Object.defineProperty(navigator, "clipboard", { value: {
      writeText(text) { window.promptText = text; }
    }, configurable:true });
  });
  await page.goto(url);
  await enterCampus(page);
  await page.click("#playOffline");
  await page.click("#contribute");
  await page.click('[data-agent="Codex"]');
  await page.waitForFunction(() => window.promptText?.includes("Codex"));
  assert.match(await page.evaluate(() => window.promptText), /Mühendislik/);
  await page.fill("#ideaTitle","Kantine masa");
  await page.fill("#ideaBody","Dışarıda oturmak istiyorum");
  assert.equal(await page.locator("#issueRef,#ideaPosition,#ideaPlace").count(),0);
  await page.click('[data-agent="Claude Code"]');
  assert.match(await page.evaluate(() => window.promptText), /otomatik olarak Türkçe bir GitHub issue’su aç/);
  assert.match(await page.evaluate(() => window.promptText), /Kantine masa/);
  await page.click('[value="world"]');
  await page.fill("#ideaLink","https://example.org/model.glb");
  const buffer = await page.screenshot({clip:{x:0,y:0,width:32,height:32}});
  await page.setInputFiles("#ideaPhoto", { name:"masa.png", mimeType:"image/png", buffer });
  const height = await page.locator("#contribution").evaluate(el=>el.scrollHeight);
  for (const [kind,prefix] of [["feature","new-feature:"],["bug","bug:"],["world","map-improvements:"]]) {
    await page.click('[value="' + kind + '"]');
    assert.equal(await page.locator("#contribution").evaluate(el=>el.scrollHeight),height);
    assert.equal(await page.inputValue("#ideaLink"),"https://example.org/model.glb");
    assert.ok(await page.isVisible("#photoPreview"));
    await page.click('[data-agent="Codex"]');
    assert.match(await page.evaluate(()=>window.promptText),/masa.png/);
    assert.ok((await page.evaluate(()=>window.promptText)).includes(prefix));
    await page.click("#githubIdea");
    const params = new URL(await page.evaluate(() => window.draft)).searchParams;
    assert.equal(params.get("title"), prefix + " Kantine masa");
    assert.equal(params.get("template"), prefix.slice(0,-1) + ".yml");
    assert.equal(params.get("report"), "Dışarıda oturmak istiyorum");
    assert.equal(params.has("body"), false);
  }
  assert.equal(await page.locator("#copyPhoto,#photoNotice,#ideaNotice").count(),0);
  assert.ok(await page.isDisabled("#sendIdea"));
  assert.ok(await page.isVisible("#githubPhoto"));
  await page.click("#removePhoto");
  assert.ok(await page.isHidden("#githubPhoto"));
  await page.click("#githubIdea");
  const link = new URL(await page.evaluate(() => window.draft));
  assert.equal(link.pathname,"/AkdenizOS/AkdenizOS.github.io/issues/new");
  assert.match(link.searchParams.get("reference"),/model.glb/);
  assert.match(link.searchParams.get("game-context"),/"z": 12/);
  await page.keyboard.press("Escape");
  await page.setViewportSize({width:360,height:740});
  await page.click("#contribute");
  await page.setInputFiles("#ideaPhoto", { name:"masa.png", mimeType:"image/png", buffer });
  await page.evaluate(() => Object.defineProperty(navigator,"clipboard",{value:undefined}));
  await page.click('[data-agent="Codex"]');
  await page.waitForSelector("#manualPrompt");
  assert.match(await page.inputValue("#manualPrompt"), /masa.png/);
  assert.ok(await page.locator("#contribution").evaluate(el=>el.scrollWidth <= el.clientWidth));
});

test("a confirmed contribution becomes the agent reference without posting a real issue", async t => {
  const browser = await launch(t);
  const page = await browser.newPage({serviceWorkers:"block"});
  const posted = [];
  await page.route("**/*", async route => {
    const target = new URL(route.request().url());
    if (target.hostname === "challenges.cloudflare.com")
      return route.fulfill({ contentType:"application/javascript", body:'window.turnstile={render(el,opts){opts.callback("test");return "widget"}, reset(){}}' });
    if (target.pathname === "/api/config") return route.fulfill({json:{sitekey:"test", campusIssues:true}});
    if (target.pathname === "/api/campus/issues") {
      posted.push(route.request().postDataJSON());
      return route.fulfill({status:202,json:{id:"87654321-aaaa-bbbb-cccc-123456789abc"}});
    }
    if (!target.pathname.startsWith("/campus/")) return route.abort();
    return route.fulfill({response:await route.fetch({url:new URL(target.pathname,url).href})});
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator,"onLine",{value:false});
    Object.defineProperty(navigator,"clipboard",{value:{writeText(text){window.promptText=text;}}});
  });
  await page.goto("https://akdenizos.org/campus/");
  await enterCampus(page);
  await page.click("#playOffline");
  await page.click("#contribute");
  await page.fill("#ideaTitle","Koltuk");
  await page.fill("#ideaBody","E tuşuna bastığımda binemiyorum.");
  const buffer = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 2400;
    const ctx = canvas.getContext("2d"), pixels = ctx.createImageData(2400,2400);
    for (let i=0; i<pixels.data.length; i+=4) {
      pixels.data[i] = pixels.data[i+1] = pixels.data[i+2] = Math.random()*255;
      pixels.data[i+3] = 255;
    }
    ctx.putImageData(pixels,0,0);
    return canvas.toDataURL("image/jpeg",.98).split(",")[1];
  }), "base64");
  assert.ok(buffer.length > 1500000);
  await page.setInputFiles("#ideaPhoto", {name:"test.jpg",mimeType:"image/jpeg",buffer});
  await page.evaluate(() => { window.open = url => { window.draft = url; }; });
  await page.click("#githubIdea");
  const draft = new URL(await page.evaluate(() => window.draft));
  assert.equal(draft.searchParams.get("title"), "bug: Koltuk");
  assert.match(draft.searchParams.get("game-context"), /<details>[\s\S]*"cameraYawRad"[\s\S]*<\/details>/);
  assert.equal(posted.length,0);
  assert.equal(await page.locator("#contribution .brandIcon").count(),3);
  await page.click("#sendIdea",{timeout:4000});
  await page.waitForSelector("#ideaSent");
  assert.equal(posted.length,1);
  assert.equal(posted[0].title, "bug: Koltuk");
  assert.match(posted[0].body,/Mühendislik/);
  const jpeg = Buffer.from(posted[0].image, "base64");
  assert.ok(jpeg.length <= 1500000 && jpeg.length > 0);
  assert.equal(jpeg.readUInt16BE(),0xffd8);
  assert.equal(jpeg.readUInt16BE(jpeg.length-2),0xffd9);
  assert.match(await page.getAttribute("#ideaSent a","href"), /kampus-87654321/);
  await page.click('[data-agent="Codex"]');
  assert.match(await page.evaluate(()=>window.promptText), /kampus-87654321/);
  await page.click("#anotherIdea");
  await page.click('[data-agent="Claude Code"]');
  assert.doesNotMatch(await page.evaluate(()=>window.promptText), /kampus-87654321/);
});

test("chat preserves momentum and ignores game shortcuts while typing", async t => {
  const browser = await launch(t, true);
  const page = await isolatedLobby(browser)();
  await page.goto(url);
  await enterCampus(page);
  await page.waitForSelector("#cove.connected");
  await page.focus("#water");
  const mapPosition = () => page.locator("#miniMap canvas").evaluate(el => el.style.transform);
  await page.keyboard.down("w");
  await page.waitForTimeout(350);
  await page.keyboard.press("Enter");
  await page.keyboard.down("w");
  await page.keyboard.up("w");
  const start = await mapPosition();
  await page.keyboard.type("w a s d 3");
  await page.waitForTimeout(550);
  assert.equal(await page.inputValue("#writeBay input"), "w a s d 3");
  assert.notEqual(await mapPosition(), start);
  assert.equal(await page.isVisible("#cove.driving"), false);
  await page.keyboard.press("Enter");
  assert.equal(await page.evaluate(() => document.activeElement.id), "water");
  await page.keyboard.press("3");
  await page.keyboard.down("w");
  await page.waitForFunction(() => parseInt(document.querySelector("#ride span").textContent) > 28, null, {timeout:5000});
  await page.keyboard.press("Enter");
  await page.keyboard.up("w");
  await page.keyboard.type("h v e");
  await page.waitForTimeout(400);
  assert.ok(parseInt(await page.innerText("#ride span")) > 0);
  await page.keyboard.press("Escape");
  await page.keyboard.down("Space");
  await page.waitForFunction(() => document.querySelector("#ride span").textContent === "0 km/sa", null, {timeout:2500});
  await page.keyboard.up("Space");
});

test("exploration rewards each stop once, restores preferences and keeps the mobile map reachable", async t => {
  const browser = await launch(t);
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.route("**/campus-lobi.txt", r => r.fulfill({ body: "" }));
  await page.goto(url);
  await enterCampus(page);
  await page.click("#playOffline");
  await page.keyboard.press("b");
  await page.click("#openAppearance");
  await page.selectOption("#outfit", "6");
  await page.selectOption("#gown", { label: "Bordo" });
  await page.selectOption("#cap", { label: "Kep yok" });
  await page.click("#appearance [data-close]");
  await page.keyboard.press("b");
  await page.selectOption("#skyMode", "night");
  await page.waitForSelector("#miniMap.night");
  await page.click("#exploreMap");
  for (const place of ["Olbia", "Yakut", "Olbia"]) {
    await page.fill("#placeSearch", place);
    await page.press("#placeSearch", "Enter");
    await page.waitForFunction(name => document.querySelector("#region strong").textContent.includes(name), place);
    await page.keyboard.press("m");
  }
  await page.keyboard.press("Escape");
  assert.equal(await page.textContent("#journey strong"), "60 XP");
  await page.reload();
  await enterCampus(page);
  await page.click("#playOffline");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click("#journey");
  assert.equal(await page.inputValue("#outfit"), "6");
  assert.equal(await page.inputValue("#gown"), "1");
  assert.equal(await page.inputValue("#cap"), "1");
  assert.equal(await page.inputValue("#skyMode"), "night");
  assert.equal(await page.locator("#missions .done").count(), 2);
  await page.click("#exploration .close");
  await page.click("#atlasOpen");
  assert.ok(await page.isVisible("#atlas"));
  assert.deepEqual(errors, []);
});

test("nearby players earn a high five only after both react", async t => {
  const browser = await launch(t, true);
  const next = isolatedLobby(browser);
  const host = await next(), guest = await next();
  for (const p of [host, guest]) {
    await p.goto(url);
    await enterCampus(p);
    await p.waitForSelector("#cove.connected");
  }
  await host.waitForSelector(".vessel:not(.own)", { state: "attached" });
  for (const p of [host, guest]) {
    assert.equal(await p.textContent("#journey strong"), "0 XP");
    await p.click("#reactions");
    await p.click('[aria-label="Çak bir beşlik"]');
    if (p === host) await guest.locator("#bayChat").filter({hasText:"🙌"}).waitFor({state:"attached"});
  }
  for (const p of [host, guest])
    await p.waitForFunction(() => document.querySelector("#journey strong").textContent === "30 XP", null, {timeout:6000});
});

test("one click enables free look through vehicle changes and the map releases the mouse", async t => {
  const browser = await launch(t);
  const page = await browser.newPage();
  await page.route("**/campus-lobi.txt", r => r.fulfill({body:""}));
  await page.goto(url);
  await enterCampus(page);
  await page.click("#playOffline");
  await page.click("#water", { position: { x: 450, y: 200 } });
  await page.waitForFunction(() => document.pointerLockElement?.id === "water", null, {timeout:4000});
  const heading = () => page.locator("#miniMap .sight").evaluate(el => el.style.transform);
  await page.mouse.move(100, 200);
  const before = await heading();
  await page.mouse.move(400, 200, {steps:8});
  await page.waitForFunction(value => document.querySelector("#miniMap .sight").style.transform !== value, before, {timeout:3000});
  await page.keyboard.press("1");
  await page.waitForSelector("#cove.driving");
  assert.equal(await page.evaluate(() => document.pointerLockElement?.id), "water");
  await page.keyboard.press("m");
  await page.waitForSelector("#atlas");
  await page.waitForFunction(() => !document.pointerLockElement, null, {timeout:3000});
});

test("the title screen stays outside the lobby until the visitor enters", async t => {
  const browser = await launch(t, true);
  const page = await isolatedLobby(browser)();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(url);
  await page.waitForSelector("#enterCampus");
  await page.keyboard.press("m");
  await page.keyboard.press("3");
  await page.waitForTimeout(1500);
  assert.equal(await page.locator(".hud:visible,.campusTools:visible,#atlas:visible").count(), 0);
  assert.equal(await page.locator("#cove.connected,#cove.driving").count(), 0);
  assert.equal(await page.textContent("#titleProgress"), "Seviye 1 · 0 XP");
  await enterCampus(page);
  await page.waitForSelector("#cove.connected");
  assert.equal(await page.evaluate(() => document.activeElement.id), "water");
  assert.ok(await page.isVisible("#miniMap"));
  await enterFaculty(page);
  assert.deepEqual(errors, []);
});

test("a tapped jump stays on foot while a held one takes off, flies and lands", async t => {
  const browser = await launch(t);
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.route("**/campus-lobi.txt", r => r.fulfill({ body: "" }));
  await page.goto(url);
  await enterCampus(page);
  await page.click("#playOffline");
  await page.focus("#water");
  const label = page.locator("#ride span");
  const mapPosition = () => page.locator("#miniMap canvas").evaluate(el => el.style.transform);
  await page.keyboard.press("Space");
  await page.waitForTimeout(900);
  assert.equal(await label.textContent(), "Araç");
  const start = await mapPosition();
  await page.keyboard.down("Space");
  // Running tops out at 25 km/h, so this speed is only reachable in the air.
  await page.waitForFunction(() => parseInt(document.querySelector("#ride span").textContent) > 100, null, {timeout:8000});
  await page.keyboard.press("3");
  assert.match(await page.innerText("#bayHint"), /düz ve açık/);
  assert.equal(await page.locator("#cove.driving").count(), 0);
  await page.keyboard.up("Space");
  await page.waitForFunction(() => document.querySelector("#ride span").textContent === "Araç", null, {timeout:20000});
  const landed = await mapPosition();
  assert.notEqual(landed, start);
  await page.keyboard.down("w");
  await page.waitForFunction(value => document.querySelector("#miniMap canvas").style.transform !== value, landed);
  await page.keyboard.up("w");
  assert.equal(await label.textContent(), "Araç");
  assert.equal(await page.evaluate(() => document.querySelector("#water").getContext("webgl2").getError()), 0);
  assert.deepEqual(errors, []);
});
