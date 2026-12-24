/* tools/cve.mjs - Thêm CVE, soát lỗi, xem trước. Chỉ cần Node 18 trở lên, không phải cài thêm gì.

     node tools/cve.mjs add CVE-2026-12345    lấy dữ liệu công khai, thêm vào cve/index.js, tạo khung bài viết
     node tools/cve.mjs check                 soát lỗi trước khi đẩy lên, cả CVE lẫn cuộc thi trong ctf/index.js
     node tools/cve.mjs serve                 xem trang tại http://localhost:4173
                                              mở http://localhost:4173/?mau=30 để thử với 30 finding mẫu

   Lệnh add chỉ gửi đi đúng mã CVE, tới API công khai của MITRE và GitHub.                        */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), INDEX = path.join(ROOT, "cve", "index.js"), CTF = path.join(ROOT, "ctf", "index.js");
const article = id => path.join(ROOT, "cve", `${id}.js`);
const read = f => fs.readFileSync(f, "utf8");
const stop = msg => { console.error("\n" + msg + "\n"); process.exit(1); };

/* ── Đọc dữ liệu của trang ───────────────────────────────────────────────── */
function load() {
  const W = {}, ART = {}, box = vm.createContext({ window: W, console, WRITEUP: (id, a) => { ART[id] = a; } });
  const run = f => vm.runInContext(read(f), box, { filename: path.relative(ROOT, f) });
  run(INDEX); run(path.join(ROOT, "scenes.js")); run(path.join(ROOT, "labs.js"));
  const broken = [];
  for (const f of fs.readdirSync(path.join(ROOT, "cve"))) if (f.endsWith(".js") && f !== "index.js") try { run(path.join(ROOT, "cve", f)); } catch (e) { broken.push([f, e.message]); }
  try { if (fs.existsSync(CTF)) run(CTF); } catch (e) { broken.push(["ctf/index.js", e.message]); }
  return { F: W.FINDINGS, C: W.CONTESTS || [], ART, broken, kinds: W.SCENES.kinds, labs: W.LABS.kinds };
}

/* ── add: lấy dữ liệu công khai ──────────────────────────────────────────── */
const SHORT = {
  20: "Improper Input Validation", 22: "Path Traversal", 74: "Injection", 77: "Command Injection", 78: "OS Command Injection", 79: "Cross-site Scripting", 88: "Argument Injection", 89: "SQL Injection", 90: "LDAP Injection", 94: "Code Injection", 95: "Eval Injection",
  306: "Missing Authentication for Critical Function", 352: "Cross-Site Request Forgery", 434: "Unrestricted File Upload", 502: "Deserialization of Untrusted Data", 601: "Open Redirect", 611: "XML External Entity", 862: "Missing Authorization", 863: "Incorrect Authorization", 918: "Server-Side Request Forgery", 943: "NoSQL Injection", 1321: "Prototype Pollution", 1333: "Regular Expression Denial of Service", 1336: "Template Injection"
};
const get = async url => {
  let r; try { r = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { accept: "application/json" } }); } catch { stop(`Không kết nối được tới ${new URL(url).hostname}. Kiểm tra mạng rồi chạy lại.`); }
  if (r.status === 403 || r.status === 429) stop(`${new URL(url).hostname} đang giới hạn số lần gọi. Đợi một lúc rồi chạy lại.`);
  return r.ok ? r.json() : null;
};
// MITRE ghi phiên bản dạng { version, lessThan }
const mitre = v => v ? v.lessThan ? `>= ${v.version}, < ${v.lessThan}` : v.lessThanOrEqual ? `>= ${v.version}, <= ${v.lessThanOrEqual}` : v.version : "";
const h = s => String(s).replace(/&/g, "&amp;").replace(/<(?=[a-z/!])/gi, "&lt;");
const md = s => h(s.replace(/\r/g, "").replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\*\*|__/g, "").replace(/\s+/g, " ").trim());
const range = s => s.replace(/>=\s*/g, "≥ ").replace(/<=\s*/g, "≤ ").replace(/([<>])\s*(?=\d)/g, "$1 ").replace(/^=\s*/, "").replace(/(\d)\s+(?=[<≤])/g, "$1, ").trim();

// Đoạn văn đầu tiên của advisory, cắt ở cuối câu cho vừa một thẻ trong danh sách
function firstWords(s) {
  const p = s.replace(/\r/g, "").replace(/```[\s\S]*?```/g, "").split(/\n\s*\n|\n(?=#)/).map(x => x.replace(/^#+.*(\n|$)/, "").trim()).find(x => x && !/^([-*|>]|\d+\.)/.test(x)) || "";
  let o = ""; for (const x of md(p).split(/(?<=[.!?])\s+/)) { if (o && (o + x).length > 260) break; o += (o ? " " : "") + x; } return o.replace(/`([^`]+)`/g, "<code>$1</code>");
}

async function fetchCve(id) {
  const m = await get(`https://cveawg.mitre.org/api/cve/${id}`), g = ((await get(`https://api.github.com/advisories?cve_id=${id}`)) || [])[0], cna = m && m.containers && m.containers.cna;
  if (!g && !(cna && cna.affected)) return null;
  // Advisory gốc nằm trong repo của dự án: ngày công khai và phiên bản ở đó là chính xác nhất
  const urls = [...new Set([...(g ? g.references || [] : []), ...((cna && cna.references) || []).map(r => r.url)])], own = (g && g.repository_advisory_url || "").match(/repos\/([^/]+\/[^/]+)\/security-advisories\/(GHSA-[\w-]+)/) || urls.map(u => u.match(/github\.com\/([^/]+\/[^/]+)\/security\/advisories\/(GHSA-[\w-]+)/)).find(Boolean);
  const r = own && await get(`https://api.github.com/repos/${own[1]}/security-advisories/${own[2]}`), A = r || g || {}, vul = (A.vulnerabilities || [])[0] || {}, gv = (g && g.vulnerabilities || [])[0] || {}, aff = ((cna && cna.affected) || [])[0] || {};
  const adp = ((m && m.containers && m.containers.adp) || []).flatMap(x => x.metrics || []), cv = [...((cna && cna.metrics) || []).flatMap(x => [x.cvssV4_0, x.cvssV3_1, x.cvssV3_0]).filter(Boolean).map(x => ({ v: x.vectorString, s: x.baseScore })), ...[A, g || {}].flatMap(x => x.cvss_severities ? [x.cvss_severities.cvss_v4, x.cvss_severities.cvss_v3] : []).filter(x => x && x.vector_string && x.score).map(x => ({ v: x.vector_string, s: x.score })), ...adp.flatMap(x => [x.cvssV4_0, x.cvssV3_1]).filter(Boolean).map(x => ({ v: x.vectorString, s: x.baseScore }))][0];
  const cwe = {}; for (const c of [...((cna && cna.problemTypes) || []).flatMap(p => p.descriptions).filter(d => d.cweId).map(d => [d.cweId, d.description]), ...(A.cwes || []).map(c => [c.cwe_id, c.name])]) { const n = c[0].replace(/\D/g, ""); if (!cwe[n]) cwe[n] = SHORT[n] || ((c[1].match(/\('([^']+)'\)/) || [])[1] || c[1].replace(/^CWE-\d+:?\s*/, "")); }
  const eco = { npm: "npm", pip: "pip", pypi: "pip", composer: "composer", go: "go", rubygems: "rubygems", rust: "rust" }[((vul.package || gv.package || {}).ecosystem || "").toLowerCase()];
  const src = (urls.concat(g && g.source_code_location || "").map(u => u.match(/github\.com\/([^/]+\/[^/#?]+)/)).find(x => x && x[1].split("/")[0] !== "advisories") || [])[1];
  const fixed = [vul.patched_versions, gv.first_patched_version].filter(Boolean).map(x => (String(x.identifier || x).match(/\d[\w.+-]*/) || [])[0]).find(Boolean) || "";
  return {
    id, eco, repo: own ? own[1] : src || "", ghsa: own ? own[2] : g ? g.ghsa_id : "", more: (A.vulnerabilities || []).length,
    date: (r && r.published_at || g && g.published_at || m.cveMetadata.datePublished).slice(0, 10), pkg: (vul.package || gv.package || {}).name || aff.packageName || aff.product || aff.vendor || "",
    score: cv ? cv.s : 0, vector: cv ? cv.v : "", cwe, fixed, affected: range(vul.vulnerable_version_range || gv.vulnerable_version_range || mitre((aff.versions || []).find(v => v.status === "affected"))),
    title: h((A.summary || (cna && cna.title) || id).replace(/`/g, "").trim()), teaser: firstWords(A.description || (cna && cna.descriptions[0].value) || ""),
    adv: r && r.published_at, pub: m && m.cveMetadata && m.cveMetadata.datePublished, urls
  };
}

const q = s => JSON.stringify(s);
const entry = d => `  {
    id: ${q(d.id)}, date: ${q(d.date)},${d.eco ? ` eco: ${q(d.eco)},` : ""}
    pkg: ${q(d.pkg)},${d.repo ? ` repo: ${q(d.repo)},` : ""}${d.ghsa ? ` ghsa: ${q(d.ghsa)},` : ""}
    score: ${d.score}, vector: ${q(d.vector)},
    cwe: { ${Object.entries(d.cwe).map(([n, s]) => `${n}: ${q(s)}`).join(", ")} },
    affected: ${q(d.affected)},${d.fixed ? ` fixed: ${q(d.fixed)},` : ""}
    // Câu tiếng Anh lấy từ advisory. Viết lại thành cặp ["tiếng Việt", "tiếng Anh"]
    title: ${q(d.title)},
    teaser: ${q(d.teaser)}
  },
`;

/* ── add: khung bài viết. Sơ đồ mẫu chọn theo loại lỗi ───────────────────── */
const FAMILY = [["inject", [74, 77, 78, 88, 89, 90, 94, 95, 96, 917, 943, 1336]], ["auth", [269, 276, 284, 285, 287, 288, 290, 306, 307, 639, 862, 863, 1188]], ["path", [22, 23, 24, 29, 35, 36, 59, 73, 434, 552]], ["ssrf", [441, 918]]];
const LOOT = (what, safe) => `{ say: [${q(what[0])}, ${q(what[1])}],
        loot: [["key", "Token"], ["data", ["Dữ liệu người dùng", "User data"]]]${safe ? ", safe: true" : ""} }`;
const GAIN = LOOT(["✎ Attacker lấy được gì.", "✎ What the attacker walks away with."]), KEEP = LOOT(["Mọi thứ còn nguyên.", "Everything is still in place."], true);
const SCENE = {
  inject: n => [`
      { say: ["Attacker giấu một lệnh trong một giá trị trông bình thường.", "The attacker hides a command inside an ordinary-looking value."],
        crow: true, win: ${n}, lines: ["--option", "*|abc<x>; id</x>"] },
      { say: ["Chương trình ghép giá trị đó vào câu lệnh. Shell gặp dấu <code>;</code> và cắt thành hai lệnh.", "The program glues the value into a command line. The shell meets <code>;</code> and cuts it in two."],
        cut: ["tool --option=abc", "; id"] },
      { say: ["Cả hai lệnh chạy với quyền của chương trình.", "Both commands run with the program's privileges."],
        win: ["Máy chủ", "Server"], lines: ["$ tool --option=abc", "$ <x>id</x>", "-|uid=1001(app)"] },
      ${GAIN}`, `
      { say: ["Vẫn đúng giá trị đó.", "The very same value."],
        crow: true, win: ${n}, lines: ["--option", "*|abc<x>; id</x>"] },
      { say: ["Giá trị nằm trọn trong một ô của mảng, không có shell nào đọc nó.", "The value stays inside one array cell and no shell ever reads it."],
        cells: ["tool", "<g>--option=abc; id</g>"] },
      { say: ["Chương trình chỉ thấy một cái tên lạ.", "The program only sees an odd name."],
        win: ["Máy chủ", "Server"], lines: [["+|Không tìm thấy <g>abc; id</g>", "+|Not found: <g>abc; id</g>"]] },
      ${KEEP}`],
  auth: () => {
    const req = '["<x>POST /endpoint</x>", ["Authorization: <n>(không có)</n>", "Authorization: <n>(none)</n>"]]', rows = '[["user-01", "a@example.com"], ["user-02", "b@example.com"]]';
    return [`
      { say: ["Request không mang mật khẩu hay token nào.", "The request carries no password and no token."],
        crow: true, win: "HTTP", lines: ${req}, reply: "-|200 OK" },
      { say: ["Endpoint này không hỏi người gọi là ai.", "This endpoint never asks who is calling."],
        gate: "open", sign: "auth", note: ["không ai hỏi", "nobody asks"] },
      { say: ["✎ Attacker đọc hoặc sửa được gì.", "✎ What the attacker can read or change."],
        win: ["Dữ liệu", "Data"], table: ${rows}, foot: ["Dữ liệu minh hoạ", "Sample data"] }`, `
      { say: ["Vẫn đúng request đó.", "The very same request."],
        crow: true, win: "HTTP", lines: ${req}, reply: "+|401 Unauthorized" },
      { say: ["Không có token thì dừng ở cổng.", "Without a token it stops at the gate."],
        gate: "shut", sign: "auth", note: "401", stop: true },
      { say: ["Dữ liệu nằm yên.", "The data stays put."],
        win: ["Dữ liệu", "Data"], table: ${rows}, locked: true }`];
  },
  path: () => [`
      { say: ["Attacker gửi một tên file có <code>../</code>.", "The attacker sends a file name containing <code>../</code>."],
        crow: true, win: "HTTP", lines: ["GET /download?file=", "*|<x>../../../etc/passwd</x>"] },
      { say: ["Chương trình nối tên đó vào sau thư mục gốc. Mỗi <code>../</code> lùi ra ngoài một cấp.", "The program appends the name to its base folder. Each <code>../</code> climbs one level out."],
        line: "/srv/app/uploads/<x>../../../etc/passwd</x>" },
      { say: ["File nằm ngoài thư mục được phép vẫn mở được.", "A file outside the allowed folder opens anyway."],
        win: ["Ổ đĩa máy chủ", "Server disk"], lines: ["~|/srv/app/uploads/", "<x>/etc/passwd</x>", "-|root:x:0:0:…"] },
      ${GAIN}`, `
      { say: ["Vẫn đúng tên file đó.", "The very same file name."],
        crow: true, win: "HTTP", lines: ["GET /download?file=", "*|<x>../../../etc/passwd</x>"] },
      { say: ["Đường dẫn được tính ra trước, rồi mới hỏi nó có còn nằm trong thư mục gốc không.", "The path is resolved first, then checked against the base folder."],
        checks: [["resolve()", "/etc/passwd", "ok"], ["startsWith()", "/srv/app/uploads/", "stop"]], stop: true },
      { say: ["Không file nào được mở.", "No file is opened."],
        win: ["Ổ đĩa máy chủ", "Server disk"], lines: ["~|/srv/app/uploads/", "~|/etc/passwd"] },
      ${KEEP}`],
  ssrf: () => [`
      { say: ["Attacker đưa cho server một địa chỉ nội bộ.", "The attacker hands the server an internal address."],
        crow: true, win: "HTTP", lines: ["POST /preview", "url: <x>http://169.254.169.254/</x>"] },
      { say: ["Server tự gửi request tới địa chỉ đó. Người gửi giờ là server, không phải attacker.", "The server sends the request itself. The sender is now the server, not the attacker."],
        win: ["Máy chủ", "Server"], lines: ["fetch(<x>http://169.254.169.254/</x>)"] },
      { say: ["Dịch vụ nội bộ tin server nên trả lời.", "The internal service trusts the server and answers."],
        win: ["Mạng nội bộ", "Internal network"], lines: ["-|200 OK", "-|access-key: …"] },
      ${GAIN}`, `
      { say: ["Vẫn đúng địa chỉ đó.", "The very same address."],
        crow: true, win: "HTTP", lines: ["POST /preview", "url: <x>http://169.254.169.254/</x>"] },
      { say: ["Địa chỉ được kiểm tra trước khi gửi.", "The address is checked before anything is sent."],
        checks: [[["giao thức", "scheme"], "http, https", "ok"], [["địa chỉ IP", "IP address"], ["nội bộ, từ chối", "internal, refused"], "stop"]], stop: true },
      { say: ["Mạng nội bộ không nhận được request nào.", "The internal network never receives a request."],
        win: ["Mạng nội bộ", "Internal network"], lines: [["~|không có gì", "~|nothing"]] },
      ${KEEP}`],
  other: n => [`
      { say: ["✎ Attacker gửi vào thứ gì.", "✎ What the attacker sends in."],
        crow: true, win: ${n}, lines: ["input:", ["*|<x>giá trị lạ</x>", "*|<x>odd value</x>"]] },
      { say: ["✎ Bước kiểm tra nào bị bỏ sót.", "✎ Which check is missing."],
        checks: [[["định dạng", "format"], "ok", "ok"], [["giá trị", "value"], ["không ai hỏi", "nobody asks"], "skip"]] },
      { say: ["✎ Chuyện gì xảy ra sau đó.", "✎ What happens next."],
        win: ["Máy chủ", "Server"], lines: [["-|✎ kết quả", "-|✎ outcome"]] },
      ${GAIN}`, `
      { say: ["Vẫn đúng giá trị đó.", "The very same value."],
        crow: true, win: ${n}, lines: ["input:", ["*|<x>giá trị lạ</x>", "*|<x>odd value</x>"]] },
      { say: ["✎ Bản vá kiểm tra thêm điều gì.", "✎ What the patch now checks."],
        checks: [[["định dạng", "format"], "ok", "ok"], [["giá trị", "value"], ["bị từ chối", "refused"], "stop"]], stop: true },
      { say: ["Không có gì xảy ra.", "Nothing happens."],
        win: ["Máy chủ", "Server"], lines: [["+|vẫn bình thường", "+|business as usual"]] },
      ${KEEP}`]
};
const refName = u => { const p = new URL(u).pathname; let m; return (m = p.match(/\/pull\/(\d+)/)) ? q(`PR #${m[1]}`) : (m = p.match(/\/issues\/(\d+)/)) ? q(`Issue #${m[1]}`) : (m = p.match(/\/(?:releases\/tag|tree)\/(.+)/)) ? q(`Release ${decodeURIComponent(m[1])}`) : /\/commit\//.test(p) ? '["Commit bản vá", "The patch commit"]' : q(new URL(u).hostname.replace(/^www\./, "") + p); };

function draft(d) {
  const nums = Object.keys(d.cwe).map(Number), fam = (FAMILY.find(([, a]) => nums.some(n => a.includes(n))) || ["other"])[0], [bad, good] = SCENE[fam](q(d.pkg.split("/").pop()));
  const before = d.affected.split(",").pop().replace(/^\s*≤\s*/, "").trim(), when = (iso, vi, en) => iso && `    [${q(iso.slice(0, 10))}, ${q(iso.slice(11, 16))}, [${q(vi)}, ${q(en)}]]`;
  const refs = d.urls.filter(u => /^https:/.test(u) && !/security\/advisories|github\.com\/advisories|cve\.org|nvd\.nist\.gov/.test(u)).map(u => `    [${refName(u)}, ${q(u)}]`);
  const time = [when(d.adv, `Advisory ${d.ghsa} được công khai`, `Advisory ${d.ghsa} is published`), when(d.pub, `${d.id} được công bố`, `${d.id} is published`)].filter(Boolean);
  return `/* ${d.id} · ${d.pkg}. Cách viết từng phần: xem đầu file writeup.js.
   Chỗ có dấu ✎ là chỗ cần viết. Phần nào không cần thì xoá cả phần, trang tự bỏ qua. */
WRITEUP(${q(d.id)}, {
  draft: true,   // bản nháp, chỉ hiện khi xem trên máy bạn. Viết xong thì xoá dòng này

  // Ba câu: lỗi gì, ai bị ảnh hưởng, cần làm gì
  tldr: [
    ["✎ Lỗi nằm ở đâu và gây ra chuyện gì.",
     "✎ Where the flaw is and what it leads to."],
    [${q(`Ai đang dùng <code>${d.pkg}</code> ${h(d.affected)}.`)},
     ${q(`Anyone using <code>${d.pkg}</code> ${h(d.affected)}.`)}],
    [${q(d.fixed ? `Nâng <code>${d.pkg}</code> lên ${d.fixed} trở lên.` : "✎ Chưa có bản vá: nên làm gì trong lúc chờ.")},
     ${q(d.fixed ? `Upgrade <code>${d.pkg}</code> to ${d.fixed} or later.` : "✎ No patch yet: what to do in the meantime.")}]],

  // Sơ đồ: mỗi bước là một lời giải thích (say) và một khối. Mũi tên, vị trí, hiệu ứng tự sinh
  scene: [
    { v: ${q(before)}, back: true, steps: [${bad}] },
    { v: ${q(d.fixed || "✎")}, ok: true, steps: [${good}] }
  ],

  // Đầu dòng code:  - dòng lỗi   + dòng đã sửa   ~ mờ   ? thứ đáng ra phải có.  Số đứng sau là chú thích số mấy
  root: {
    p: ["✎ Vì sao đoạn này sai.", "✎ Why this code is wrong."],
    path: ${q(`✎ src/file · ${before}`)}, lang: "js",
    code: [
      " |function run(input) {",
      "-1|  ✎ dòng có lỗi",
      " |}"],
    notes: [["✎ Giải thích dòng số 1.", "✎ Explain line 1."]]
  },
  impact: ["✎ Attacker làm được gì, trong điều kiện nào.", "✎ What an attacker can do, and under which conditions."],
  fix: {
    p: ["✎ Bản vá đổi điều gì.", "✎ What the patch changes."],
    path: ${q(`✎ src/file · ${d.fixed || "bản vá"}`)}, lang: "js",
    code: [
      "-|✎ dòng cũ",
      "+|✎ dòng mới"]
  },
  steps: [
    [["✎ Điều đầu tiên mình để ý", "✎ What caught my eye"], ["✎", "✎"]],
    [["✎ Cách mình xác nhận", "✎ How I confirmed it"], ["✎", "✎"]],
    [["Báo cáo và kết quả", "Report and outcome"], ["✎", "✎"]]],
  time: [
${time.join(",\n")}],
  lesson: ["✎ Một câu đáng nhớ.", "✎ One sentence worth remembering."],
  refs: [
${refs.join(",\n")}]
});
`;
}

async function add(id) {
  id = (id || "").toUpperCase(); if (!/^CVE-\d{4}-\d{4,}$/.test(id)) stop("Cách dùng: node tools/cve.mjs add CVE-2026-12345");
  const known = load().F.some(f => f.id === id), file = article(id); if (known && fs.existsSync(file)) stop(`${id} đã có trong cve/index.js và đã có bài viết. Không thay đổi gì.`);
  console.log(`Đang lấy dữ liệu công khai của ${id}…`); const d = await fetchCve(id);
  if (!d) stop(`Chưa thấy ${id} trên MITRE và GitHub, có thể CVE chưa được công bố.\nĐợi tới lúc công bố rồi chạy lại, hoặc chép một khối có sẵn trong cve/index.js và tự điền.`);
  if (!known) {
    const s = read(INDEX), eol = s.includes("\r\n") ? "\r\n" : "\n", at = s.match(/window\.FINDINGS\s*=\s*\[[^\S\r\n]*\r?\n/); if (!at) stop("Không tìm thấy dòng window.FINDINGS = [ trong cve/index.js.");
    const i = at.index + at[0].length, block = (entry(d) + "\n").replace(/\n/g, eol); fs.writeFileSync(INDEX, s.slice(0, i) + block + s.slice(i));
  }
  if (!fs.existsSync(file)) fs.writeFileSync(file, draft(d));
  console.log(`
${known ? "Đã có sẵn trong danh sách" : "Đã thêm vào cve/index.js"}
  gói         ${d.pkg}${d.more > 1 ? ` (advisory có ${d.more} gói, lấy gói đầu tiên)` : ""}
  ngày        ${d.date}
  điểm        ${d.score || "chưa có"}  ${d.vector}
  phiên bản   ${d.affected || "?"}  →  ${d.fixed || "chưa có bản vá"}
  CWE         ${Object.entries(d.cwe).map(([n, s]) => `${n} ${s}`).join(", ") || "chưa có"}
Khung bài viết: cve/${id}.js

Việc còn lại
  1. Viết lại title và teaser bằng hai thứ tiếng trong cve/index.js
  2. Xem trước: node tools/cve.mjs serve rồi mở http://localhost:4173/#/${id}
  3. Điền các chỗ có dấu ✎, xong thì xoá dòng draft: true
Đẩy lên ngay cũng được: khi còn là bản nháp, trang công khai chỉ hiện phần tóm tắt.`);
}

/* ── check ───────────────────────────────────────────────────────────────── */
function score31(v) { // công thức điểm gốc của CVSS 3.x
  const m = Object.fromEntries(v.split("/").slice(1).map(p => p.split(":"))), C = m.S === "C", i = k => ({ H: .56, L: .22, N: 0 })[m[k]];
  const iss = 1 - (1 - i("C")) * (1 - i("I")) * (1 - i("A")), imp = C ? 7.52 * (iss - .029) - 3.25 * Math.pow(iss - .02, 15) : 6.42 * iss; if (!(imp > 0)) return imp <= 0 ? 0 : NaN;
  const ex = 8.22 * { N: .85, A: .62, L: .55, P: .2 }[m.AV] * { L: .77, H: .44 }[m.AC] * (C ? { N: .85, L: .68, H: .5 } : { N: .85, L: .62, H: .27 })[m.PR] * { N: .85, R: .62 }[m.UI], n = Math.round(Math.min(C ? 1.08 * (imp + ex) : imp + ex, 10) * 1e5);
  return n % 1e4 ? (Math.floor(n / 1e4) + 1) / 10 : n / 1e5;
}
const SECTIONS = ["draft", "tldr", "scene", "how", "root", "lab", "impact", "fix", "check", "steps", "time", "lesson", "refs"], WORDS = ["say", "crow", "send", "stop", "stack", "win", "reply", "foot", "locked", "gone", "by", "sign", "note", "state", "safe"];

const goodDay = d => /^\d{4}-\d\d-\d\d$/.test(d) && !isNaN(new Date(d)) && new Date(d).toISOString().slice(0, 10) === d;
// Ảnh chụp bằng điện thoại thường kèm EXIF, trong đó có thể có toạ độ nơi chụp
const hasExif = f => { const fd = fs.openSync(f, "r"), b = Buffer.alloc(65536), n = fs.readSync(fd, b, 0, b.length, 0); fs.closeSync(fd); return b.subarray(0, n).includes("Exif\0\0", 0, "latin1"); };
function checkContest(c, taken) {
  const bad = [], warn = [], pair = v => typeof v === "string" ? !!v.trim() : Array.isArray(v) && v.length === 2 && v.every(x => typeof x === "string" && x.trim()), today = new Date().toISOString().slice(0, 10);
  if (!c.id) bad.push("thiếu id"); else if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(c.id)) bad.push("id chỉ gồm chữ thường không dấu, số và dấu gạch ngang"); else if (/^(wu|cve)-/.test(c.id) || ["writeup", "journey", "contact", "ctf", "cve"].includes(c.id)) bad.push("id này trùng với địa chỉ có sẵn của trang"); if (taken.has(c.id)) bad.push("trùng id"); taken.add(c.id);
  for (const k of ["name", "team"]) if (!pair(c[k])) bad.push(`thiếu ${k}, hoặc mới có một thứ tiếng`);
  for (const k of ["flag", "full", "group", "note"]) if (c[k] !== undefined && !pair(c[k])) bad.push(`${k} phải là một chuỗi, hoặc một cặp hai thứ tiếng`);
  if (!goodDay(c.date || "")) bad.push("thiếu date, hoặc ngày không hợp lệ"); else if (c.date > today) warn.push("ngày nằm ở tương lai");
  if (!["nhat", "nhi", "ba", "kk"].includes(c.prize)) bad.push("prize phải là nhat, nhi, ba hoặc kk");
  if (!Array.isArray(c.rounds) || !c.rounds.length) bad.push("thiếu rounds");
  if (c.major !== undefined && typeof c.major !== "boolean") bad.push("major chỉ nhận true hoặc false");
  if (c.crowd !== undefined) { const q = c.crowd, [a, b, k] = Array.isArray(q) ? q : []; if (!Array.isArray(q) || q.length !== 3 || !q.every(n => Number.isInteger(n) && n > 0) || !(a >= b && b >= k)) bad.push("crowd phải là ba số nguyên giảm dần: số đội vòng đầu, số đội vòng cuối, hạng của đội mình"); else if (a > 3000) warn.push("crowd trên 3000 đội thì chấm quá nhỏ, nên bỏ crowd và ghi con số vào note"); }
  (c.rounds || []).forEach((r, i) => {
    const at = `vòng ${i + 1}: `; for (const k of ["name", "role"]) if (!pair(r[k])) bad.push(`${at}thiếu ${k}, hoặc mới có một thứ tiếng`); for (const k of ["where", "result"]) if (r[k] !== undefined && !pair(r[k])) bad.push(`${at}${k} phải là một chuỗi, hoặc một cặp hai thứ tiếng`);
    if (!["attack", "defense"].includes(r.side)) bad.push(`${at}side phải là attack hoặc defense`); if (r.format && !["jeopardy", "ad"].includes(r.format)) bad.push(`${at}format phải là jeopardy hoặc ad`); if (!r.format) warn.push(`${at}chưa có format, vòng này không hiện ở hình minh hoạ thể thức`);
    if (r.format === "jeopardy" && !["web", "pwn", "reverse", "crypto", "forensic", "ai"].includes(r.cat)) warn.push(`${at}chưa có cat, bảng Jeopardy không biết tô mảng nào`); if (r.date && !goodDay(r.date)) bad.push(`${at}ngày ${r.date} không hợp lệ`);
  });
  for (const p of c.photos || []) {
    const [f, cap] = p, full = path.join(ROOT, "ctf", String(f)); if (!fs.existsSync(full) || !fs.readdirSync(path.dirname(full)).includes(path.basename(full))) { bad.push(`không thấy ảnh ctf/${f} (tên file phân biệt chữ hoa và chữ thường)`); continue; }
    if (!pair(cap)) bad.push(`ảnh ${f} thiếu chú thích, hoặc chú thích mới có một thứ tiếng`); const kb = Math.round(fs.statSync(full).size / 1024); if (kb > 500) warn.push(`ảnh ${f} nặng ${kb} KB, nên thu nhỏ dưới 500 KB để điện thoại tải nhanh`); if (hasExif(full)) warn.push(`ảnh ${f} còn thông tin EXIF, có thể gồm nơi chụp, nên xoá trước khi đăng`);
  }
  if (!(c.photos || []).length) warn.push("chưa có ảnh"); for (const [n, u] of c.links || []) if (!n || !/^https:\/\//.test(u || "")) bad.push(`link nguồn ${n || "?"} phải bắt đầu bằng https://`);
  return [c.id || "cuộc thi chưa có id", bad, warn];
}

function check() {
  const D = load(), out = [], seen = new Set(), today = new Date().toISOString().slice(0, 10);
  const pair = v => Array.isArray(v) && v.length === 2 && v.every(x => typeof x === "string" && x.trim());
  for (const [f, e] of D.broken) out.push([f, [`file không chạy được: ${e}`], []]);
  for (const f of D.F) {
    const bad = [], warn = [], cve = /^CVE-/i.test(f.id || ""), A = D.ART[f.id];
    if (!f.id) bad.push("thiếu id"); if (seen.has(f.id)) bad.push("trùng id"); seen.add(f.id); if (cve && !/^CVE-\d{4}-\d{4,}$/.test(f.id)) bad.push("mã CVE sai dạng");
    for (const k of ["date", "pkg", "vector", "cwe", "affected", "title", "teaser"]) if (!f[k] || (typeof f[k] === "object" && !Object.keys(f[k]).length)) bad.push(`thiếu ${k}`);
    if (f.date && (!/^\d{4}-\d\d-\d\d$/.test(f.date) || isNaN(new Date(f.date)) || new Date(f.date).toISOString().slice(0, 10) !== f.date)) bad.push(`ngày ${f.date} không hợp lệ`); else if (f.date > today) warn.push("ngày nằm ở tương lai");
    if (f.repo && !/^[\w.-]+\/[\w.-]+$/.test(f.repo)) bad.push("repo phải có dạng chủ/tên"); if (f.ghsa && !/^GHSA(-[2-9cfghjmpqrvwx]{4}){3}$/.test(f.ghsa)) bad.push("mã GHSA sai dạng"); if (!f.fixed) warn.push("chưa có fixed, trang sẽ ghi là chưa có bản vá"); if (!f.repo) warn.push("chưa có repo, tên gói sẽ không có link");
    if (!(f.score > 0 && f.score <= 10)) bad.push("thiếu điểm CVSS, hoặc điểm nằm ngoài khoảng 0 tới 10"); else if (/^CVSS:3/.test(f.vector || "") && score31(f.vector) !== f.score) bad.push(`điểm ${f.score} không khớp vector (tính ra ${score31(f.vector)})`); if (f.vector && !/^CVSS:(3\.[01]|4\.0)\//.test(f.vector)) bad.push("vector phải bắt đầu bằng CVSS:3.1/ hoặc CVSS:4.0/");
    for (const k of ["title", "teaser"]) if (f[k] && !pair(f[k])) warn.push(`${k} mới có một thứ tiếng`);
    if (A) {
      for (const k of Object.keys(A)) if (!SECTIONS.includes(k)) bad.push(`bài viết có phần lạ: ${k}`);
      const text = JSON.stringify(A); if (/✎/.test(text) && !A.draft) bad.push("đã xoá draft nhưng vẫn còn chỗ ✎ chưa viết"); if (A.draft) warn.push("bài viết là bản nháp, trang công khai chỉ hiện phần tóm tắt");
      (A.scene || []).forEach((st, i) => { if (!st.v || !Array.isArray(st.steps) || !st.steps.length) return bad.push(`sơ đồ, trạng thái ${i + 1}: thiếu v hoặc steps`); st.steps.flatMap(s => s.stack || [s]).forEach((s, j) => { const ks = Object.keys(s), un = ks.filter(k => !D.kinds.includes(k) && !WORDS.includes(k)); if (un.length) bad.push(`sơ đồ, bước ${j + 1}: không có khối tên ${un.join(", ")}`); else if (!ks.some(k => D.kinds.includes(k))) bad.push(`sơ đồ, bước ${j + 1}: chưa có khối nào`); if (s.say && !pair(s.say)) warn.push(`sơ đồ, bước ${j + 1}: lời giải thích mới có một thứ tiếng`); }); });
      for (const k of ["root", "fix"]) if (A[k]) { const ls = (A[k].code || []).flatMap(l => Array.isArray(l) ? l : [l]); if (!ls.length) bad.push(`${k}: thiếu code`); ls.forEach(l => { if (!/^[ \-+~?]\d?\|/.test(l)) bad.push(`${k}: dòng code phải có ký hiệu và dấu | ở đầu: ${l.slice(0, 40)}`); }); const top = Math.max(0, ...ls.map(l => +(l.match(/^[ \-+~?](\d)\|/) || [])[1] || 0)); if (top !== (A[k].notes || []).length) bad.push(`${k}: có ${top} số trên code nhưng ${(A[k].notes || []).length} chú thích`); }
      if (A.lab && !D.labs.includes(A.lab.kind)) bad.push(`mô phỏng không có loại ${A.lab.kind}`); if (A.how && A.how.hot >= A.how.flow.length) bad.push("how.hot trỏ ra ngoài flow"); for (const [n, u] of A.refs || []) if (!/^https:\/\//.test(u)) bad.push(`link nguồn ${n} phải bắt đầu bằng https://`);
      for (const t of A.time || []) if (!/^\d{4}-\d\d-\d\d$/.test(t[0])) bad.push(`mốc thời gian ${t[0]} sai dạng`);
    } else if (!D.broken.some(([b]) => b === `${f.id}.js`)) warn.push("chưa có bài viết, trang hiện bản ngắn");
    out.push([f.id || "?", bad, warn]);
  }
  for (const id of Object.keys(D.ART)) if (!D.F.some(f => f.id === id)) out.push([id, [], ["có bài viết nhưng chưa có trong cve/index.js"]]);
  for (const c of D.C) out.push(checkContest(c, seen));
  return out;
}
function report(quiet) {
  const R = check(), n = R.reduce((a, r) => a + r[1].length, 0); for (const [id, bad, warn] of R) if (!quiet || bad.length) console.log(`${bad.length ? "✕" : warn.length ? "!" : "✓"} ${id}${[...bad.map(x => `\n    lỗi: ${x}`), ...(quiet ? [] : warn).map(x => `\n    ${x}`)].join("")}`);
  if (!quiet) console.log(n ? `\n${n} lỗi cần sửa.` : "\nKhông có lỗi."); return n;
}

/* ── serve ───────────────────────────────────────────────────────────────── */
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".jpg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp", ".md": "text/plain; charset=utf-8" };
// Finding mẫu để xem trang giãn ra thế nào khi có nhiều CVE. Chỉ có trong bản xem trước, không ghi vào file nào
function samples(n) {
  const V = [["AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H", 78], ["AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:H", 94], ["AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:N/A:N", 22], ["AV:N/AC:L/PR:N/UI:R/S:C/C:L/I:L/A:N", 79], ["AV:L/AC:L/PR:N/UI:R/S:U/C:H/I:H/A:H", 502], ["AV:N/AC:L/PR:L/UI:N/S:U/C:L/I:L/A:N", 862], ["AV:L/AC:H/PR:L/UI:N/S:U/C:L/I:N/A:N", 20], ["AV:N/AC:H/PR:N/UI:N/S:U/C:H/I:N/A:N", 918]];
  let r = 7; const rnd = k => (r = r * 48271 % 2147483647) % k, day = 864e5, now = Date.now();
  return Array.from({ length: n }, (_, i) => { const [v, c] = V[rnd(V.length)], k = i + 1, x = "CVSS:3.1/" + v; return { id: `CVE-0000-${10000 + k}`, date: new Date(now - day * (20 + Math.round(i * 900 / Math.max(n, 12)) + rnd(25))).toISOString().slice(0, 10), eco: "npm", pkg: `goi-mau-${k}`, repo: `vi-du/goi-mau-${k}`, score: score31(x), vector: x, cwe: { [c]: SHORT[c] }, affected: `< ${1 + rnd(4)}.${rnd(9)}.0`, fixed: `${5 + rnd(3)}.0.0`, title: [`Finding mẫu số ${k}`, `Sample finding ${k}`], teaser: ["Finding này không có thật, chỉ để xem bố cục khi danh sách dài ra.", "This finding is not real. It only shows how the layout behaves as the list grows."] }; });
}
function serve(port) {
  const srv = http.createServer((req, res) => {
    const end = (code, type, body) => { res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store" }); res.end(body); };
    let p; try { p = decodeURIComponent(new URL(req.url, "http://x").pathname); } catch { return end(400, "text/plain", "400"); }
    const f = path.join(ROOT, p.endsWith("/") ? p + "index.html" : p); if (path.relative(ROOT, f).split(path.sep).some(s => s.startsWith("."))) return end(404, "text/plain", "404");
    fs.readFile(f, (err, buf) => {
      if (err) return end(404, "text/plain", "404"); let n = 0; try { n = Math.min(300, +new URL(req.headers.referer).searchParams.get("mau") || 0); } catch { }
      if (f === INDEX && n > 0) buf = buf + `\nwindow.FINDINGS.push(...${JSON.stringify(samples(n))});\n`; end(200, MIME[path.extname(f).toLowerCase()] || "application/octet-stream", buf);
    });
  });
  srv.on("error", e => { if (e.code !== "EADDRINUSE") throw e; if (process.env.PORT || port > 4183) stop(`Cổng ${port} đang bận.`); serve(port + 1); });
  srv.listen(port, "127.0.0.1", () => { report(true); console.log(`Trang đang chạy tại http://localhost:${port}\nThử với 30 finding mẫu: http://localhost:${port}/?mau=30\nNhấn Ctrl+C để dừng.`); });
}

const [cmd, arg] = process.argv.slice(2);
if (cmd === "add") await add(arg);
else if (cmd === "check") process.exitCode = report() ? 1 : 0;
else if (cmd === "serve") serve(+process.env.PORT || 4173);
else console.log(read(fileURLToPath(import.meta.url)).split("*/")[0].replace(/^\/\* ?/, "").trimEnd());
