/* writeup.js - Dựng trang riêng của từng finding.

   Mỗi trang ghép từ hai nguồn:
     cve/index.js        thông tin ngắn, lúc nào cũng có
     cve/<mã>.js         bài viết đầy đủ, chỉ tải khi có người mở trang đó
   Phần nào bài viết chưa có thì trang tự bỏ qua. Chưa có bài viết thì vẫn ra một trang đủ dùng:
   tóm tắt, phiên bản, giải nghĩa điểm CVSS, cách kiểm tra và link nguồn.

   Các phần của một bài viết, phần nào cũng bỏ được:
     draft    true thì trang công khai chỉ hiện bản ngắn. Viết xong thì xoá dòng này
     tldr     ba câu: lỗi gì, ai bị ảnh hưởng, cần làm gì
     scene    sơ đồ đường đi của cuộc tấn công, cách viết ở đầu scenes.js
     how      p là lời kể, flow là các chặng của hệ thống, hot là số thứ tự chặng có lỗi (đếm từ 0)
     root     đoạn code gây lỗi: p, path, lang (js hoặc py), code, notes
     lab      phần tự thử, cách viết ở đầu labs.js
     impact   attacker làm được gì, trong điều kiện nào
     fix      bản vá, viết như root
     check    cmds là lệnh kiểm tra kèm lời giải thích, todo là việc cần làm
     steps    quá trình tìm ra lỗi, mỗi bước gồm tiêu đề và nội dung
     time     các mốc: ngày, giờ UTC (để "" nếu không rõ), nội dung
     lesson   một câu đáng nhớ
     refs     nguồn thêm: tên và link. Link advisory và CVE đã tự có

   Trong code, mỗi dòng mở đầu bằng một ký hiệu và dấu |
     " |dòng bình thường"    "~|dòng mờ"    "+|dòng đã sửa"    "?|thứ đáng ra phải có mà không có"
     "-1|dòng lỗi, số 1 trỏ tới chú thích đầu tiên trong notes"                                 */
(function () {
  "use strict";
  let t, esc, L, day;
  const T = (vi, en) => L ? en : vi;
  const $$ = (s, r) => Array.from(r.querySelectorAll(s));

  /* ── Tải bài viết ──────────────────────────────────────────────────────── */
  const ART = {}, busy = {}, LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])?$/.test(location.hostname);
  window.WRITEUP = (id, data) => { ART[id] = data; };
  // Trả về null nếu đã có sẵn, ngược lại trả về Promise
  function load(f) {
    return ART[f.id] ? null : busy[f.id] || (busy[f.id] = new Promise(done => {
      const s = document.createElement("script"); s.src = `cve/${f.id}.js`;
      s.onload = s.onerror = () => { ART[f.id] = ART[f.id] || {}; done(); }; document.head.append(s);
    }));
  }
  // Bài đánh dấu draft: true chỉ hiện khi xem trên máy mình
  const article = f => { const a = ART[f.id] || {}; return a.draft && !LOCAL ? {} : a; };

  /* ── Tô màu code ───────────────────────────────────────────────────────── */
  const KW = new Set("const let var function return if else elif for of in not is new await async import from throw typeof export undefined null true false None True False def class raise try catch except with as lambda func package public private static void string int bool".split(" "));
  const RE = {
    js: /(\/\/.*$)|(`(?:[^`\\]|\\.)*`?|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|([A-Za-z_$#][\w$]*)|(\d[\w.]*)|([\s\S])/g,
    py: /(#.*$)|(f?"(?:[^"\\]|\\.)*"|f?'(?:[^'\\]|\\.)*')|([A-Za-z_]\w*)|(\d[\w.]*)|([\s\S])/g
  };
  function hl(s, lang) {
    let o = ""; const re = RE[lang] || RE.js; re.lastIndex = 0; let m;
    while ((m = re.exec(s)) && m[0]) {
      if (m[1]) o += `<span class="c-c">${esc(m[1])}</span>`;
      else if (m[2]) o += `<span class="c-s">${esc(m[2]).replace(/\$?\{(?:[^{}]|\{[^{}]*\})*\}/g, k => (m[2][0] === "`" && k[0] === "$") || m[2][0] === "f" ? `<span class="c-i">${k}</span>` : k)}</span>`;
      else if (m[3]) o += KW.has(m[3]) ? `<span class="c-k">${m[3]}</span>` : esc(m[3]);
      else o += esc(m[0]) + (".,=([{".includes(m[0]) ? "<wbr>" : "");   // chỗ nên xuống dòng khi màn hình hẹp
    }
    return o;
  }
  const CLS = { "-": "bad", "+": "good", "~": "dim", "?": "ghost" };
  // diff = true: hiện dấu + và − như một bản vá
  function code(o, diff) {
    const lines = o.code.map(l => t(l)).map(l => l.match(/^([ \-+~?])(\d?)\|(.*)$/)), raw = lines.filter(m => m[1] !== "?" && !(diff && m[1] === "-")).map(m => m[3]).join("\n");
    return `<div class="cb${o.notes ? " has" : ""}"><div class="cb-h"><span>${esc(o.path)}</span><button type="button" data-copy="${esc(raw)}">${t("btn.copy")}</button></div><div class="cb-g">
      <pre class="code">${lines.map(m => { const ind = m[3].match(/^ */)[0].length; return `<span class="cl ${CLS[m[1]] || ""}"${m[2] ? ` data-n="${m[2]}"` : ""} style="--in:${ind}">${diff ? `<s>${m[1] === "+" ? "+" : m[1] === "-" ? "−" : ""}</s>` : ""}<code>${ind ? `<span class="ind">${" ".repeat(ind)}</span>` : ""}${m[1] === "~" || m[1] === "?" ? esc(m[3].slice(ind)) : hl(m[3].slice(ind), o.lang)}${m[2] ? `<b class="mk">${m[2]}</b>` : ""}</code></span>`; }).join("")}</pre>
      ${o.notes ? `<ol class="notes">${o.notes.map((n, i) => `<li data-n="${i + 1}"><b class="mk">${i + 1}</b><span>${t(n)}</span></li>`).join("")}</ol>` : ""}</div></div>`;
  }

  /* ── CVSS viết bằng lời ────────────────────────────────────────────────── */
  const HI = [["Không", "None"], ["Thấp", "Low"], ["Cao", "High"]], imp = { N: HI[0], L: HI[1], H: HI[2] };
  const M = {
    AV: [["Tấn công từ đâu", "Attacked from"], { N: ["Qua mạng", "The network"], A: ["Mạng lân cận", "An adjacent network"], L: ["Trên chính máy đó", "The machine itself"], P: ["Chạm tay vào máy", "Physical access"] }],
    AC: [["Độ khó", "Complexity"], { L: ["Thấp", "Low"], H: ["Cao, cần đúng điều kiện", "High, needs the right conditions"] }],
    AT: [["Điều kiện sẵn có", "Prerequisites"], { N: ["Không cần", "None"], P: ["Phải có sẵn", "Present"] }],
    PR: [["Quyền cần có trước", "Privileges needed"], { N: ["Không cần", "None"], L: ["Quyền thấp", "Low"], H: ["Quyền cao", "High"] }],
    UI: [["Người dùng phải làm gì", "User interaction"], { N: ["Không cần làm gì", "None"], R: ["Có thao tác", "Required"], P: ["Chỉ dùng tool như bình thường", "Just using the tool as usual"], A: ["Chủ động thao tác", "Active"] }],
    S: [["Phạm vi", "Scope"], { U: ["Nằm trong thành phần lỗi", "Stays in the flawed component"], C: ["Lan ra thành phần khác", "Spreads to other components"] }],
    C: [["Lộ dữ liệu", "Data exposure"], imp], I: [["Sửa dữ liệu", "Data tampering"], imp], A: [["Làm gián đoạn", "Disruption"], imp],
    VC: [["Lộ dữ liệu", "Data exposure"], imp], VI: [["Sửa dữ liệu", "Data tampering"], imp], VA: [["Làm gián đoạn", "Disruption"], imp],
    SC: [["Lộ dữ liệu ở hệ thống khác", "Exposure in other systems"], imp], SI: [["Sửa dữ liệu ở hệ thống khác", "Tampering in other systems"], imp], SA: [["Gián đoạn hệ thống khác", "Disruption of other systems"], imp]
  };
  const HOT = { AV: "N", AC: "L", AT: "N", PR: "N", UI: "N", S: "C", C: "H", I: "H", A: "H", VC: "H", VI: "H", VA: "H" };
  function vec(f, open) { // bỏ qua các chỉ số ngoài phần điểm gốc
    const P = f.vector.split("/").slice(1).map(p => p.split(":")).filter(([k, v]) => M[k] && M[k][1][v]);
    return P.length ? `<details class="vec"${open ? " open" : ""}><summary>${t("d.vector")}<code>${esc(f.vector.replace(/^CVSS:[\d.]+\//, ""))}</code></summary><dl>${P.map(([k, v]) => `<div class="${HOT[k] === v ? "h" : ""}"><dt>${t(M[k][0])}</dt><dd>${t(M[k][1][v])}<code>${k}:${v}</code></dd></div>`).join("")}</dl></details>` : "";
  }

  /* ── Thân bài ──────────────────────────────────────────────────────────── */
  const para = a => [].concat(a || []).length ? (typeof a[0] === "string" ? [a] : a).map(p => `<p class="pr">${t(p)}</p>`).join("") : "";
  const cmds = a => a.map(([k, d]) => `<div class="cmd"><code>${esc(k)}</code><button type="button" data-copy="${esc(k)}">${t("btn.copy")}</button><p>${t(d)}</p></div>`).join("");
  // Lệnh kiểm tra tự sinh theo nơi phát hành gói, dùng khi bài viết chưa có mục check
  const ECO = {
    npm: f => [[`npm ls ${f.pkg}`, ["xem dự án đang dùng bản nào", "shows which version the project uses"]], [`npm install ${f.pkg}@${f.fixed}`, ["nâng lên bản đã sửa", "upgrades to the fixed version"]]],
    pip: f => [[`pip show ${f.pkg}`, ["xem đang cài bản nào", "shows the installed version"]], [`pip install --upgrade "${f.pkg}>=${f.fixed}"`, ["nâng lên bản đã sửa", "upgrades to the fixed version"]]],
    composer: f => [[`composer show ${f.pkg}`, ["xem đang cài bản nào", "shows the installed version"]]],
    go: f => [[`go list -m ${f.pkg}`, ["xem dự án đang dùng bản nào", "shows which version the project uses"]]],
    rubygems: f => [[`bundle info ${f.pkg}`, ["xem dự án đang dùng bản nào", "shows which version the project uses"]]],
    rust: f => [[`cargo tree -i ${f.pkg}`, ["xem dự án đang dùng bản nào", "shows which version the project uses"]]]
  };
  const sources = (f, a) => [f.ghsa && [f.ghsa, `https://github.com/${f.repo ? f.repo + "/security/" : ""}advisories/${f.ghsa}`], f.kind === "cve" && [f.id, `https://www.cve.org/CVERecord?id=${f.id}`], ...(f.refs || []), ...(a.refs || [])].filter(Boolean);

  function body(f, c) {
    ({ t, esc, L, day } = c); const a = article(f), S = [];
    const sec = (k, h, cls) => { if (h) S.push([k, `<section class="s ${cls || ""}" id="s-${k}"><h2>${t("d.sec." + k)}</h2>${h}</section>`]); };
    const nofix = ["chưa có bản vá", "no patch yet"], tldr = a.tldr || [f.teaser, `<code>${esc(f.pkg)}</code> ${t(f.affected)}`, f.fixed ? [`Nâng <code>${esc(f.pkg)}</code> lên ${t(f.fixed)} trở lên.`, `Upgrade <code>${esc(f.pkg)}</code> to ${t(f.fixed)} or later.`] : ["Hiện chưa có bản vá. Theo dõi các nguồn ở cuối trang.", "There is no patch yet. Follow the sources at the end of this page."]];
    sec("scene", a.scene && window.SCENES.html(a.scene, L), "wide");
    sec("how", a.how && `${para(a.how.p)}<ol class="flow">${a.how.flow.map((n, i) => `<li${i === a.how.hot ? ' class="hot"' : ""}><b>${t(n[0])}</b><span>${t(n[1])}</span>${i === a.how.hot ? `<em>${T("lỗi nằm ở đây", "the flaw is here")}</em>` : ""}</li>`).join("")}</ol>`);
    sec("root", a.root && para(a.root.p) + code(a.root) + para(a.root.after));
    sec("lab", a.lab && window.LABS.html(a.lab, L), "wide");
    sec("impact", para(a.impact) + vec(f, !a.impact));
    sec("fix", a.fix && para(a.fix.p) + code(a.fix, true));
    sec("check", a.check ? `${para(a.check.p)}<div class="chk"><div><h3>${t("d.run")}</h3>${cmds(a.check.cmds)}</div><div><h3>${t("d.todo")}</h3><ul class="todo">${a.check.todo.map(x => `<li>${t(x)}</li>`).join("")}</ul></div></div>` : ECO[f.eco] && f.fixed && `<div class="chk one"><div>${cmds(ECO[f.eco](f))}</div></div>`);
    sec("steps", a.steps && `<ol class="steps">${a.steps.map(([h, p]) => `<li class="rv"><h3>${t(h)}</h3><p>${t(p)}</p></li>`).join("")}</ol>`);
    sec("time", a.time && `<ol class="times">${a.time.map(([d, h, x]) => `<li><time datetime="${d}">${day(d)}${h ? `<small>${h}</small>` : ""}</time><p>${t(x)}</p></li>`).join("")}</ol>${a.time.some(x => x[1]) ? `<p class="utc">${t("d.utc")}</p>` : ""}`);
    sec("lesson", a.lesson && `<p class="lesson">${t(a.lesson)}</p>`);
    sec("refs", `<ul class="refs">${sources(f, a).map(([n, u]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener"><b>${esc(t(n))}</b><small>${new URL(u).hostname.replace(/^www\./, "")}</small></a></li>`).join("")}</ul>`);
    const toc = S.map(([k]) => `<li><button type="button" data-go="${k}">${t("d.sec." + k)}</button></li>`).join(""), long = S.length > 4;
    const fact = (k, v) => `<div><dt>${t(k)}</dt><dd>${v}</dd></div>`;
    return `<div class="wu-b" data-pose="far">${a.draft ? `<p class="draft">${t("d.draft")}</p>` : ""}
      <dl class="tldr">${["what", "who", "do"].map((k, i) => `<div class="${k}"><dt>${t("d." + k)}</dt><dd>${t(tldr[i])}</dd></div>`).join("")}</dl>
      <dl class="fx">${fact("d.pkg", f.repo ? `<a href="https://github.com/${esc(f.repo)}" target="_blank" rel="noopener">${esc(f.pkg)}</a>` : esc(f.pkg))}${fact("d.affected", t(f.affected))}${fact("d.fixed", f.fixed ? `<b class="okc">${t(f.fixed)}</b>` : t(nofix))}<div><dt>CWE</dt><dd>${Object.entries(f.cwe).map(([n, s]) => `<a href="https://cwe.mitre.org/data/definitions/${n}.html" target="_blank" rel="noopener">${n} ${esc(s)}</a>`).join("<br>")}</dd></div></dl>
      ${long ? `<details class="toc-m"><summary>${t("d.toc")}</summary><ol>${toc}</ol></details>` : ""}
      <div class="wu-g${long ? "" : " solo"}">${long ? `<nav class="toc" aria-label="${t("d.toc")}"><ol>${toc}</ol></nav>` : ""}<div class="wu-c">${S.map(s => s[1]).join("")}</div></div></div>`;
  }

  function wire(root, f, c) {
    ({ t, esc, L } = c); const { still, offs } = c, a = article(f);
    $$(".scn", root).forEach(e => window.SCENES.wire(e, a.scene, still, offs));
    $$(".lab", root).forEach(e => window.LABS.wire(e, a.lab));
    // Rê vào chú thích thì sáng dòng code tương ứng, và ngược lại
    $$(".cb.has", root).forEach(cb => { const on = n => $$("[data-n]", cb).forEach(e => e.classList.toggle("lit", e.dataset.n === n)); $$("[data-n]", cb).forEach(e => { e.addEventListener("pointerenter", () => on(e.dataset.n)); e.addEventListener("pointerleave", () => on(null)); }); });
    const gos = $$("[data-go]", root), menu = root.querySelector(".toc-m");
    gos.forEach(b => b.addEventListener("click", () => { if (menu.contains(b)) menu.open = false; root.querySelector("#s-" + b.dataset.go).scrollIntoView({ behavior: still ? "instant" : "smooth" }); }));
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) gos.forEach(b => b.setAttribute("aria-current", String("s-" + b.dataset.go === e.target.id))); }), { rootMargin: "-25% 0px -70% 0px" });
    $$(".wu-c > .s", root).forEach(s => io.observe(s)); offs.push(() => io.disconnect());
  }
  window.POST = { load, body, wire };
})();
