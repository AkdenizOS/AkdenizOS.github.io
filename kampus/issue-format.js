const invisible = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u;

export function validReference(value) {
  if (!/^https:\/\/[^\s<>\\]+$/i.test(value) || invisible.test(value)) return false;
  try {
    const url = new URL(value);
    return !url.username && !url.password;
  } catch { return false; }
}

export function cleanText(value) {
  return value.replace(new RegExp(invisible, "gu"), "");
}

// Only the template supplies Markdown. Guest input must not trigger commands, mentions or embeds.
function plain(line) {
  return line.trim().replace(/&(?!(?:lt|gt|amp);)/g, "&amp;")
    .replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/@/g, "＠")
    .replace(/[\\`*_{}[\]#!~|]/g, "\\$&").replace(/^\//, "&#47;");
}

export function formatIssue(body) {
  const lines = cleanText(body).replace(/\r\n?/g, "\n").split("\n");
  const output = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^### (Hata|Harita|Yeni özellik|Geliştirme|Doğrulama)$/.test(line)) {
      output.push(line);
      if (lines[i + 1]) output.push("");
    } else if (line === "### Oyun içi konum (metre)" && lines[i + 1] === "```json") {
      const end = lines.indexOf("```", i + 2);
      if (end > i) {
        try {
          const position = JSON.parse(lines.slice(i + 2, end).join("\n"));
          output.push("**Oyun içi konum** · " + plain(position.place), "",
            "<details>", "<summary>Koordinatlar ve oyuncu durumu (metre)</summary>", "",
            "```json", JSON.stringify(position, null, 2), "```", "", "</details>");
          i = end;
          continue;
        } catch { /* Keep incomplete reports readable as text. */ }
      }
      output.push("### Oyun içi konum (metre)", "");
    } else if (line === "Referans" && /^https?:/i.test(lines[i + 1])) {
      const link = lines[++i];
      output.push(validReference(link) ? "**Referans** · <" + link + ">" : "Referans bağlantısı kaldırıldı.");
    } else {
      output.push(plain(line));
    }
  }
  return output.join("\n");
}
