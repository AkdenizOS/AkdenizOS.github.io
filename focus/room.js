const pattern = /^[0-9a-f]{24}$/;
export function inviteCode(value) {
  const code = value.trim().split("#oda=").at(-1);
  return pattern.test(code) ? code : "";
}

function randomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, n => n.toString(16).padStart(2, "0")).join("");
}

// One host, one guest. Only the host sends timer changes.
export function openRoom(invite, events) {
  const host = !invite;
  const code = randomCode();
  let peer, channel, timeout;
  let closed = false;
  let connected = false;

  function close(reason) {
    if (closed) return;
    closed = true;
    clearTimeout(timeout);
    peer?.destroy();
    events.closed(reason);
  }

  function send(packet) {
    if (!channel?.open || closed) return false;
    try {
      channel.send(packet);
      return true;
    } catch {
      close("Bağlantı kesildi. Sayacın sende.");
      return false;
    }
  }

  function attach(connection) {
    if (channel || closed) {
      connection.close();
      return;
    }
    channel = connection;
    if (host) timeout = setTimeout(fail, 20_000);
    channel.on("open", () => {
      if (closed) return;
      clearTimeout(timeout);
      connected = true;
      // No more invitations or signaling traffic once the data channel is open.
      peer.disconnect();
      events.connected(host);
    });
    channel.on("data", data => {
      if (!connected || closed || !data) return;
      if (data.type === "clock" && !host && data.clock && typeof data.clock === "object") {
        events.clock(data.clock);
      }
      if (data.type === "message" && typeof data.text === "string" && data.text.trim()) {
        events.message(data.text.slice(0, 120));
      }
    });
    channel.on("close", () => close("Arkadaşınla bağlantı kapandı. Sayacın sende."));
    channel.on("error", () => close("İki tarayıcı arasında bağlantı kurulamadı."));
  }

  function fail() {
    close(host ? "Bağlantı kurulamadı. İnternet bağlantını kontrol edip tekrar dene."
      : "Odaya ulaşılamadı. Oda dolu veya kapalı olabilir. Bağlantını kontrol et ya da yeni bir davet iste.");
  }

  timeout = setTimeout(fail, 20_000);
  import("./assets/peerjs.min.js").then(() => {
    if (closed) return;
    peer = new window.Peer("odak-" + code, { secure: true });
    peer.on("error", fail);
    peer.on("disconnected", () => {
      if (!connected) fail();
    });
    peer.on("connection", connection => {
      if (host) attach(connection);
      else connection.close();
    });
    peer.on("open", () => {
      if (host) {
        clearTimeout(timeout);
        events.waiting(location.href.split("#")[0] + "#oda=" + code);
      } else {
        attach(peer.connect("odak-" + invite, { reliable: true, serialization: "json" }));
      }
    });
  }).catch(fail);

  return {
    host,
    get connected() { return connected && !closed; },
    sync(clock) { if (host && connected) send({ type: "clock", clock }); },
    message(text) { return send({ type: "message", text }); },
    leave() { close("Odadan ayrıldın. Sayacın sende."); }
  };
}
