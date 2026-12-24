/* labs.js - Phần "tự thử" trong bài viết.
   Tất cả chỉ là tính toán trên chuỗi ký tự ngay trong trình duyệt: không gửi đi đâu, không chạy lệnh nào.
   Luật tách lệnh của sh và cmd.exe ở đây đã được đối chiếu với chương trình thật bằng các lệnh vô hại.

   Khai báo trong file bài viết, mục lab. Có ba loại:

     kind: "sh"      giá trị nằm trong một chuỗi được đưa cho shell Linux
       label  tên tham số            v      [bản dính lỗi, bản đã vá]
       line   câu lệnh, {} là chỗ của giá trị
       cells  mảng tham số của bản đã vá, {} là chỗ của giá trị
       start  giá trị lúc mở trang   tries  các giá trị gợi ý
       safe   câu nhắc khi giá trị chưa gây hại

     kind: "cmd"     như trên nhưng cho Windows: thay line bằng program (đường dẫn) và args (mảng tham số)

     kind: "switch"  vài nút chọn rồi tính ra kết quả
       fields [[tên, [các lựa chọn], lựa chọn lúc mở trang], …]   lựa chọn bắt đầu bằng +| thì sáng xanh
       run([số thứ tự đã chọn, …]) trả về { bad, code, body, say } hoặc { bad, title, line, say }        */
(function () {
  "use strict";
  let L = 0;
  const T = (vi, en) => L ? en : vi, tr = v => Array.isArray(v) ? v[L] : v;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const rich = s => esc(tr(s)).replace(/&lt;(\/?)([xg])&gt;/g, (_, end, k) => end ? "</b>" : `<b class="${k}">`);
  const bad = s => `<b class="x">${esc(s)}</b>`, good = s => `<b class="g">${esc(s)}</b>`, put = (s, v) => s.replace("{}", () => v);

  /* ── Luật của sh ───────────────────────────────────────────────────────── */
  // Trả về các lệnh mà shell nhìn thấy: {a, b} là vị trí trong chuỗi, sep là dấu đứng trước, subs là lệnh con $(…) hoặc `…`
  function sh(s) {
    const cmds = []; let a = 0, sep = "", q = "", subs = [];
    const push = (b, nx, w) => { cmds.push({ a, b, sep, subs }); sep = nx; subs = []; a = b + w; };
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q === "'") { if (c === "'") q = ""; continue; }
      if (c === "\\") { i++; continue; }
      if (c === "`" || (c === "$" && s[i + 1] === "(")) {
        let e = -1; if (c === "`") e = s.indexOf("`", i + 1); else for (let d = 0, j = i + 1; j < s.length; j++) { if (s[j] === "(") d++; if (s[j] === ")" && !--d) { e = j; break; } }
        if (e < 0) return { err: 1, cmds: [] }; subs.push([i + (c === "`" ? 1 : 2), e]); i = e; continue;
      }
      if (q) { if (c === '"') q = ""; continue; }
      if (c === '"' || c === "'") { q = c; continue; }
      if (c === "#" && (i === 0 || /[\s;&|]/.test(s[i - 1]))) { push(i, "", 0); return { cmds: tidy(cmds, s), note: i }; }
      if (c === ">" && s[i + 1] === "&") { i++; continue; }
      if (c === "&" || c === "|") { const two = s[i + 1] === c; push(i, two ? c + c : c, two ? 2 : 1); if (two) i++; }
      else if (c === ";" || c === "\n") push(i, ";", 1);
    }
    if (q) return { err: 1, cmds: [] };
    push(s.length, "", 0); return { cmds: tidy(cmds, s) };
  }
  const tidy = (c, s) => c.filter((k, i) => s.slice(k.a, k.b).trim() || (i === 0));

  /* ── Luật của Node khi ghép dòng lệnh trên Windows, và luật của cmd.exe ── */
  const wq = a => a === "" ? '""' : !/[\s"]/.test(a) ? a : !/["\\]/.test(a) ? `"${a}"` : '"' + a.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, "$1$1") + '"';
  function strip(s) { // cmd /c bỏ cặp nháy ngoài cùng, trừ khi cả dòng chỉ có đúng một cặp bao quanh tên chương trình
    if (s[0] !== '"') return [s, 0]; const n = s.split('"').length - 1, e = s.indexOf('"', 1), p = s.slice(1, e);
    if (n === 2 && /\s/.test(p) && !/[&<>()@^|]/.test(p)) return [s, 0]; const k = s.lastIndexOf('"'); return [s.slice(1, k) + s.slice(k + 1), 1];
  }
  function cut(s) { // tách theo & && | || nằm ngoài nháy; ^ là ký tự thoát
    const r = []; let q = false, t = "", sep = ""; for (let i = 0; i < s.length; i++) {
      const c = s[i]; if (c === '"') { q = !q; t += c; } else if (q) t += c; else if (c === "^") { i++; t += s[i] || ""; }
      else if (c === "&" || c === "|") { const two = s[i + 1] === c; r.push({ t, sep }); t = ""; sep = two ? c + c : c; if (two) i++; } else t += c;
    } r.push({ t, sep }); return r.filter((k, i) => i === 0 || k.t.trim());
  }
  function cmd(program, args) {
    const line = [program, ...args].map(wq).join(" "), [s, stripped] = strip(line), one = cut(s), first = one[0].t.trim(), broken = stripped || !first.replace(/"/g, "").startsWith(program);
    // npm.cmd là file batch: %* bên trong nó bị đọc lại lần nữa, nên ^& vẫn thoát ra được
    let out = one; if (!broken && /\.(cmd|bat)$/i.test(program)) out = cut(one[0].t).concat(one.slice(1));
    return { line, out, broken };
  }

  /* ── Mảnh giao diện ────────────────────────────────────────────────────── */
  const seg = (k, opts, on) => `<div class="seg" role="group" data-k="${k}">${opts.map((o, i) => { const s = tr(o), ok = s.startsWith("+|"); return `<button type="button" data-v="${i}"${ok ? ' class="ok"' : ""} aria-pressed="${i === on}">${esc(ok ? s.slice(2) : s)}</button>`; }).join("")}</div>`;
  const field = (lab, html) => `<div class="fl"><span class="fl-l">${tr(lab)}</span>${html}</div>`;
  const textLab = o => field(o.label, `<input type="text" aria-label="${esc(tr(o.label))}" value="${esc(o.start)}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="90">`) +
    `<div class="tries">${o.tries.map(v => `<button type="button" data-try="${esc(v)}">${esc(v)}</button>`).join("")}</div>` + field(["Phiên bản", "Version"], seg("m", [o.v[0], "+|" + o.v[1]], 0));
  const paint = (s, a, b, i, j) => { const p = Math.max(i, Math.min(a, j)), q = Math.min(j, Math.max(b, i)); return esc(s.slice(i, p)) + (q > p ? bad(s.slice(p, q)) : "") + esc(s.slice(Math.max(p, q), j)); };
  const SEP = s => ({ ";": T("rồi chạy tiếp", "then runs"), "&": T("chạy kèm", "alongside"), "&&": T("nếu lệnh trước thành công", "if the previous one succeeded"), "||": T("nếu lệnh trước thất bại", "if the previous one failed"), "|": T("nhận kết quả của lệnh trước", "fed by the previous one") }[s] || "");
  const say = (ok, h) => `<p class="vd ${ok ? "ok" : "no"}">${h}</p>`;
  const step = (h, b) => `<div class="stp"><small>${h}</small>${b}</div>`;
  const cells = (o, v) => `<div class="cells">${o.cells.map(c => c.includes("{}") ? `<span class="cell ok">${good(put(c, v))}</span>` : `<span class="cell">${esc(c)}</span>`).join("")}</div>`;
  const inQ = (line, a, v) => { let q = ""; for (let i = 0; i < a + v.length; i++) { const c = line[i]; if (q) { if (c === q) q = ""; } else if (c === '"' || c === "'") q = c; else if (i >= a && (c === ">" || c === "<")) return false; } return true; };

  const KIND = {
    sh: o => ({
      ui: () => textLab(o),
      run(s) {
        const v = s.v, line = put(o.line, v), a = o.line.indexOf("{}"), b = a + v.length;
        if (s.m) return step(T("Chương trình nhận từng ô riêng", "The program receives separate cells"), cells(o, v)) + say(1, T("Không có shell nên không có ký tự nào đặc biệt. Cả giá trị là một tham số duy nhất.", "With no shell, no character is special. The whole value is one single argument."));
        const r = sh(line), full = step(T("Chuỗi gửi cho shell", "The string handed to the shell"), `<code class="cmdl">${paint(line, a, b, 0, line.length)}</code>`);
        if (r.err) return full + say(1, T("Dấu nháy hoặc dấu ngoặc chưa được đóng. Shell báo lỗi cú pháp và không chạy gì.", "A quote or bracket is left open. The shell reports a syntax error and runs nothing."));
        const mine = r.cmds.filter((c, i) => i > 0 && c.a >= a - 1 && c.a <= b), subs = r.cmds.flatMap(c => c.subs), n = mine.length + subs.length, w = /[<>]/.test(v) && r.cmds[0].b >= b && !inQ(line, a, v), all = r.cmds.length + subs.length;
        return full + step(T(`Shell nhìn thấy ${all} lệnh`, `The shell sees ${all} command${all > 1 ? "s" : ""}`),
          `<ol class="cl-l">${subs.map(q => `<li class="hot"><span><code>${bad(line.slice(q[0], q[1]))}</code><em>${T("lệnh con, chạy trước tiên", "a substitution, runs first")}</em></span></li>`).join("")}${r.cmds.map((c, i) => `<li class="${mine.includes(c) ? "hot" : ""}"><span><code>${paint(line, a, b, c.a, c.b).trim()}</code>${i ? `<em>${SEP(c.sep)}</em>` : ""}</span></li>`).join("")}</ol>`) +
          (n ? say(0, T(`Giá trị của bạn vừa biến thành ${n} lệnh mới.`, `Your value just became ${n} new command${n > 1 ? "s" : ""}.`)) : w ? say(0, T("Vẫn là một lệnh, nhưng dấu <code>&gt;</code> hoặc <code>&lt;</code> đã đổi nơi nó đọc hoặc ghi dữ liệu.", "Still one command, but <code>&gt;</code> or <code>&lt;</code> has changed where it reads or writes.")) : say(1, tr(o.safe)));
      }
    }),

    cmd: o => ({
      ui: () => textLab(o),
      run(s) {
        const v = s.v, at = o.args.findIndex(a => a.includes("{}")), args = o.args.map(a => put(a, v)), lead = o.args[at].indexOf("{}");
        const mark = l => { const q = wq(args[at]), k = l.lastIndexOf(q) + lead + (q[0] === '"' ? 1 : 0), end = q[0] === '"' ? l.length - 1 : l.length; return esc(l.slice(0, k)) + bad(l.slice(k, end)) + esc(l.slice(end)); };
        if (s.m) return step(T("node.exe nhận lại đúng từng ô", "node.exe gets back exactly the same cells"), cells(o, v)) + say(1, T("Người viết dòng lệnh và người đọc nó dùng chung một bộ luật, nên giá trị quay lại nguyên vẹn.", "The writer and the reader of the command line share one set of rules, so the value comes back intact."));
        const r = cmd(o.program, args), n = r.out.length - 1, stub = esc(o.program.split(" ")[0]);
        return step(T("Dòng chữ mà Node viết ra", "The line of text Node writes"), `<code class="cmdl">cmd.exe /c ${mark(r.line)}</code>`) +
          step(T(`cmd.exe tách thành ${n + 1} lệnh`, `cmd.exe splits it into ${n + 1} command${n ? "s" : ""}`), `<ol class="cl-l">${r.out.map((c, i) => `<li class="${i ? "hot" : ""}"><span><code>${i ? bad(c.t.trim()) : esc(c.t.trim())}</code>${i ? `<em>${SEP(c.sep === "&" ? ";" : c.sep)}</em>` : r.broken ? `<em>${T("hỏng: cmd /c đã bỏ mất cặp nháy ngoài cùng", "broken: cmd /c dropped the outermost quotes")}</em>` : ""}</span></li>`).join("")}</ol>`) +
          (n ? say(0, T("Phần sau dấu ngăn đã trở thành một lệnh riêng.", "Everything after the separator is now a command of its own.")) : r.broken ? say(1, T(`Không có lệnh lạ nào chạy, nhưng tool cũng hỏng luôn: <code>cmd.exe</code> đi tìm một chương trình tên là <code>${stub}</code>.`, `No foreign command runs, but the tool breaks too: <code>cmd.exe</code> goes looking for a program called <code>${stub}</code>.`)) : say(1, T("Lần này chỉ có một lệnh. Thử thêm <code>&amp;</code> vào giá trị.", "Only one command this time. Try adding <code>&amp;</code> to the value.")));
      }
    }),

    switch: o => ({
      ui: () => o.fields.map(([name, opts, on], i) => field(name, seg(i, opts, on || 0))).join(""),
      run(s) {
        const r = o.run(o.fields.map((_, i) => s[i]));
        return (r.code !== undefined ? `<div class="http ${r.bad ? "no" : "ok"}"><b>${r.code}</b><code>${rich(r.body)}</code></div>` : step(tr(r.title), `<code class="cmdl">${rich(r.line)}</code>`)) + say(!r.bad, tr(r.say));
      }
    })
  };

  function html(lab, lang) {
    L = lang;
    return `<div class="lab"><div class="lab-i">${KIND[lab.kind](lab).ui()}</div><div class="lab-o" aria-live="polite"></div><p class="lab-n">${T("Mô phỏng tính ngay trong trình duyệt của bạn. Không có lệnh hay request nào được gửi đi.", "The simulation is computed inside your browser. No command or request is sent anywhere.")}</p></div>`;
  }
  function wire(el, data) {
    const lab = KIND[data.kind](data), out = el.querySelector(".lab-o"), inp = el.querySelector("input"), S = {};
    el.querySelectorAll(".seg").forEach(s => { S[s.dataset.k] = +s.querySelector('[aria-pressed="true"]').dataset.v; });
    const run = () => { if (inp) S.v = inp.value; el.querySelectorAll("[data-try]").forEach(b => b.classList.toggle("on", b.dataset.try === inp.value)); out.innerHTML = lab.run(S); window.SCENES.tie(out); };
    el.addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.try !== undefined) { inp.value = b.dataset.try; run(); }
      else if (b.dataset.v !== undefined) { const s = b.closest(".seg"); S[s.dataset.k] = +b.dataset.v; s.querySelectorAll("button").forEach(q => q.setAttribute("aria-pressed", String(q === b))); run(); }
    });
    if (inp) inp.addEventListener("input", run); run();
  }
  window.LABS = { html, wire, sh, cmd, kinds: Object.keys(KIND) };
})();
