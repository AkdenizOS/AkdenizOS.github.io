const queue = "https://akdenizos.org/api/kampus/queue";
const issues = "https://api.github.com/repos/AkdenizOS/AkdenizOS.github.io/issues";
const { GH_TOKEN, KAMPUS_QUEUE_KEY } = process.env;

async function request(url, token, method = "GET", body) {
  if (!token) throw new Error("Missing credentials");
  const response = await fetch(url, {
    method, redirect: "error", signal: AbortSignal.timeout(15000),
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  if (!response.ok) throw new Error(method + " " + new URL(url).hostname + " " + response.status);
  return response.json();
}

const pending = await request(queue, KAMPUS_QUEUE_KEY);
console.log("Pending reports:", pending.length);
if (pending.length) {
  // A retry after a failed acknowledgement must reuse the ticket.
  const recent = await request(issues + "?state=all&creator=github-actions%5Bbot%5D&per_page=100", GH_TOKEN);
  for (const { id, title, body } of pending) {
    const marker = "Kayıt kodu · kampus-" + id;
    if (!recent.some(issue => issue.body?.endsWith(marker))) {
      // Render untrusted guest text literally, including any Markdown or slash commands.
      const text = body.split(/\r?\n/).map(line => "    " + line).join("\n");
      await request(issues, GH_TOKEN, "POST", {
        title, body: "Oyun içi misafir önerisi\n\n" + text + "\n\n" + marker
      });
    }
    await request(queue + "?id=" + encodeURIComponent(id), KAMPUS_QUEUE_KEY, "DELETE");
  }
}
