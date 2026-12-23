import test from "node:test";
import assert from "node:assert/strict";
import { colors } from "../students.js";
import { canDrive, slide } from "../campus.js";
import { limitPackets, packMove, readMove, harbor, acceptView, spawn, hues, playerName, departure, voyage } from "../fleet.js";

const hello = { type: "hello", id: 0, ...spawn, mode: "idle", span: 1500000, until: 0, rounds: 2 };

function crew() {
  const hub = harbor();
  const received = new Map();
  function send(key, event = hello) {
    hub.receive(key, event.type === "move" ? packMove(event) : event, packet => {
      if (packet.type === "moves") {
        for (const [id, row] of packet.batch) received.set(key, { type: "move", id, ...readMove(row) });
      } else received.set(key, structuredClone(packet));
    });
    return received.get(key);
  }
  return { hub, send, received };
}

test("one slot per member, bounded roster and departure frees a spot", () => {
  const { hub, send, received } = crew();
  assert.equal(hues.length, 20);
  assert.equal(new Set(colors).size, 20);
  for (let i = 0; i < 20; i++) assert.equal(send(i).me, i);
  assert.equal(send("extra").type, "full");
  const view = received.get(0);
  assert.equal(acceptView(view).boats.length, hues.length);
  assert.equal(new Set(view.boats.map(b => b.x + "/" + b.z)).size, hues.length);
  for (const { x, z, yaw } of view.boats) {
    assert.deepEqual(slide(x, z, 0, 0), [x, z]);
    assert.ok(canDrive(x, z, yaw, 3));
  }
  hub.remove(3);
  assert.equal(received.get(0).boats.length, hues.length - 1);
  assert.equal(send("extra").me, 3);
});

test("display names are optional, normalized and tied to the sender", () => {
  const { send, received } = crew();
  send("first");
  send("other", { ...hello, alias: "  Efe   Kuruçay " });
  assert.deepEqual(received.get("first").boats.map(b => b.alias), ["", "Efe Kuruçay"]);
  send("other", { ...hello, type:"status", alias:"Deniz" });
  assert.deepEqual(received.get("first").boats.map(b => b.alias), ["", "Deniz"]);
  assert.equal(playerName("a".repeat(45)).length, 18);
  assert.equal(playerName({}), "");
  assert.equal(playerName("<a>"), "a");
});

test("a sender can move and speak only for its boat, without exposing extra fields", () => {
  const { send, received } = crew();
  send("m", { ...hello, task: "özel" });
  send("n");
  const roster = received.get("m").boats;
  assert.equal("task" in roster[0], false);
  send("n", { type: "move", ...spawn, id: 0, x: 26, z: 10, task: "özel" });
  assert.deepEqual(received.get("m"), { type: "move", ...spawn, id: 1, x: 26, z: 10 });
  send("m", { type: "move", ...spawn, z: NaN });
  send("m", { type: "move", ...spawn, x: 3000 });
  send("m", { type: "move", ...spawn, jump: 800 });
  assert.equal(received.get("m").id, 1);
  send("n", { type: "say", id: 0, text: " hey ".repeat(70) });
  const message = received.get("m");
  assert.equal(message.id, 1);
  assert.equal(message.text.length, 120);
  send("n", { type: "say", text: "second" });
  assert.equal(received.get("m"), message);
});

test("clients reject malformed or impossible views", () => {
  const view = { me: 0, boats: [hello] };
  assert.ok(acceptView(view));
  assert.equal(acceptView({ ...view, boats: [hello, hello] }), undefined);
  assert.equal(acceptView({ ...view, boats: [{ ...hello, span: 0 }] }), undefined);
  assert.equal(acceptView({ ...view, me: 3 }), undefined);
  assert.equal(acceptView({ ...view, boats: [{ ...hello, x: 3000 }] }), undefined);
});

test("every visitor in the same minute sees the same departure and end", () => {
  const at = Date.UTC(2026, 11, 13, 17, 30);
  const start = departure(at);
  assert.equal(start, at + 60_000);
  assert.equal(start, departure(at + 59_999));
  assert.equal(departure(start), start + 60_000);
  assert.equal(voyage(start, start - 1), undefined);
  const onTime = voyage(start, start);
  const lateTick = voyage(start, start + 3500);
  assert.deepEqual(onTime, lateTick);
  assert.equal(onTime.until, start + 25 * 60_000);
  assert.equal(voyage(start, onTime.until), undefined);
});

test("only a valid departure can be advertised, each participant controls their own readiness", t => {
  const now = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now });
  const { send, received } = crew();
  send(0);
  send(1);
  const ready = departure(now);
  const update = { ...hello, type: "status", ready, id: 1 };
  send(0, { ...update, ready: ready + 1 });
  assert.equal(received.get(1).boats[0].ready, 0);
  send(0, update);
  assert.equal(received.get(1).boats[0].ready, ready);
  assert.equal(received.get(1).boats[1].ready, 0);
  t.mock.timers.tick(250);
  send(0, { ...update, ready: 0 });
  assert.equal(received.get(1).boats[0].ready, 0);
});

test("classroom coordinates stay in bounds and private labels stay local", () => {
  const view = {me: 0};
  const at = coords => acceptView({...view, boats:[{...hello,...coords}]});
  assert.equal(at({ room: 2, x: 0, z: 5, task: "özel" }).boats[0].task, undefined);
  assert.equal(at({ room: 2, x: 0, z: 5 }).boats[0].room, 2);
  assert.equal(at({ room: 2, z: -20 }), undefined);
  assert.equal(at({ room: -1 }), undefined);
  assert.equal(at({ room: 1.5 }), undefined);
  assert.equal(at({ room: 1, z: -22 }).boats[0].room, 1);
});

test("other players see the brake light turn on and off",t=>{
  t.mock.timers.enable({apis:["Date"],now:Date.now()});
  const {send,received}=crew();
  send("driver");
  send("viewer");
  for (const braking of [true,false]) {
    t.mock.timers.tick(86);
    send("driver",{type:"move",...spawn,vehicle:3,braking});
    assert.equal(received.get("viewer").braking,braking);
  }
});

test("vehicle state is shared outdoors and invalid combinations are dropped",()=>{
  const at=coords=>acceptView({me:0,boats:[{...hello,...coords}]});
  for(const vehicle of [1,2,3])assert.equal(at({vehicle}).boats[0].vehicle,vehicle);
  assert.equal(at({vehicle:3,braking:true}).boats[0].braking,true);
  assert.equal(at({vehicle:3,braking:undefined}).boats[0].braking,false);
  assert.equal(at({vehicle:3,braking:1}),undefined);
  assert.equal(at({vehicle:0,braking:true}),undefined);
  assert.equal(at({vehicle:4}),undefined);
  assert.equal(at({vehicle:3,room:2,z:0}),undefined);
  assert.equal(at({vehicle:2,jump:1}),undefined);
  assert.equal(at({vehicle:1,rod:1}),undefined);
});

const board = { type: "board", driver: 0 };

test("the coordinator allocates distinct car seats and reuses the released seat", () => {
  const { send, hub } = crew();
  send(0, { ...hello, vehicle: 3 });
  for (const [id, x] of [[1, 2], [2, -2], [3, 3.5], [4, -3.5]]) send(id, { ...hello, x });
  for (const id of [1, 2, 3]) {
    const { boats } = acceptView(send(id, { ...board, id: 4, passenger: 3 }));
    assert.equal(boats[id].driver, 0);
    assert.equal(boats[id].passenger, id);
    assert.equal(boats[id].vehicle, 3);
  }
  assert.equal(send(4, board).type, "denied");
  assert.equal(send(4, { ...board, driver: 2 }).type, "denied");
  assert.equal(send(2, { type: "unboard" }).boats[2].vehicle, 0);
  assert.equal(send(4, board).boats[4].passenger, 2);
  hub.remove(1);
  assert.equal(send(2, board).boats.find(b => b.id === 2).passenger, 1);
});

test("boarding requires a nearby, slow motorcycle or car and a grounded pedestrian", t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const { send } = crew();
  send(0, { ...hello, vehicle: 1 });
  send(1, { ...hello, x: 2 });
  assert.equal(send(1, board).type, "denied");
  send(0, { type: "move", ...spawn, vehicle: 2 });
  t.mock.timers.tick(100);
  send(0, { type: "move", ...spawn, vehicle: 2, x: 1 });
  assert.equal(send(1, board).type, "denied");
  t.mock.timers.tick(310);
  send(2, { ...hello, x: 5 });
  assert.equal(send(2, board).type, "denied");
  for (const coords of [{ room: 1, z: 3 }, { jump: 1 }, { rod: 1 }, { vehicle: 3 }]) {
    t.mock.timers.tick(100);
    send(2, { type: "move", ...spawn, ...coords });
    assert.equal(send(2, board).type, "denied");
  }
  send(2, { type: "move", ...spawn });
  assert.equal(acceptView(send(1, board)).boats[1].passenger, 1);
  assert.equal(send(2, board).type, "denied");
});

test("a single driver update moves all riders, and exit or disconnection releases them", () => {
  for (const exit of ["disconnect", 0, 2]) {
    const { send, received, hub } = crew();
    send(0, { ...hello, vehicle: 3 });
    send(1);
    send(1, board);
    const moved = { type: "move", ...spawn, x: 18, yaw: 2, vehicle: 3, braking: true };
    send(0, moved);
    assert.deepEqual(received.get(1), { ...moved, id: 0 });
    send(1, { type: "move", ...spawn, x: -42 });
    assert.deepEqual(received.get(0), { ...moved, id: 0 });
    const passenger = acceptView(send(2)).boats[1];
    assert.deepEqual([passenger.x, passenger.yaw, passenger.braking], [18, 2, true]);
    if (exit === "disconnect") hub.remove(0);
    else send(0, { ...moved, vehicle: exit, braking: false });
    const released = acceptView(received.get(1)).boats.find(b => b.id === 1);
    assert.deepEqual([released.x, released.vehicle, released.braking], [18, 0, false]);
    assert.ok(!("driver" in released) && !("passenger" in released));
  }
});

test("hello, move and malformed snapshots cannot grant passenger seats", () => {
  const { send, received } = crew();
  const car = { ...hello, vehicle: 3 };
  const rider = { ...car, id: 1, passenger: 1, driver: 0 };
  send(0, car);
  const entrant = send(1, rider).boats[1];
  assert.equal(entrant.vehicle, 0);
  assert.equal(entrant.driver, undefined);
  send(1, { ...rider, type: "move", vehicle: 0 });
  assert.equal(received.get(0).passenger, undefined);
  const view = (...boats) => acceptView({ me: 0, boats: [car, ...boats] });
  for (const fields of [{driver: 1}, {driver: 2}, {vehicle: 2}, {x: 54}, {passenger: 4}, {passenger: 0}]) {
    assert.equal(view({ ...rider, ...fields }), undefined);
  }
  assert.equal(view(rider, { ...rider, id: 2 }), undefined);
  assert.equal(view(rider, { ...rider, id: 2, driver: 1 }), undefined);
});

test("only a driver can honk, with an enforced cooldown and sender identity", t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const { send, received } = crew();
  send(0, { ...hello, vehicle: 3 });
  send(1);
  send(2);
  send(1, board);
  const horn = { type: "horn", id: 2 };
  send(1, horn);
  send(2, horn);
  assert.equal(received.get(0).type, "view");
  send(0, horn);
  const first = received.get(2);
  assert.deepEqual(first, { type: "horn", id: 0 });
  t.mock.timers.tick(649);
  send(0, horn);
  assert.equal(received.get(2), first);
  t.mock.timers.tick(1);
  send(0, horn);
  assert.notEqual(received.get(2), first);
});

test("releasing a horn reaches the lobby once and only from the player sounding it", () => {
  const { send, received } = crew();
  send(0, { ...hello, vehicle: 3 });
  send(1);
  const hush = { type: "hush", id: 0 };
  send(0, hush);
  assert.equal(received.get(1).type, "view");
  send(0, { type: "horn" });
  send(1, hush);
  assert.equal(received.get(1).type, "horn");
  send(0, hush);
  const release = received.get(1);
  assert.deepEqual(release, { type: "hush", id: 0 });
  send(0, hush);
  assert.equal(received.get(1), release);
});

test("a full lobby distributes one bounded movement batch and never replays stale seats", t => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.now() });
  const hub = harbor();
  const packets = [];
  for (let id = 0; id < 20; id++) hub.receive(id, hello, packet => packets.push(packet));
  packets.length = 0;
  for (let id = 0; id < 20; id++) {
    const row = packMove({ ...spawn, x: id, vehicle: id === 19 ? 3 : 0 });
    hub.receive(id, row);
  }
  assert.equal(packets.length, 0);
  t.mock.timers.tick(32);
  assert.equal(packets.length, 20);
  const { type, batch } = packets[0];
  assert.equal(type, "moves");
  assert.equal(batch.length, 20);
  for (const [id, row] of batch) assert.equal(readMove(row).x, id);
  packets.length = 0;
  t.mock.timers.tick(300);
  hub.receive(18, packMove({ ...spawn, x: 17.5 }));
  hub.receive(18, { type: "board", driver: 19 });
  t.mock.timers.tick(100);
  assert.equal(packets.length, 20);
  assert.equal(acceptView(packets[0]).boats[18].driver, 19);
  packets.length = 0;
  hub.receive(19, packMove({ ...spawn, x: 21, vehicle: 3 }));
  hub.remove(19);
  hub.receive("replacement", hello, () => {});
  t.mock.timers.tick(100);
  assert.ok(packets.every(p => p.type === "view"));
  assert.equal(acceptView(packets.at(-1)).boats[18].vehicle, 0);
});

test("compact positions preserve controls and reject extra fields or invalid values", () => {
  const coords = { ...spawn, x: -123.42, z: 543.9, yaw: -3.14, vehicle: 3, braking: true };
  const row = packMove({ ...coords, id: 19, task: "özel" });
  assert.deepEqual(readMove(row), coords);
  for (const data of [null, {}, row.slice(1), [...row, 19], packMove({ ...coords, x: NaN }),
      packMove({ ...coords, room: 2 }), packMove({ ...coords, braking: 1 })]) {
    assert.equal(readMove(data), undefined);
  }
});

test("packet bursts are bounded per peer without starving a second connection", t => {
  let now = 0;
  t.mock.method(performance, "now", () => now);
  function peer() {
    const conn = {
      closed: 0, received: 0,
      on(name, handler) { assert.equal(name, "data"); this.receive = handler; },
      close() { this.closed++; }
    };
    limitPackets(conn, () => conn.received++);
    return conn;
  }
  const first = peer(), second = peer();
  for (let i = 0; i < 100; i++) first.receive({});
  assert.equal(first.closed, 1);
  assert.equal(first.received, 48);
  for (let i = 0; i < 120; i++) {
    second.receive({});
    now += 86;
  }
  assert.equal(second.closed, 0);
  assert.equal(second.received, 120);
});

test("appearance is bounded on both lobby boundaries", () => {
  const { send } = crew();
  const view = send("guest", { ...hello, outfit: 6 });
  assert.equal(acceptView(view).boats[0].outfit, 6);
  view.boats[0].outfit = 24;
  assert.equal(acceptView(view).boats[0].outfit, null);
  assert.equal(send("guest", { ...hello, type: "status", outfit: "1" }).boats[0].outfit, null);
});
