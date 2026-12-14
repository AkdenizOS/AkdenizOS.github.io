import { campusCategory } from "./campus-category.mjs";
import { cleanText, formatIssue } from "../../campus/issue-format.js";
import { createHash } from "node:crypto";

const queue = "https://akdenizos.org/api/campus/queue";
const repo = "AkdenizOS/AkdenizOS.github.io";
const api = "https://api.github.com/repos/" + repo;
const issues = api + "/issues";
const { GH_TOKEN, KAMPUS_QUEUE_KEY } = process.env;

async function request(url, token, method = "GET", body) {
  if (!token) throw new Error("Missing credentials");
  const photo = Buffer.isBuffer(body);
  const response = await fetch(url, {
    method, redirect: "error", signal: AbortSignal.timeout(15000),
    headers: { Authorization: "Bearer " + token, "Content-Type": photo ? "image/jpeg" : "application/json" },
    body: photo ? body : JSON.stringify(body)
  });
  if (response.status === 404 && url.startsWith(api + "/releases/tags/")) return null;
  if (!response.ok) throw new Error(method + " " + new URL(url).hostname + " " + response.status);
  return response.status === 204 ? null : response.json();
}

async function publishPhoto(reportUrl, id) {
  const { image } = await request(reportUrl, KAMPUS_QUEUE_KEY);
  const bytes = Buffer.from(image, "base64");
  const digest = "sha256:" + createHash("sha256").update(bytes).digest("hex");
  const name = id + ".jpg";
  for (let batch = 1; ; batch++) {
    const tag = "kampus-gorselleri-" + batch;
    const release = await request(api + "/releases/tags/" + tag, GH_TOKEN)
      ?? await request(api + "/releases", GH_TOKEN, "POST", {
        tag_name: tag, name: "Kampüs önerileri · Görseller " + batch,
        prerelease: true, make_latest: "false", body: "Oyundan gönderilen önerilerin herkese açık fotoğrafları."
      });
    let asset = release.assets.find(file => file.name === name);
    // GitHub can leave an empty starter asset after an interrupted upload.
    if (asset?.state === "starter" && asset.size === 0) {
      await request(api + "/releases/assets/" + asset.id, GH_TOKEN, "DELETE");
      asset = null;
    }
    if (!asset) {
      if (release.assets.length >= 950) continue;
      const upload = "https://uploads.github.com/repos/" + repo + "/releases/" + release.id + "/assets?name=" + name;
      asset = await request(upload, GH_TOKEN, "POST", bytes);
    }
    if (asset.state !== "uploaded" || asset.digest !== digest || asset.size !== bytes.length)
      throw new Error("Photo verification failed");
    return "https://github.com/" + repo + "/releases/download/" + tag + "/" + name;
  }
}

const pending = await request(queue, KAMPUS_QUEUE_KEY);
console.log("Pending reports:", pending.length);
if (pending.length) {
  // A retry after a failed acknowledgement must reuse the ticket.
  const recent = await request(issues + "?state=all&creator=github-actions%5Bbot%5D&per_page=100", GH_TOKEN);
  for (const { id, title, body, hasImage } of pending) {
    const marker = "Kayıt kodu · kampus-" + id;
    const reportUrl = queue + "?id=" + encodeURIComponent(id);
    try {
      const photo = hasImage ? await publishPhoto(reportUrl, id) : "";
      let issue = recent.find(item => item.body?.endsWith(marker));
      if (!issue) {
        const text = formatIssue(body);
        const attachment = photo ? "[![Kampüs fotoğrafı](" + photo + ")](" + photo + ")\n\n" : "";
        issue = await request(issues, GH_TOKEN, "POST", {
          ...campusCategory(title), title: cleanText(title), body: text + "\n\n" + attachment + "---\n\nOyun içi misafir önerisi · " + marker
        });
      }
      if (!issue.body?.endsWith(marker) || (photo && !issue.body.includes(photo)))
        throw new Error("Issue verification failed");
      await request(reportUrl, KAMPUS_QUEUE_KEY, "DELETE");
    } catch (error) {
      console.error("Report retained:", id, error.message);
      process.exitCode = 1;
    }
  }
}
