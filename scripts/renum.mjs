// 페이지 번호 일괄 변경: pages.json의 페이지 설정, groups, parts 범위, total을 같이 민다.
// 사용법:
//   node scripts/renum.mjs <이름> <위치> <+N|-N> [--files]
//   +N : <위치> 앞에 N장 추가 (기존 <위치>번 이상이 N씩 뒤로)
//   -N : <위치>부터 N장 삭제 (그 페이지 설정은 지워지고, 뒤 페이지가 N씩 앞으로)
//   --files : slides 폴더 이미지 파일 이름도 같이 바꿈 (피그마에서 전부 다시 뽑을 거면 생략)
// 예) node scripts/renum.mjs team3-coconut 20 +2
//     node scripts/renum.mjs team3-coconut 30 -1 --files
import fs from "node:fs";
import path from "node:path";

const [name, at, dl, flag] = process.argv.slice(2);
const pos = +at, delta = parseInt(dl, 10);
if (!name || !pos || !delta) {
  console.error("사용법: node scripts/renum.mjs <이름> <위치> <+N|-N> [--files]");
  process.exit(1);
}
const dir = path.join("projects", name), jf = path.join(dir, "pages.json");
const d = JSON.parse(fs.readFileSync(jf, "utf8"));
const del = delta < 0 ? -delta : 0;

// 옛 번호 -> 새 번호 (삭제된 페이지는 null)
const map = n => {
  if (n < pos) return n;
  if (delta > 0) return n + delta;
  if (n < pos + del) return null;
  return n - del;
};
// 범위 끝점용: 삭제 구간에 걸리면 가까운 쪽으로 붙임
const mapEdge = (n, isEnd) => {
  const m = map(n);
  if (m !== null) return m;
  return isEnd ? pos - 1 : pos;
};

const pages = {};
const dropped = [];
for (const [k, v] of Object.entries(d.pages || {})) {
  const m = map(+k);
  if (m === null) dropped.push(k);
  else pages[m] = v;
}
d.pages = Object.fromEntries(Object.entries(pages).sort((a, b) => a[0] - b[0]));
d.groups = (d.groups || []).map(g => g.map(map).filter(x => x !== null)).filter(g => g.length > 1);
d.parts = (d.parts || []).map(p => ({ ...p, range: [mapEdge(p.range[0], false), mapEdge(p.range[1], true)] }))
  .filter(p => p.range[0] <= p.range[1]);
d.total = (d.total || 0) + delta;

if (flag === "--files") {
  const sd = path.join(dir, "slides");
  const files = fs.readdirSync(sd).map(f => /^(\d+)\.(webp|png)$/.exec(f)).filter(Boolean);
  // 삭제 대상은 따로 빼 두고, 겹치지 않게 임시 이름을 거쳐서 바꿈
  const tmp = [];
  for (const [f, n, ext] of files) {
    const m = map(+n);
    if (m === null) { fs.renameSync(path.join(sd, f), path.join(dir, `_removed_${f}`)); continue; }
    if (m === +n) continue;
    const t = path.join(sd, `__tmp_${n}.${ext}`);
    fs.renameSync(path.join(sd, f), t);
    tmp.push([t, path.join(sd, `${m}.${ext}`)]);
  }
  for (const [t, to] of tmp) fs.renameSync(t, to);
  if (delta > 0) console.log(`이미지: ${pos}~${pos + delta - 1}번 자리가 비었어요. 새 이미지를 넣으세요.`);
}

fs.writeFileSync(jf, JSON.stringify(d, null, 2) + "\n");
console.log(`완료: total ${d.total}` + (dropped.length ? `, 설정 삭제된 페이지: ${dropped.join(", ")}` : ""));
console.log("확인: npm run sync 후 화면 점검");
