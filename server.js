// Drift: random 1-to-1 video chat. Signaling + matchmaking server.
const express = require("express");
const http = require("http");
const fs = require("fs");
const { WebSocketServer } = require("ws");

const app = express();
app.use(express.static("public"));

// ICE servers. STUN is free; TURN is needed for users behind strict NATs.
// Set TURN_URL, TURN_USER, TURN_PASS (e.g. from Twilio, Metered or coturn).
app.get("/config", (req, res) => {
  const iceServers = [{ urls: "stun:stun.l.google.com:19302" }];
  if (process.env.TURN_URL) {
    iceServers.push({ urls: process.env.TURN_URL, username: process.env.TURN_USER, credential: process.env.TURN_PASS });
  }
  res.json({ iceServers });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

let nextId = 1;
const queue = [];            // sockets waiting for a partner
const bannedIps = new Set(); // fill from your moderation tool
const REPORT_LIMIT = 3;      // auto-ban after this many reports
const reportCounts = new Map(); // ip -> count

const send = (ws, obj) => ws.readyState === 1 && ws.send(JSON.stringify(obj));

function leaveQueue(ws) {
  const i = queue.indexOf(ws);
  if (i >= 0) queue.splice(i, 1);
}

function disconnectPair(ws, notify = true) {
  const p = ws.partner;
  if (p) {
    p.partner = null;
    ws.partner = null;
    if (notify) send(p, { type: "partner-left" });
  }
}

function tryMatch(ws) {
  // Find first waiting user who is not blocked either way
  const idx = queue.findIndex(o => o !== ws && !ws.blocked.has(o.id) && !o.blocked.has(ws.id));
  if (idx === -1) {
    if (!queue.includes(ws)) queue.push(ws);
    send(ws, { type: "waiting" });
    return;
  }
  const other = queue.splice(idx, 1)[0];
  ws.partner = other;
  other.partner = ws;
  send(ws, { type: "matched", caller: true });
  send(other, { type: "matched", caller: false });
}

wss.on("connection", (ws, req) => {
  const ip = (req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();
  if (bannedIps.has(ip)) { send(ws, { type: "banned" }); return ws.close(); }

  ws.id = nextId++;
  ws.ip = ip;
  ws.blocked = new Set();
  ws.partner = null;
  ws.verified18 = false;

  ws.on("message", raw => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }

    switch (m.type) {
      case "join":
        if (!m.over18) return send(ws, { type: "error", message: "You must be 18 or older." });
        ws.verified18 = true;
        disconnectPair(ws);
        leaveQueue(ws);
        tryMatch(ws);
        break;

      case "next":
        if (!ws.verified18) return;
        disconnectPair(ws);
        leaveQueue(ws);
        tryMatch(ws);
        break;

      case "stop":
        disconnectPair(ws);
        leaveQueue(ws);
        break;

      case "signal": // offer / answer / ice candidate, relayed to partner
        if (ws.partner) send(ws.partner, { type: "signal", data: m.data });
        break;

      case "chat":
        if (ws.partner && typeof m.text === "string") {
          send(ws.partner, { type: "chat", text: m.text.slice(0, 500) });
        }
        break;

      case "block":
        if (ws.partner) {
          ws.blocked.add(ws.partner.id);
          disconnectPair(ws);
          tryMatch(ws);
        }
        break;

      case "report":
        if (ws.partner) {
          const p = ws.partner;
          fs.appendFileSync("reports.log", JSON.stringify({
            time: new Date().toISOString(), reporter: ws.id, reported: p.id,
            reportedIp: p.ip, reason: String(m.reason || "").slice(0, 200)
          }) + "\n");
          const n = (reportCounts.get(p.ip) || 0) + 1;
          reportCounts.set(p.ip, n);
          if (n >= REPORT_LIMIT) { bannedIps.add(p.ip); send(p, { type: "banned" }); p.close(); }
          ws.blocked.add(p.id);
          disconnectPair(ws, false);
          tryMatch(ws);
        }
        break;
    }
  });

  ws.on("close", () => { disconnectPair(ws); leaveQueue(ws); });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log("Drift running on http://localhost:" + PORT));
