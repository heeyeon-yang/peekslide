// 실시간 발표 세션 로직. 로컬 개발 서버(dev/live-dev.mjs)와 Lambda(index.mjs)가 같이 쓴다.
// db: 저장소 어댑터, net: 메시지 전송 어댑터. 둘만 바꿔 끼우면 된다.
import crypto from "node:crypto";

const ABC = "abcdefghjkmnpqrstuvwxyz23456789";
const roomId = () => Array.from(crypto.randomBytes(6), b => ABC[b % ABC.length]).join("");
const key = () => crypto.randomBytes(12).toString("hex");
const clean = (v, n) => typeof v === "string" ? v.replace(/[<>"'&]/g, "").trim().slice(0, n) : "";
const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const okPos = p => p && int(p.p, 1, 9999) && int(p.f, 0, 999) && int(p.s, 0, 999);

// 지금 페이지의 제어권자: 그 페이지가 속한 파트의 발표자, 없으면 호스트
export const controller = (room, p) => {
  const part = room.parts.find(x => p >= x.range[0] && p <= x.range[1]);
  return (part && room.owners[part.id]) || room.hostName;
};
const people = room => Object.values(room.conns || {}).map(c => ({ name: c.name, host: !!c.host, viewer: !!c.viewer }));

async function broadcast(db, net, room, msg) {
  await Promise.all(Object.keys(room.conns || {}).map(async id => {
    if (!(await net.send(id, msg))) { await db.delMember(room.id, id); await db.delConn(id); }
  }));
}

export async function handle(ev, db, net, auth = async () => false) {
  const { type, conn } = ev;
  if (type === "connect") return;
  if (type === "disconnect") {
    const c = await db.getConn(conn);
    if (!c) return;
    await db.delConn(conn);
    await db.delMember(c.room, conn);
    const room = await db.getRoom(c.room);
    if (room) await broadcast(db, net, room, { t: "people", list: people(room) });
    return;
  }

  let m;
  try { m = JSON.parse(ev.body || "{}"); } catch (e) { return; }
  const reply = o => net.send(conn, o);

  if (m.a === "ping") return;

  // 세션 열기: 관리자만. 프로젝트(D#덱)마다 방 코드와 사람별 키를 고정해 두고, 열 때마다 같은 링크를 쓴다.
  if (m.a === "open" || m.a === "create") {
    if (!(await auth(m.token))) return reply({ t: "error", m: "관리자 로그인이 필요해요. 다시 로그인해 주세요." });
    const deck = typeof m.deck === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(m.deck) ? m.deck : null;
    if (!deck || !Array.isArray(m.parts) || m.parts.length > 30) return reply({ t: "error", m: "세션 정보가 올바르지 않아요." });
    const parts = m.parts
      .filter(p => p && typeof p.id === "string" && Array.isArray(p.range) && int(p.range[0], 1, 9999) && int(p.range[1], 1, 9999))
      .map(p => ({ id: p.id.slice(0, 20), title: clean(p.title, 60), range: [p.range[0], p.range[1]], name: clean(p.name, 20) }));
    const hostName = clean(m.me, 20) || "호스트";
    const old = m.reset ? null : await db.getDeck(deck);
    const oldByName = {};
    if (old) for (const [k, n] of Object.entries(old.keys || {})) oldByName[n] = k;
    const owners = {}, keys = {}, byName = {};
    for (const p of parts) {
      if (!p.name) continue;
      owners[p.id] = p.name;
      if (p.name !== hostName && !byName[p.name]) { const k = oldByName[p.name] || key(); byName[p.name] = k; keys[k] = p.name; }
    }
    const roomCode = (old && old.room) || roomId();
    const host = (old && old.host) || key();
    if (m.reset) { const prev = await db.getDeck(deck); if (prev && prev.room !== roomCode) await db.delRoom(prev.room); } // 링크 새로 만들기: 이전 방은 닫음
    await db.putDeck({ deck, room: roomCode, host, keys });
    const live = await db.getRoom(roomCode);
    const room = {
      id: roomCode, deck, host, hostName, keys,
      parts: parts.map(({ id, title, range }) => ({ id, title, range })), owners,
      state: live ? live.state : okPos(m.state) ? { p: m.state.p, f: m.state.f, s: m.state.s } : { p: 1, f: 0, s: 0 },
      rev: live ? live.rev : 0, conns: live ? live.conns || {} : {}
    };
    await db.putRoom(room);
    if (live) await broadcast(db, net, room, { t: "info", room: { id: room.id, deck, parts: room.parts, owners, hostName } });
    return reply({ t: "created", room: room.id, host, keys: byName });
  }

  if (m.a === "join") {
    const code = clean(m.room, 12);
    const room = await db.getRoom(code);
    if (!room) return reply((await db.getLink(code)) ? { t: "wait" } : { t: "error", m: "없는 링크예요. 호스트에게 링크를 다시 받아 주세요." });
    const k = clean(m.k, 40);
    const me = k && k === room.host ? { name: room.hostName, host: true }
      : k && room.keys[k] ? { name: room.keys[k], host: false }
      : { name: clean(m.name, 20) || "참가자", host: false, viewer: true };
    await db.putConn(conn, { room: room.id, ...me });
    await db.addMember(room.id, conn, me);
    room.conns = { ...(room.conns || {}), [conn]: me };
    await reply({ t: "joined", me, room: { id: room.id, deck: room.deck, parts: room.parts, owners: room.owners, hostName: room.hostName }, state: room.state, rev: room.rev });
    return broadcast(db, net, room, { t: "people", list: people(room) });
  }

  if (m.a === "nav") {
    const c = await db.getConn(conn);
    if (!c) return reply({ t: "error", m: "세션에 다시 접속해 주세요." });
    const room = await db.getRoom(c.room);
    if (!room) return reply({ t: "error", m: "세션이 끝났어요." });
    const ctl = controller(room, room.state.p);
    if (!c.host && ctl !== c.name) return reply({ t: "state", state: room.state, rev: room.rev, deny: ctl });
    if (!okPos(m.to) || m.rev !== room.rev) return reply({ t: "state", state: room.state, rev: room.rev });
    const to = { p: m.to.p, f: m.to.f, s: m.to.s };
    const rev = await db.setState(room.id, room.rev, to);
    if (rev === null) { const r2 = await db.getRoom(room.id); return reply({ t: "state", state: r2.state, rev: r2.rev }); }
    return broadcast(db, net, room, { t: "state", state: to, rev, by: c.name });
  }

  if (m.a === "end") {
    const c = await db.getConn(conn);
    if (!c || !c.host) return;
    const room = await db.getRoom(c.room);
    if (!room) return;
    await broadcast(db, net, room, { t: "end" });
    await db.delRoom(room.id);
  }
}

// 메모리 저장소 (로컬 개발용)
export function memoryDb() {
  const rooms = new Map(), conns = new Map(), decks = new Map(), links = new Map();
  return {
    getDeck: async d => decks.get(d) || null,
    putDeck: async v => { const o = decks.get(v.deck); if (o && o.room !== v.room) links.delete(o.room); decks.set(v.deck, v); links.set(v.room, v.deck); },
    getLink: async r => links.get(r) || null,
    getRoom: async id => rooms.get(id) || null,
    putRoom: async r => { rooms.set(r.id, r); },
    delRoom: async id => { rooms.delete(id); },
    setState: async (id, rev, state) => { const r = rooms.get(id); if (!r || r.rev !== rev) return null; r.state = state; return ++r.rev; },
    addMember: async (id, c, v) => { const r = rooms.get(id); if (r) r.conns[c] = v; },
    delMember: async (id, c) => { const r = rooms.get(id); if (r) delete r.conns[c]; },
    getConn: async c => conns.get(c) || null,
    putConn: async (c, v) => { conns.set(c, v); },
    delConn: async c => { conns.delete(c); },
  };
}
