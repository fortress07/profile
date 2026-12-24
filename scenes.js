/* scenes.js - Ghép sơ đồ tấn công từ các khối có sẵn.

   Sơ đồ được viết ngay trong file bài viết (cve/<mã>.js) dưới dạng danh sách bước. Không phải đặt
   toạ độ, kích thước hay mũi tên: engine tự đo từng khối, tự chia hàng theo bề ngang màn hình,
   tự nối dây, và tự cho đoạn dữ liệu độc hại bay qua từng bước.

     scene: [
       { v: "1.0.0", steps: [ bước, bước, … ] },              trước khi vá
       { v: "1.0.1", ok: true, steps: [ bước, bước, … ] }     sau khi vá
     ]
     v = phiên bản · ok = trạng thái an toàn · tab = nhãn riêng cho nút · back = vẽ dây vòng về attacker

   Một bước:  { say: lời giải thích, <khối>, crow, send, stop }
     crow  con quạ đậu trên khung, dùng cho bước của attacker
     send  chữ trên khối bay sang bước sau. Bỏ trống thì lấy đoạn <x> hoặc <g> đầu tiên của bước
     stop  cuộc tấn công dừng ở đây, không nối dây đi tiếp
     stack [bước, bước]  hai bước xếp chồng, cùng đi vào bước sau

   Các khối:
     { win: "terminal", lines: ["$ npm ci", "-|kết quả xấu"] }             cửa sổ
     { win: "HTTP", lines: ["POST /login"], reply: "-|200 OK" }            cửa sổ có câu trả lời ở cuối
     { win: "DB", table: [["user-01", "a@example.com"]], locked: true }    bảng dữ liệu, locked là bị khoá
     { win: "Kho", dots: { alice: 14, bob: 14 }, gone: "bob" }             dữ liệu từng người, gone là bị xoá
     { cut: ["tool --option=abc", "; id"] }                                câu lệnh bị cắt làm đôi
     { split: ["--option=x", "&", "calc"] }                                hai nửa và dấu chia ở giữa
     { cells: ["tool", "<g>--option=abc; id</g>"] }                        mảng tham số, mỗi phần tử một ô
     { line: "/srv/uploads/<x>../../etc/passwd</x>" }                      một dòng dài
     { quotes: '"--name=<x>a" & calc "</x>"' }                             ghép dấu nháy, chỉ ra phần lọt ra ngoài
     { gate: "open", sign: "auth", note: "không ai hỏi" }                  cổng: open hoặc shut
     { wall: "CORS", state: "paper", note: "chỉ trình duyệt nghe" }        lớp bảo vệ: paper, gap, off hoặc on
     { checks: [["name", "đã kiểm", "ok"], ["tag", "bỏ sót", "skip"], ["size", "chặn", "stop"]] }   bước kiểm tra
     { loot: [["key", "Token"], ["data", "Dữ liệu"]], safe: true }         thứ attacker nhắm tới, safe là còn nguyên
     { calc: true }                                                        máy tính bỏ túi bật lên

   Chữ trong khối viết y như thật, không cần thoát ký tự. Ba thẻ có nghĩa riêng:
     <x>…</x>  phần do attacker viết, tô đỏ
     <g>…</g>  vẫn phần đó nhưng đã bị giữ lại làm dữ liệu, tô xanh
     <n>…</n>  thứ lẽ ra phải có mà không có
   Đầu dòng:   $ lệnh gõ vào    ~| mờ    -| kết quả của cuộc tấn công    +| kết quả an toàn    *| chữ to   */
(function () {
  "use strict";
  let L = 0;
  const T = (vi, en) => L ? en : vi, tr = v => Array.isArray(v) ? v[L] : v;
  const $$ = (s, r) => Array.from(r.querySelectorAll(s));
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const rich = s => esc(tr(s)).replace(/&lt;(\/?)([xgn])&gt;/g, (_, end, k) => end ? "</b>" : `<b class="${k}">`);
  const plain = s => tr(s).replace(/<\/?[xgn]>/g, "");

  // Giữ "--" dính liền với tên tham số khi xuống dòng. Dùng thẻ bao chứ không chèn ký tự ẩn, để chép ra vẫn chạy được
  const tie = (el, re = /(-+\w)/) => {
    const w = document.createTreeWalker(el, 4), hit = []; let n; while ((n = w.nextNode())) if (re.test(n.data) && n.parentNode.nodeName !== "NOBR") hit.push(n);
    hit.forEach(n => { const f = document.createDocumentFragment(); n.data.split(re).forEach((p, i) => { if (i % 2) { const b = document.createElement("nobr"); b.textContent = p; f.append(b); } else if (p) f.append(p); }); n.replaceWith(f); });
  };

  /* ── Hình vẽ ───────────────────────────────────────────────────────────── */
  const pg = (p, f, c) => `<path d="M${p}Z" fill="${f}"${c ? ` class="${c}"` : ""}/>`;
  const PERCH = `<svg class="crow" viewBox="0 0 122 102" aria-hidden="true"><g stroke="#e7a08f" stroke-width="2.6" stroke-linecap="round" fill="none"><path d="M54 86v12M48 100l6-3 7 3M65 82v16M59 100l6-3 7 3"/></g>` +
    pg("2 92L30 60 44 74 20 100", "#150a0d") + pg("12 84L52 32 62 68 34 80", "#2c161c") + pg("22 72L52 32 57 50", "#3b1f27") + pg("34 80L62 68 82 56 72 78 52 89", "#1a0c10") + pg("62 68L52 32 79 31 86 48 82 56", "#241217") +
    pg("52 32L61 15 80 10 92 22 79 31", "#33191f") + pg("79 31L92 22 91 33 86 48", "#1d0e12") + pg("90 16L120 29 91 28", "#4b2a2f") + pg("91 28L113 31 90 35", "#2b151a") + `<circle cx="83" cy="20.5" r="3.2" fill="#ff2e43"/><circle cx="83" cy="20.5" r="6.5" fill="#ff2e43" opacity=".28"/></svg>`;
  const FLYER = `<svg class="fly-c" viewBox="0 0 122 92" aria-hidden="true"><g class="wg f">${pg("52 46L74 43 82 10 66 0 60 20", "#12080b")}</g>` + pg("32 48L4 40 0 56 40 58", "#1a0c10") + pg("30 48L70 40 90 41 76 57 40 58", "#2a151b") + pg("88 40L99 35 106 42 98 50 84 50", "#33191f") + pg("104 39L121 46 100 48", "#54303a") + `<circle cx="98" cy="41" r="2.6" fill="#ff2e43"/>` +
    `<g class="wg n">${pg("38 49L74 44 62 10 34 0 40 24", "#3b1f27")}${pg("38 49L58 46 48 14 34 0 40 24", "#24131a")}</g></svg>`;
  const CRACK = `<svg class="crack" viewBox="0 0 26 100" preserveAspectRatio="none" aria-hidden="true"><path d="M14 0L6 22 18 38 5 60 19 78 10 100" fill="none" stroke="#ffd9a0" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg>`;
  const ICON = { key: '<circle cx="8" cy="15.5" r="4"/><path d="M11 12.5L20 3.5M16.5 7l3 3"/>', code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5"/>', box: '<path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"/>', data: '<path d="M4 6.500c0-3.300 16-3.300 16 0s-16 3.300-16 0zM4 6.500v11c0 3.300 16 3.300 16 0v-11M4 12c0 3.300 16 3.300 16 0"/>', file: '<path d="M6 3h8l4 4v14H6zM14 3v4h4"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4.500 20.500c1-9 14-9 15 0"/>' };

  function gate(s) { // open = song sắt kéo lên
    const open = s.gate === "open", k = open ? 1 : 0, st = [], row = (y, h, a) => a.forEach(([q, w], i) => st.push(`<path d="M${q} ${y}h${w}v${h}h${-w}Z" fill="${["#5b1622", "#4c111c", "#661a28", "#541420"][(i + y) % 4]}"/>`));
    row(4, 30, [[12, 34], [66, 34], [120, 34], [174, 34], [228, 32]]);
    [[12, 52, 66, 58, 126, 48, 176, 52, 230, 30], [12, 28, 42, 60, 104, 54, 160, 60, 222, 38], [12, 46, 60, 52, 114, 58, 174, 50, 226, 34]].forEach((r, i) => row(36 + i * 28, 26, [0, 2, 4, 6, 8].map(j => [r[j], r[j + 1]])));
    for (let y = 120, i = 0; y < 330; y += 28, i++) row(y, 26, i % 2 ? [[12, 26], [40, 30], [202, 30], [234, 26]] : [[12, 40], [54, 16], [202, 16], [220, 40]]);
    const vs = []; for (let i = 0; i < 9; i++) { const a = Math.PI + Math.PI * i / 9 + .02, b = Math.PI + Math.PI * (i + 1) / 9 - .02, p = (r, t) => `${(136 + r * Math.cos(t)).toFixed(1)} ${(194 + r * Math.sin(t)).toFixed(1)}`; vs.push(`<path d="M${p(66, a)}A66 66 0 0 1 ${p(66, b)}L${p(90, b)}A90 90 0 0 0 ${p(90, a)}Z" fill="${i === 4 ? "#9c2c3c" : i % 2 ? "#74202e" : "#671a28"}"/>`); }
    const bars = [90, 113, 136, 159, 182].map(q => `<path d="M${q - 3.5} 70V322l3.500 10 3.500-10V70Z"/>`).join("") + [110, 152, 194, 236, 278].map(y => `<path d="M66 ${y}h140v6H66Z"/>`).join(""), arch = "M70 334V194a66 66 0 0 1 132 0v140Z";
    return `<div class="gw" data-p><svg class="gate ${open ? "up-g" : "dn-g"}" viewBox="0 0 272 336" aria-hidden="true"><defs><clipPath id="ga${k}"><path d="${arch}"/></clipPath><linearGradient id="gg${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#12060a"/><stop offset="1" stop-color="${open ? "#c0202f" : "#0f2a24"}"/></linearGradient></defs>${st.join("")}<path d="${arch}" fill="url(#gg${k})"/><g clip-path="url(#ga${k})"><g class="port" fill="${open ? "#8c5a52" : "#63d3b0"}">${bars}</g></g>${vs.join("")}</svg><div class="sign"><code>${rich(s.sign)}</code>${s.note ? `<small>${rich(s.note)}</small>` : ""}</div></div>`;
  }

  /* ── Các khối ──────────────────────────────────────────────────────────── */
  const LINE = { "-": "hot", "+": "okc", "~": "dim", "*": "vl" };
  function row(s) {
    s = tr(s); const m = /^[-+~*]\|/.test(s) ? s[0] : "", h = rich(m ? s.slice(2) : s) || "&nbsp;";
    return `<div class="l ${LINE[m] || ""}">${m && m !== "*" ? h : h.replace(/^\$ /, "<s>$</s> ").replace(/(^|[\s{[(,])(&quot;[\w-]+&quot;|[A-Za-z_][\w-]*)(?=:\s)/g, "$1<u>$2</u>")}</div>`;
  }
  // Tự ghép dấu nháy thành từng cặp, từ trái sang phải, đúng cách shell đọc
  function quotes(s) {
    const ch = []; let mine = false, q = "", seg = [], out = [], n = 0;
    tr(s.quotes).split(/(<\/?x>)/).forEach(p => p === "<x>" ? mine = true : p === "</x>" ? mine = false : [...p].forEach(c => ch.push([c, mine])));
    const text = () => seg.map(([c, m]) => /["']/.test(c) ? `<s class="${m ? "a" : "d"}">${esc(c)}</s>` : esc(c)).join(""), flush = inside => {
      if (seg.some(c => c[0].trim())) out.push(inside ? `<span class="sg q"><code>${text()}</code><small>${T("cặp", "pair")} ${++n}</small></span>` : seg.some(c => c[1] && c[0].trim()) ? `<span class="sg out" data-p><code>${text().trim()}</code><small>${T("ngoài nháy: được đọc như lệnh", "outside quotes: read as commands")}</small></span>` : `<span class="sg"><code>${text().trim()}</code></span>`); seg = [];
    };
    for (const c of ch) { if (q) { seg.push(c); if (c[0] === q) { q = ""; flush(true); } } else if (/["']/.test(c[0])) { flush(false); q = c[0]; seg.push(c); } else seg.push(c); } flush(false);
    return `<div class="segs">${out.join("")}</div><p class="key"><s class="d">"</s> ${T("do chương trình viết", "written by the program")} <s class="a">"</s> ${T("do attacker viết", "written by the attacker")}</p>`;
  }
  const BLOCK = {
    lines: s => s.lines.map(row).join(""),
    table: s => `<table class="nb${s.locked ? " lk" : ""}"${s.locked ? "" : " data-p"}><tbody>${s.table.map((r, i) => `<tr style="--i:${i}">${r.map(c => `<td><span>${rich(c)}</span></td>`).join("")}</tr>`).join("")}</tbody></table>`,
    dots: s => Object.entries(s.dots).map(([who, n]) => { const gone = [].concat(s.gone || []).includes(who); return `<div class="dr${gone ? " gone" : ""}"${gone ? " data-p" : ""}><span>${esc(who)}</span><p>${Array.from({ length: n }, (_, i) => `<i style="--i:${i}"></i>`).join("")}</p></div>`; }).join(""),
    cut: s => { const w = s.by || [["Lệnh 1, lập trình viên viết", "Command 1, written by the developer"], ["Lệnh 2, attacker viết", "Command 2, written by the attacker"]]; return `<div class="beam"><div class="bl"><code>${rich(s.cut[0])}</code><small>${tr(w[0])}</small></div>${CRACK}<div class="br" data-p><code>${rich(s.cut[1])}</code><small>${tr(w[1])}</small></div></div>`; },
    cells: s => `<div class="cells">${s.cells.map(c => { const h = rich(c); return `<span class="cell${h.includes('class="g"') ? " ok" : ""}">${h}</span>`; }).join("")}</div>`,
    line: s => `<div class="tape"><code>${rich(s.line)}</code></div>`,
    split: s => `<div class="split"><span class="cell">${rich(s.split[0])}</span><b class="amp">${rich(s.split[1])}</b><span class="cell bad" data-p>${rich(s.split[2])}</span></div>`,
    quotes, gate,
    wall: s => `<div class="slab ${s.state}" data-p><b>${rich(s.wall)}</b>${s.note ? `<small>${rich(s.note)}</small>` : ""}</div>`,
    checks: s => `<ul class="ck">${s.checks.map(([k, by, r]) => `<li class="${{ skip: "bad", stop: "good" }[r] || ""}"${r === "ok" ? "" : " data-p"}><code>${rich(k)}</code><span>${rich(by)}</span><b>${{ skip: "→", stop: "✕" }[r] || "✓"}</b></li>`).join("")}</ul>`,
    loot: s => `<ul class="loot${s.safe ? " ok" : ""}" data-p>${s.loot.map(([i, w]) => `<li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${ICON[i] || ICON.data}</svg>${tr(w)}</li>`).join("")}</ul>`,
    calc: () => `<div class="calc" data-p><div class="ct"><span>Calculator</span><i>×</i></div><div class="cd">0</div><div class="pad">${[..."789÷456×123−0,=+"].map(k => `<i>${k}</i>`).join("")}</div></div>`
  };
  const KINDS = Object.keys(BLOCK);
  function block(s) {
    let h = KINDS.filter(k => s[k] !== undefined).map(k => BLOCK[k](s)).join("");
    if (s.foot) h += `<div class="l dim">${tr(s.foot)}</div>`;
    if (s.reply) { const r = tr(s.reply), m = /^[-+~]\|/.test(r); h += `<div class="res ${m ? LINE[r[0]] : ""}">← ${rich(m ? r.slice(2) : r)}</div>`; }
    return s.win === undefined ? h : `<div class="win"><div class="wt"><i></i><i></i><i></i><span>${esc(tr(s.win))}</span></div><div class="wb">${h}</div></div>`;
  }

  /* ── Dựng ──────────────────────────────────────────────────────────────── */
  const words = s => [...(s.lines || []), ...(s.cells || []), ...(s.line ? [s.line] : [])].map(tr).join("\n");
  const chipOf = s => { if (s.send) return tr(s.send); const m = /<([xg])>(.*?)<\/\1>/.exec(words(s)); return m && (m[2].length > 20 ? m[2].slice(0, 19) + "…" : m[2]); };
  const holds = s => /<g>/.test(words(s)) || (s.checks || []).some(c => c[2] === "stop");
  const main = s => s.win !== undefined ? "win" : KINDS.find(k => s[k] !== undefined) || "win";
  function state(st) {
    let n = 0; const nd = s => `<div class="nd nd-${main(s)}${s.crow ? " atk" : ""}" data-n="${++n}"><p class="cap"><i>${n}</i><span>${tr(s.say) || ""}</span></p><div class="bd">${s.crow ? PERCH : ""}<div class="bk">${block(s)}</div></div></div>`;
    return st.steps.map(s => s.stack ? `<div class="stk">${s.stack.map(nd).join("")}</div>` : nd(s)).join("");
  }
  // Dây nối: [từ ô, tới ô, chữ trên khối bay, kiểu]. Đỏ cho tới bước giữ được dữ liệu lại, từ đó về sau là xanh
  function wiresOf(st) {
    const R = []; let n = 1, chip = "", held = false; const at = st.steps.map(s => (s.stack || [s]).map(x => [n++, x]));
    at.forEach((grp, i) => grp.forEach(([a, s]) => {
      if (!s.stop) chip = chipOf(s) || chip; held = held || (st.ok && holds(s)); if (!at[i + 1] || (s.stop && grp.length === 1)) return;
      at[i + 1].forEach(([b]) => R.push([a, b, s.stop || !chip ? "" : `<b class="${held ? "g" : "x"}">${esc(chip)}</b>`, s.stop ? "stop" : (held ? "ok" : "bad") + (s.crow ? " crow" : "")]));
    }));
    if (st.back) R.push([n - 1, 1, "", "back"]); return R;
  }

  function html(scene, lang) {
    L = lang;
    const label = st => st.tab ? `${esc(st.v)} <small>${tr(st.tab)}</small>` : `${st.ok ? T("Sau khi vá", "After the patch") : T("Trước khi vá", "Before the patch")} <small>${esc(st.v)}</small>`;
    return `<figure class="scn"><div class="sc-top"><div class="seg" role="group" aria-label="${T("Trạng thái", "State")}">${scene.map((st, i) => `<button type="button"${st.ok ? ' class="ok"' : ""} data-s="${i}" aria-pressed="${i === 0}">${label(st)}</button>`).join("")}</div>
      <button type="button" class="again"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.600-5.900M4 4v5h5"/></svg><span>${T("Chạy lại", "Replay")}</span></button></div>
      <div class="sc-box">${scene.map((st, i) => `<div class="sc-st${i ? "" : " on"}" data-i="${i}">${state(st)}</div>`).join("")}<span class="fly" aria-hidden="true"></span></div></figure>`;
  }

  /* ── Tự chia hàng ──────────────────────────────────────────────────────── */
  const GAP = 54, SIZE = { gate: [200, 250], wall: [128, 160], dots: [200, 250], loot: [200, 240], calc: [180, 200] }; // [nhỏ nhất, vừa đẹp]
  // Một bước cần bề ngang bao nhiêu: ít nhất thì không được bẻ đôi từ nào, vừa đẹp thì đủ cho cả khối và
  // lời giải thích không dài quá bốn dòng
  function want(s, el) {
    const k = Object.keys(SIZE).find(q => s[q] !== undefined), e = el.querySelector(".bk"), w = q => { e.style.width = q; return e.offsetWidth; }, low = w("min-content"), nat = w("max-content"), b = k ? SIZE[k] : [Math.min(330, Math.max(low, Math.min(nat, 236))), Math.max(170, Math.min(nat, 660))]; e.style.width = "";
    const say = plain(s.say || "").replace(/<[^>]*>/g, "").length * 7.4, cap = n => Math.min(400, 38 + (s.crow ? 78 : 0) + say / n), m = Math.max(b[0], cap(5)); return [m, Math.max(m, b[1], cap(3.4))];
  }
  // Chia bề ngang W cho các ô trong một hàng: thừa thì giãn đều, thiếu thì ô nào co được nhiều co nhiều
  function share(S, W) {
    const sum = j => S.reduce((a, s) => a + s[j], 0), all = sum(1), lack = all - W, slack = all - sum(0);
    return S.map(([m, w]) => lack <= 0 ? w * W / all : slack > 0 ? w - lack * (w - m) / slack : W / S.length);
  }
  // Thử mọi cách ngắt hàng, chọn cách ít hàng mà không khối nào bị bóp quá
  function breaks(size, W) {
    const n = size.length; let best = null, low = 1e9;
    for (let mask = 0; mask < 1 << (n - 1); mask++) {
      const rows = [[0]]; for (let i = 1; i < n; i++) mask >> (i - 1) & 1 ? rows.push([i]) : rows[rows.length - 1].push(i);
      let cost = rows.length * .5, wide = 0, slim = 1e9;
      for (const r of rows) {
        const free = W - GAP * (r.length - 1), sum = r.reduce((a, i) => a + size[i][1], 0); if (r.length > 1 && r.reduce((a, i) => a + size[i][0], 0) > free) { cost = 1e9; break; }
        if (sum > free) cost += (1 - free / sum) * 2.6; wide = Math.max(wide, sum); slim = Math.min(slim, sum);
      }
      cost += (wide - slim) / W * .16; if (cost < low) { low = cost; best = rows; }
    }
    return best;
  }

  /* ── Chạy ──────────────────────────────────────────────────────────────── */
  function wire(fig, scene, still, offs) {
    const sts = $$(".sc-st", fig), box = fig.querySelector(".sc-box"), fly = fig.querySelector(".fly"), runs = scene.map(wiresOf);
    tie(box); let cur = 0, W = [], raf = 0, seen = false, phase = "idle", hop = 0, t0 = 0, size = null, lastW = 0;
    const parts = sts.map(st => Array.from(st.children)), svgs = sts.map(st => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("class", "wires"); s.setAttribute("aria-hidden", "true"); return s; });

    function layout() {
      const cs = getComputedStyle(box), w = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); if (w <= 0 || Math.abs(w - lastW) < 2) return; lastW = w;
      if (!size) {
        fig.classList.add("meas");
        size = scene.map((sc, i) => sc.steps.map((s, k) => { const el = parts[i][k]; if (!s.stack) return want(s, el); const a = s.stack.map((x, j) => want(x, el.children[j])); return [Math.max(...a.map(v => v[0])), Math.max(...a.map(v => v[1]))]; }));
        fig.classList.remove("meas");
        // Các trạng thái cùng số bước thì dùng chung một bố cục, để bấm qua lại không bị nhảy hình
        const n = size[0].length; if (size.every(s => s.length === n)) { const m = size[0].map((_, k) => [0, 1].map(j => Math.max(...size.map(s => s[k][j])))); size = size.map(() => m); }
      }
      sts.forEach((st, i) => {
        const S = size[i], one = w < 600, rows = one ? S.map((_, k) => [k]) : breaks(S, w); let left = true;   // hàng này bắt đầu từ bên trái?
        st.replaceChildren(svgs[i], ...rows.map((r, ri) => {
          const d = document.createElement("div"), lone = r.length === 1 && !one, full = one || (lone && (S[r[0]][1] > w * .56 || rows.length === 1)); d.className = "rw" + (one ? " one" : "");
          const wide = share(r.map(k => S[k]), w - GAP * (r.length - 1)).map(v => `minmax(0, ${Math.round(v)}fr)`), up = lone && !full ? Math.max(S[r[0]][1] * 1.15, 300) : 0;
          d.style.gridTemplateColumns = full ? "minmax(0, 1fr)" : lone ? `minmax(0, ${Math.round(up)}px)` : (left ? wide : wide.reverse()).join(" ");
          if (lone && !full) d.style.justifyContent = left ? "start" : "end";
          r.forEach((k, j) => { parts[i][k].style.gridColumn = String(left ? j + 1 : r.length - j); d.append(parts[i][k]); });
          if (full) left = true; else if (!lone) left = !left;                                                // hàng nhiều ô: hàng sau đi ngược lại, như con rắn
          return d;
        }));
      });
    }

    // Tìm hướng nối gần nhất giữa hai ô rồi dựng dây và đường bay
    function geom(st, o, [a, b, chip, cls]) {
      const A = st.querySelector(`[data-n="${a}"]`), B = st.querySelector(`[data-n="${b}"]`), R = e => { const r = e.getBoundingClientRect(); return { l: r.left - o.left, r: r.right - o.left, t: r.top - o.top, b: r.bottom - o.top }; };
      const ra = R(A.querySelector(".bk")), rb = R(B.querySelector(".bk")), na = R(A), nb = R(B), mid = (p, q, r, s) => { const lo = Math.max(p, r), hi = Math.min(q, s); return hi > lo ? (lo + hi) / 2 : null; };
      const gap = { r: nb.l - na.r, l: na.l - nb.r, d: nb.t - na.b, u: na.t - nb.b }, dir = Object.keys(gap).reduce((p, k) => gap[k] > gap[p] ? k : p, "r");
      let x1, y1, x2, y2, d, ah;
      if (cls === "back" && !(dir === "u" && gap.u < 110 && Math.min(ra.r, rb.r) - Math.max(ra.l, rb.l) > 60)) { // vòng về attacker
        const low = Math.max(...$$(".nd", A.closest(".rw")).map(n => R(n).b)) + 20; x1 = (ra.l + ra.r) / 2;
        if (A.closest(".rw") === B.closest(".rw")) { x2 = (rb.l + rb.r) / 2; return { a, b, cls, d: `M${x1} ${ra.b + 4}V${low}H${x2}V${rb.b + 12}`, ah: `M${x2 - 6} ${rb.b + 14}L${x2} ${rb.b + 4}L${x2 + 6} ${rb.b + 14}Z` }; }
        const X = -Math.min(17, parseFloat(getComputedStyle(box).paddingLeft) / 2), y = rb.t + 15; return { a, b, cls, d: `M${x1} ${ra.b + 4}V${low}H${X}V${y}H${rb.l - 10}`, ah: `M${rb.l - 11} ${y - 6}L${rb.l - 1} ${y}L${rb.l - 11} ${y + 6}Z` };
      }
      if (dir === "r" || dir === "l") {
        const s = dir === "r" ? 1 : -1, y = mid(ra.t, ra.b, rb.t, rb.b); x1 = s > 0 ? ra.r + 5 : ra.l - 5; x2 = s > 0 ? rb.l - 5 : rb.r + 5; y1 = y === null ? (ra.t + ra.b) / 2 : y; y2 = y === null ? (rb.t + rb.b) / 2 : y;
        const h = (x2 - x1) / 2; d = `M${x1} ${y1}C${x1 + h} ${y1} ${x2 - h} ${y2} ${x2 - s * 9} ${y2}`; ah = `M${x2 - s * 11} ${y2 - 7}L${x2} ${y2}L${x2 - s * 11} ${y2 + 7}Z`;
      } else {
        const s = dir === "d" ? 1 : -1, c = mid(ra.l, ra.r, rb.l, rb.r); x1 = c === null ? (ra.l + ra.r) / 2 : c; x2 = c === null ? (rb.l + rb.r) / 2 : c; y1 = s > 0 ? ra.b + 5 : na.t - 5; y2 = s > 0 ? nb.t - 5 : rb.b + 5;
        const h = (y2 - y1) / 2; d = `M${x1} ${y1}C${x1} ${y1 + h} ${x2} ${y2 - h} ${x2} ${y2 - s * 9}`; ah = `M${x2 - 7} ${y2 - s * 11}L${x2} ${y2}L${x2 + 7} ${y2 - s * 11}Z`;
      }
      const P = e => { const q = e.querySelector("[data-p]") || e.querySelector(".x, .g") || e.querySelector(".bk"), r = R(q); return [(r.l + r.r) / 2, (r.t + r.b) / 2]; }, p = P(A), q = P(B);
      return { a, b, cls, d, ah, chip, pt: k => { const u = 1 - k, c = [u * u * u, 3 * u * u * k, 3 * u * k * k, k * k * k]; return [c[0] * p[0] + c[1] * x1 + c[2] * x2 + c[3] * q[0], c[0] * p[1] + c[1] * y1 + c[2] * y2 + c[3] * q[1]]; } };
    }
    function measure() {
      layout(); const st = sts[cur], o = st.getBoundingClientRect(); if (!o.width) return;
      W = runs[cur].map(r => geom(st, o, r));
      svgs[cur].innerHTML = W.map(w => `<g class="${w.cls}"><path class="w" d="${w.d}"/>${w.cls === "stop" ? "" : `<path class="ah" d="${w.ah}"/>`}</g>`).join("");
    }
    const hit = k => sts[cur].querySelector(`[data-n="${k}"]`).classList.add("hit"), live = () => W.filter(w => w.cls !== "back" && w.cls !== "stop");
    function finish() { sts[cur].classList.remove("play"); fly.className = "fly"; }
    function start() { // chạy lần đầu: các ô sáng dần theo bước
      const st = sts[cur]; cancelAnimationFrame(raf); raf = 0; fly.className = "fly"; $$(".hit", st).forEach(n => n.classList.remove("hit"));
      if (still || !live().length) { phase = "done"; return finish(); }
      st.classList.add("play"); W.filter(w => w.cls === "stop").concat(live()[0]).forEach(w => hit(w.a)); phase = "first"; hop = -1; t0 = performance.now() + 350; tick(t0);
    }
    const FLY = 1050, REST = 1150;
    function tick(now) {
      raf = 0; if (!seen || !fig.isConnected) return; const H = live(), t = now - t0;
      if (hop < 0) { if (t > 0) next(now); }
      else if (hop < H.length) {
        const k = Math.min(1, Math.max(0, t / FLY)), e = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2, [px, py] = H[hop].pt(e);
        fly.style.transform = `translate3d(${px.toFixed(1)}px,${py.toFixed(1)}px,0)`;
        if (k === 1 && !fly.classList.contains("in")) { fly.classList.add("in"); fly.classList.remove("on"); hit(H[hop].b); }
        if (t > FLY + (phase === "first" ? REST : 420)) next(now);
      } else if (t > 0) { if (phase === "first") { phase = "loop"; finish(); } hop = -1; t0 = now + 2600; }
      raf = requestAnimationFrame(tick);
    }
    function next(now) {
      const H = live(); hop++; t0 = now;
      if (hop >= H.length) { $$(".nd", sts[cur]).forEach(n => n.classList.add("hit")); fly.className = "fly"; t0 = now + 500; return; }
      const w = H[hop], crow = w.cls.includes("crow"); sts[cur].classList.toggle("away", crow); if (!w.chip) { fly.className = "fly"; return; }
      fly.innerHTML = `${crow ? FLYER : ""}${w.chip}`; const [px, py] = w.pt(0); fly.style.transform = `translate3d(${px}px,${py}px,0)`; fly.className = "fly on" + (crow ? " crow-on" : "");
    }
    const kick = () => { if (!raf && seen && phase !== "done" && phase !== "idle") { t0 = performance.now(); if (hop >= 0) hop--; raf = requestAnimationFrame(tick); } };
    function show(i) { cur = i; sts.forEach((s, j) => s.classList.toggle("on", j === i)); $$(".sc-top [data-s]", fig).forEach(b => b.setAttribute("aria-pressed", String(+b.dataset.s === i))); measure(); start(); }

    $$(".sc-top [data-s]", fig).forEach(b => b.addEventListener("click", () => show(+b.dataset.s)));
    fig.querySelector(".again").addEventListener("click", start);
    const ro = new ResizeObserver(measure); ro.observe(box); measure(); if (document.fonts) document.fonts.ready.then(() => { if (!fig.isConnected) return; size = null; lastW = 0; measure(); });
    const io = new IntersectionObserver(es => { seen = es[es.length - 1].isIntersecting; if (seen) { phase === "idle" ? (measure(), start()) : kick(); } }, { threshold: 0, rootMargin: "-22% 0px -22% 0px" }); io.observe(box);
    offs.push(() => { ro.disconnect(); io.disconnect(); cancelAnimationFrame(raf); seen = false; });
  }

  /* ── Hình nhỏ trong danh sách ──────────────────────────────────────────── */
  // Không khai báo cover thì vẽ một vết nứt: điểm càng cao nứt càng rộng, biển ghi loại lỗi
  function rift(f) {
    const w = 3 + f.score * 1.5, P = [[0, 0], [-9, 24], [8, 44], [-6, 70], [12, 96], [-4, 122], [9, 150], [0, 186]], k = [0, .5, .85, 1, .95, .7, .4, 0];
    const side = s => P.map(([x, y], i) => `${(160 + x + s * w * k[i] * (i % 2 ? 1.25 : .8)).toFixed(1)} ${y}`), n = Object.keys(f.cwe)[0];
    return `<svg class="rift sev-${f.sev}" viewBox="0 0 320 186" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path d="M${side(-1).concat(side(1).reverse()).join("L")}Z"/></svg><div class="sign"><code>CWE-${n}</code><small>${esc(f.cwe[n])}</small></div>`;
  }
  const cover = (f, lang) => { L = lang; return `<div class="mini" aria-hidden="true">${f.cover ? [].concat(f.cover).map(block).join("") : rift(f)}</div>`; };
  window.SCENES = { html, wire, tie, cover, kinds: KINDS };
})();
