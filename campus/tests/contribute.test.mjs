import test from "node:test";
import assert from "node:assert/strict";
import { cleanText, formatIssue, validReference } from "../issue-format.js";
import { gameLocation, agentPrompt, issueBody } from "../contribute.js";

const player = { x: 0, y: 1.02, z: 12, room: 0, yaw: 3.14, jump: 0, cameraYaw: -3.14, vehicle: 3, passenger: 2, alias: "Kişisel", task: "Gizli ders" };

test("opening captures a fixed public position, without names or personal courses", () => {
  const moving = { ...player };
  const location = gameLocation(moving);
  moving.x = 524;
  assert.equal(location.x, 0);
  assert.match(location.place, /Mühendislik/);
  assert.equal(location.vehicle, "otomobil");
  assert.equal(location.passenger, 2);
  assert.doesNotMatch(JSON.stringify(location), /Kişisel|Gizli ders/);
  assert.match(gameLocation({ ...player, room: 1 }).place, /Koridor/);
  assert.match(gameLocation({ ...player, room: 2 }).place, /Derslik 01/);
  assert.match(gameLocation({ ...player, x: 415, z: -420 }).place, /Teknokent/);
});

test("both agents can start from a queued submission, a draft or an empty form", () => {
  const draft = { kind:"world", title:"Olbia", description:"Oturma alanı", location:gameLocation(player), asset:"https://example.org/photo.jpg" };
  assert.match(issueBody(draft), /"cameraYawRad"/);
  assert.match(issueBody(draft), /olbia.js/);
  for (const agent of ["Codex","Claude Code"]) {
    const prompt = agentPrompt(agent,draft,"kampus-test");
    assert.ok(prompt.includes(agent) && prompt.includes("kampus-test") && prompt.includes("Yeni issue açma"));
    assert.ok(prompt.includes("/campus/") && prompt.includes("campus/ klasörüne"));
    assert.match(prompt, /Oturma alanı/);
    assert.match(prompt, /"passenger": 2/);
    assert.match(prompt, /Closes #N/);
    assert.match(agentPrompt(agent,draft), /açık issue/);
    assert.match(agentPrompt(agent,draft), /otomatik olarak Türkçe bir GitHub issue’su aç/);
    assert.doesNotMatch(agentPrompt(agent,draft), /issue numarasını sor/i);
    assert.match(agentPrompt(agent,{ kind:"bug" }), /önce ne yapmak istediğimi/);
  }
});

test("references and player input remain safe in both GitHub submission paths", () => {
  for (const link of ["http://example.org", "https://test:pass@example.org", "https://example.org/\u202efile", "https://bad url"]) {
    assert.equal(validReference(link), false);
  }
  assert.ok(validReference("https://example.org/olbia.jpg?x=2&y=4"));
  assert.equal(cleanText("Olbia\u202e · Çarşı"), "Olbia · Çarşı");
  const body = formatIssue(issueBody({
    kind: "world", description: "/assign\n@somebody\n<img>\n![image](https://example.org)",
    location: gameLocation(player), asset: "https://test:pass@example.org"
  }));
  assert.doesNotMatch(body, /@somebody|^\/assign|<img>|!\[image\]|test:pass/m);
  assert.match(body, /^### Harita\n\n/);
  assert.match(body, /<details>[\s\S]*"cameraYawRad"[\s\S]*<\/details>/);
});
