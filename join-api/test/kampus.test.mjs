import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { Miniflare } from "miniflare";
import handler from "../src/index";
import { campusCategory } from "../../.github/scripts/campus-category.mjs";

// Two pixels per side, encoded by the browser canvas.
const jpeg = "/9j/4AAQSkZJRgABAQAAAQABAAD/4gHYSUNDX1BST0ZJTEUAAQEAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADb/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/2wBDAQMDAwQDBAgEBAgQCwkLEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBD/wAARCAACAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAn/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AJVAA//Z";

test("guest submissions require verification and are only consumed by the publisher", async t => {
  const mf = new Miniflare({ workers: [{ config: { name: "test", compatibilityDate: "2026-11-16", env: {DB: {type: "d1", name: "test"}}, manifest: { mainModule: "index.js", modules: {"index.js": {type: "esm", contents: "export default {fetch(){return new Response('ok')}}"}}} } }] });
  t.after(() => mf.dispose());
  const db = await mf.getD1Database("DB");
  const schema = await readFile(new URL("../schema.sql", import.meta.url), "utf8");
  await db.exec(schema.replace(/\n/g, " "));
  const origin = "https://akdenizos.org";
  const env = {
    DB: db, SITE_ORIGINS: origin, TURNSTILE_HOSTNAMES: "akdenizos.org", TURNSTILE_SECRET_KEY: "test",
    SUBMISSIONS: { limit: async ({key}) => ({success: key === "campus/192.0.2.1"}) }
  };
  const report = { kind: "world", title: "map-improvements: Olbia", body: "@someone ![image](https://example.org)\n### Oyun içi konum (metre)\nX 1.35", token: "example" };
  const submit = data => handler.fetch(new Request(origin + "/api/campus/issues", {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.1" },
    body: JSON.stringify(data)
  }), env, {});
  const queue = (key, id) => handler.fetch(new Request(origin + "/api/campus/queue" + (id ? "?id=" + id : ""), {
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
  action = "campus";
  assert.equal((await submit({...report, title:"bug: Olbia"})).status,400);
  assert.equal((await submit({...report, title:"map-improvements: "})).status,400);
  for (const [kind,title] of [["bug","bug: Koltuk"],["feature","new-feature: Müzik"]]) {
    const response = await submit({...report,kind,title});
    assert.equal(response.status,202);
    assert.equal((await (await queue("test-only")).json())[0].title,title);
    await queue("test-only",(await response.json()).id);
  }
  assert.equal((await submit({...report, image:"not-an-image"})).status,400);
  assert.equal((await submit({...report, image:"A".repeat(2000000)})).status,413);
  const result = await submit({...report, email:"ignore", labels:["admin"], repo:"other"});
  assert.equal(result.status, 202);
  const { id } = await result.json();
  assert.match(id,/^[0-9a-f-]{36}$/);
  assert.deepEqual(await (await submit(report)).json(), {id});
  const allowed = env.SUBMISSIONS.limit;
  env.SUBMISSIONS.limit = async () => ({success:false});
  const throttled = await submit(report);
  assert.equal(throttled.status,429);
  assert.equal(throttled.headers.get("Retry-After"),"60");
  env.SUBMISSIONS.limit = allowed;
  assert.equal((await queue("invalid")).status,401);
  assert.equal((await queue("invalid",id)).status,401);
  assert.deepEqual(await (await queue("test-only")).json(), [{id,hasImage:0,title:report.title,body:report.body.replace("@","＠").replace("![","! [")}]);
  assert.equal((await queue("test-only",id)).status,200);
  assert.deepEqual(await (await queue("test-only")).json(), []);
  const sample = Buffer.from(jpeg, "base64");
  const large = Buffer.concat([sample.subarray(0,-2), Buffer.alloc(1490000 - sample.length), sample.subarray(-2)]).toString("base64");
  const withPhoto = await submit({...report,image:large});
  assert.equal(withPhoto.status,202);
  const photoId = (await withPhoto.json()).id;
  const getPhoto = () => handler.fetch(new Request(origin + "/api/campus/queue?id=" + photoId, {
    headers: { Authorization: "Bearer test-only" }
  }),env,{});
  assert.equal((await (await queue("test-only")).json())[0].hasImage,1);
  assert.equal((await (await getPhoto()).json()).image.length,large.length);
  await queue("test-only",photoId);
  assert.equal((await getPhoto()).status,404);
  await db.prepare(`WITH RECURSIVE nums(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM nums WHERE n<119)
    INSERT INTO campus_issues (id,title,body,image) SELECT n, 'sample','test', CASE WHEN n<=48 THEN 'photo' END FROM nums`).run();
  assert.equal((await submit({...report,image:jpeg})).status,503);
  const last = await submit(report);
  assert.equal(last.status,202);
  const duplicate = await submit(report);
  assert.deepEqual(await duplicate.json(),await last.json());
  const full = await submit({...report,title:"map-improvements: Kampüs"});
  assert.equal(full.status,503);
  assert.deepEqual(await full.json(),{error:"queue_full"});
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM campus_issues").first()).n,120);
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM applications").first()).n,0);
});

test("campus forms and automation share the same categories", async () => {
  for (const [slug,expectedType] of [["bug","Bug"],["new-feature","Feature"],["map-improvements","Task"]]) {
    const form = await readFile(new URL("../../.github/ISSUE_TEMPLATE/" + slug + ".yml", import.meta.url), "utf8");
    const { labels, type } = campusCategory(slug + ": Öneri");
    assert.ok(form.includes("labels: " + JSON.stringify(labels)));
    assert.doesNotMatch(form, /^type:/m);
    assert.equal(type,expectedType);
  }
  assert.equal(campusCategory("Diğer öneri"), undefined);
  assert.equal(campusCategory("foo: bug: örnek"), undefined);
});

test("publishing retries acknowledge the same GitHub issue without creating another", async t => {
  const report = { id:"sample", title:"map-improvements: Olbia", body:"### Harita\n\nOlbia @example\n/assign\n![foto](https://example.org)\n\n### Oyun içi konum (metre)\n```json\n{\"place\":\"Olbia\",\"z\":12}\n```" };
  const published = [];
  t.mock.method(globalThis,"fetch", async (url, init) => {
    if (url.includes("/queue")) {
      if (init.method === "GET") return Response.json([report]);
      assert.ok(url.endsWith("?id=sample"));
      return Response.json({ok:true});
    }
    if (init.method === "GET") return Response.json(published);
    published.push(JSON.parse(init.body));
    return Response.json(published[0]);
  });
  process.env.GH_TOKEN = process.env.KAMPUS_QUEUE_KEY = "test-only";
  await import("../../.github/scripts/kampus-issues.mjs?attempt=1");
  await import("../../.github/scripts/kampus-issues.mjs?attempt=2");
  assert.equal(published.length,1);
  assert.deepEqual(published[0].labels, ["🗺️ Map improvements"]);
  assert.equal(published[0].type, "Task");
  assert.match(published[0].body,/^### Harita\n\nOlbia ＠example/);
  assert.doesNotMatch(published[0].body,/^\/assign|!\[foto\]|^    ###/m);
  assert.match(published[0].body,/<details>[\s\S]*```json[\s\S]*"z": 12[\s\S]*<\/details>/);
  assert.ok(published[0].body.endsWith("kampus-sample"));
});

test("a verified release photo is reused on retry and only acknowledged with its issue", async t => {
  const report = { id:"snapshot", title:"map-improvements: Olbia", body:"guest", hasImage:1 };
  const assets = [], published = [];
  let acknowledged = 0, uploads = 0;
  const bytes = Buffer.from(jpeg, "base64");
  const digest = "sha256:" + createHash("sha256").update(bytes).digest("hex");
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (url.includes("/queue")) {
      if (init.method === "DELETE") { acknowledged++; return Response.json({ok:true}); }
      return Response.json(url.endsWith("?id=snapshot") ? {image:jpeg} : [report]);
    }
    if (url.includes("releases/tags/")) return assets.length ? Response.json({id:17,assets}) : new Response(null,{status:404});
    if (url.endsWith("/releases")) return Response.json({id:17,assets});
    if (url.startsWith("https://uploads.github.com/")) {
      uploads++;
      assert.deepEqual(init.body,bytes);
      assert.equal(init.headers["Content-Type"],"image/jpeg");
      assets.push({name:"snapshot.jpg",state:"uploaded",size:bytes.length,digest:"invalid"});
      return Response.json(assets[0]);
    }
    if (init.method === "GET") return Response.json(published);
    published.push(JSON.parse(init.body));
    return Response.json(published[0]);
  });
  process.env.GH_TOKEN = process.env.KAMPUS_QUEUE_KEY = "test-only";
  const code = process.exitCode;
  try {
    await import("../../.github/scripts/kampus-issues.mjs?photo=failed");
    assert.equal(process.exitCode,1);
    assert.equal(acknowledged,0);
    assert.equal(published.length,0);
    process.exitCode = code;
    assets[0].digest = digest;
    await import("../../.github/scripts/kampus-issues.mjs?photo=ok");
    await import("../../.github/scripts/kampus-issues.mjs?photo=retry");
    assert.equal(uploads,1);
    assert.equal(published.length,1);
    assert.match(published[0].body,/!\[Kampüs fotoğrafı\]\(https:\/\/github.com\/AkdenizOS\/AkdenizOS.github.io\/releases\/download\/kampus-gorselleri-1\/snapshot.jpg\)/);
    assert.equal(acknowledged,2);
  } finally { process.exitCode = code; }
});
