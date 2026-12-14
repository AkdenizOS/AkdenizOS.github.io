import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Miniflare } from "miniflare";
import handler from "../src/index";

test("guest submissions require verification and are only consumed by the publisher", async t => {
  const mf = new Miniflare({ workers: [{ config: { name: "test", compatibilityDate: "2026-11-16", env: {DB: {type: "d1", name: "test"}}, manifest: { mainModule: "index.js", modules: {"index.js": {type: "esm", contents: "export default {fetch(){return new Response('ok')}}"}}} } }] });
  t.after(() => mf.dispose());
  const db = await mf.getD1Database("DB");
  const schema = await readFile(new URL("../schema.sql", import.meta.url), "utf8");
  await db.exec(schema.replace(/\n/g, " "));
  const origin = "https://akdenizos.org";
  const env = {
    DB: db, SITE_ORIGINS: origin, TURNSTILE_HOSTNAMES: "akdenizos.org", TURNSTILE_SECRET_KEY: "test",
    SUBMISSIONS: { limit: async ({key}) => ({success: key === "kampus/192.0.2.1"}) }
  };
  const report = { kind: "world", title: "[Kampüs · Harita] Olbia", body: "@someone ![image](https://example.org)\n### Oyun içi konum (metre)\nX 1.35", token: "example" };
  const submit = data => handler.fetch(new Request(origin + "/api/kampus/issues", {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.1" },
    body: JSON.stringify(data)
  }), env, {});
  const queue = (key, id) => handler.fetch(new Request(origin + "/api/kampus/queue" + (id ? "?id=" + id : ""), {
    method: id ? "DELETE" : "GET", headers: { Authorization:"Bearer " + key }
  }), env, {});
  let action = "join";
  t.mock.method(globalThis, "fetch", async url => {
    assert.match(url, /siteverify/);
    return Response.json({success:true, hostname:"akdenizos.org", action});
  });
  assert.equal((await submit(report)).status, 503);
  env.KAMPUS_QUEUE_KEY = "test-only";
  assert.equal((await submit({...report, kind:"admin"})).status, 400);
  assert.equal((await submit({...report, body:"no position"})).status, 400);
  assert.equal((await submit(report)).status, 400);
  action = "kampus";
  const result = await submit({...report, email:"ignore", labels:["admin"], repo:"other"});
  assert.equal(result.status, 202);
  const { id } = await result.json();
  assert.match(id,/^[0-9a-f-]{36}$/);
  assert.equal((await queue("invalid")).status,401);
  assert.equal((await queue("invalid",id)).status,401);
  assert.deepEqual(await (await queue("test-only")).json(), [{id,title:report.title,body:report.body.replace("@","＠").replace("![","! [")}]);
  assert.equal((await queue("test-only",id)).status,200);
  assert.deepEqual(await (await queue("test-only")).json(), []);
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM applications").first()).n,0);
});

test("publishing retries acknowledge the same GitHub issue without creating another", async t => {
  const report = { id:"sample", title:"Olbia", body:"first\nsecond" };
  const published = [];
  t.mock.method(globalThis,"fetch", async (url, init) => {
    if (url.includes("/queue")) {
      if (init.method === "GET") return Response.json([report]);
      assert.ok(url.endsWith("?id=sample"));
      return Response.json({ok:true});
    }
    if (init.method === "GET") return Response.json(published);
    published.push(JSON.parse(init.body));
    return Response.json({number:1});
  });
  process.env.GH_TOKEN = process.env.KAMPUS_QUEUE_KEY = "test-only";
  await import("../../.github/scripts/kampus-issues.mjs?attempt=1");
  await import("../../.github/scripts/kampus-issues.mjs?attempt=2");
  assert.equal(published.length,1);
  assert.match(published[0].body,/    first\n    second/);
  assert.ok(published[0].body.endsWith("kampus-sample"));
});
