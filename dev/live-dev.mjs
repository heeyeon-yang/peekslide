// npm run dev 전용: /__live 로 실시간 세션 서버를 띄운다. 배포에서는 API Gateway WebSocket + Lambda가 같은 일을 한다.
// 외부 패키지 없이 텍스트 프레임만 다루는 최소 WebSocket 구현.
import crypto from "node:crypto";
import { handle, memoryDb } from "../live/lambda/core.mjs";

const GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const frame = text => {
  const p = Buffer.from(text), n = p.length;
  const h = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255]) : (() => { const b = Buffer.alloc(10); b[0] = 0x81; b[1] = 127; b.writeBigUInt64BE(BigInt(n), 2); return b; })();
  return Buffer.concat([h, p]);
};

export function attachLive(httpServer) {
  const db = memoryDb(), socks = new Map();
  const net = { send: async (id, msg) => { const s = socks.get(id); if (!s || s.destroyed) return false; s.write(frame(JSON.stringify(msg))); return true; } };
  const run = ev => handle(ev, db, net, async () => true).catch(e => console.error("[live]", e));

  httpServer.on("upgrade", (req, sock) => {
    if (!req.url.startsWith("/__live")) return;
    const k = req.headers["sec-websocket-key"];
    if (!k) return sock.destroy();
    const acc = crypto.createHash("sha1").update(k + GUID).digest("base64");
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${acc}\r\n\r\n`);
    const id = crypto.randomBytes(8).toString("hex");
    socks.set(id, sock);
    let buf = Buffer.alloc(0), parts = [], closed = false;
    const close = () => { if (closed) return; closed = true; socks.delete(id); run({ type: "disconnect", conn: id }); sock.destroy(); };
    sock.on("data", d => {
      buf = Buffer.concat([buf, d]);
      for (;;) {
        if (buf.length < 2) return;
        const fin = buf[0] & 0x80, op = buf[0] & 15, masked = buf[1] & 0x80;
        let n = buf[1] & 127, o = 2;
        if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); o = 4; }
        else if (n === 127) { if (buf.length < 10) return; n = Number(buf.readBigUInt64BE(2)); o = 10; }
        const mk = masked ? buf.subarray(o, o + 4) : null; if (masked) o += 4;
        if (buf.length < o + n) return;
        const p = Buffer.from(buf.subarray(o, o + n)); buf = buf.subarray(o + n);
        if (mk) for (let i = 0; i < p.length; i++) p[i] ^= mk[i & 3];
        if (op === 8) return close();
        if (op === 9) { sock.write(Buffer.concat([Buffer.from([0x8a, p.length]), p])); continue; }
        if (op === 1 || op === 0) { parts.push(p); if (fin) { const body = Buffer.concat(parts).toString("utf8"); parts = []; run({ type: "message", conn: id, body }); } }
      }
    });
    sock.on("end", close); sock.on("close", close); sock.on("error", close);
    run({ type: "connect", conn: id });
  });
  console.log("  live: ws://localhost:<port>/__live");
}
