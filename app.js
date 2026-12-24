/* app.js - Điều hướng, dựng trang, điều khiển camera toà thành, console.
   Dữ liệu: cve/index.js, ctf/index.js · Chữ giao diện: strings.js · Toà thành: fort.js
   Trang từng CVE: writeup.js · Sơ đồ tấn công: scenes.js · Mô phỏng: labs.js

   Không có con số nào viết cứng ở đây: số CVE, số góc thành, số cột biểu đồ, số dòng danh sách
   đều tính từ dữ liệu, nên thêm finding thì cả trang tự giãn theo.                    */
(function () {
  "use strict";
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const STR = window.STR, POST = window.POST, root = document.documentElement, main = $("#view");
  const still = matchMedia("(prefers-reduced-motion:reduce)").matches;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, ease = t => t * t * (3 - 2 * t);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const MQ = matchMedia("(max-width: 859px)"), phone = () => MQ.matches;   // cùng ngưỡng với styles.css
  // Điện thoại thấp (low, tiny): tên một dòng, bớt chữ. Chốt lúc mở trang và khi xoay máy, không theo từng lần thanh địa chỉ ẩn hiện, để chữ không nhảy khi cuộn
  let fitW = 0, fitH = 0;
  function fit() {
    const w = innerWidth, h = innerHeight; if (w === fitW && Math.abs(h - fitH) < 130) return;
    fitW = w; fitH = h; root.classList.toggle("low", w < 640 && h > w && h <= 880); root.classList.toggle("tiny", w < 860 && h > w && h < 600);
  }
  const MAIL = "vophuvinh15012007@gmail.com", GH = "https://github.com/fortress07", FB = "https://www.facebook.com/f0r7r355";
  const ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h15M12.500 5.500L19 12l-6.500 6.500"/></svg>';

  /* ── Ngôn ngữ ──────────────────────────────────────────────────────────── */
  let L = 0;                                                   // 0 = tiếng Việt, 1 = tiếng Anh
  try { L = localStorage.getItem("fortress-lang") === "en" ? 1 : 0; } catch (e) { }
  const t = v => { const x = typeof v === "string" && v in STR ? STR[v] : v; return Array.isArray(x) ? x[L] : x; };
  const day = d => { const [y, m, n] = d.split("-"); return L ? new Date(Date.UTC(+y, m - 1, +n)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : `${n}/${m}/${y}`; };

  /* ── Dữ liệu ───────────────────────────────────────────────────────────── */
  // Mức nghiêm trọng, phiên bản CVSS và loại finding suy ra từ điểm, vector và mã, nên không phải khai báo
  const F = window.FINDINGS.map(f => ({
    kind: /^CVE-/i.test(f.id) ? "cve" : "bounty", sev: f.score >= 9 ? "critical" : f.score >= 7 ? "high" : f.score >= 4 ? "moderate" : "low",
    ver: (/CVSS:([\d.]+)/.exec(f.vector) || [])[1] || "", name: f.id, sub: "", ...f
  })).sort((a, b) => b.date.localeCompare(a.date));
  const TOP = F.slice(0, 8), slot = i => i % TOP.length;       // những finding đang hiện trên toà thành
  const uniq = a => new Set(a).size;
  const bare = h => { const d = document.createElement("div"); d.innerHTML = h; return d.textContent; };   // bỏ thẻ, cho tiêu đề tab
  const kindTag = f => `<span class="tag tag-${f.kind}">${t("kind." + f.kind)}${f.reward ? " · " + f.reward : ""}</span>`;
  const label = f => f.kind === "cve" ? f.id : f.repo || f.pkg;
  const cvss = f => `CVSS ${f.ver}`;

  function chrome() {
    root.lang = L ? "en" : "vi"; document.title = pageTitle || t("meta.title"); $("#metaDesc").content = t("meta.desc");
    $$("[data-t]").forEach(e => { if (!main.contains(e)) e.innerHTML = t(e.dataset.t); });
    $$("[data-tl]").forEach(e => { e.setAttribute("aria-label", t(e.dataset.tl)); e.title = t(e.dataset.tl); });
    $$("#btnLang [data-l]").forEach(e => e.classList.toggle("on", +e.dataset.l === L));
    $("#conIn").setAttribute("aria-label", t("term.input"));
    showUpdated(); hoist(); seatKey = "";
  }

  /* ── Toà thành và đạo diễn camera ──────────────────────────────────────── */
  const Fort = window.Fort, canvas = $("#fort");
  // Góc thành quay ra trước ở trang tổng quan. Từ đó nhìn rõ nhất vết nứt của chính góc ấy và của góc liền trước nó,
  // nên chọn góc sao cho hai chỗ này là những finding đáng chú ý nhất: điểm cao, có tiền thưởng, Critical
  const heft = TOP.map(f => f.score + (f.reward ? 3 : 0) + (f.sev === "critical" ? 2 : 0)), nB = clamp(TOP.length, 5, 8), at = i => heft[(i + nB) % nB] || 0;
  const front = Array.from({ length: nB }, (_, i) => at(i) + at(i - 1) * .95 + at(i + 1) * .45).reduce((b, v, i, a) => v > a[b] + .01 ? i : b, 0);
  const gl = Fort.init(canvas, TOP, { front }), C = window.CONTESTS || [];
  const hoist = again => Fort.flags(C.map(c => ({ tier: c.prize, major: !!c.major, big: t("flag." + c.prize), name: t(c.flag || c.name) })), again);
  root.classList.toggle("no-gl", !gl);
  const star = (size, sw) => {
    const p = Fort.planPaths(Math.max(5, TOP.length), size);
    return `<path d="${p.glacis}" fill="none" stroke="currentColor" stroke-width="${sw * .6}" opacity=".45"/><path d="${p.wall}" fill="none" stroke="currentColor" stroke-width="${sw}"/><path d="${p.inner}" fill="currentColor" opacity=".28"/>` +
      p.breaches.map((b, i) => `<circle cx="${b[0].toFixed(1)}" cy="${b[1].toFixed(1)}" r="${sw * 1.4}" fill="var(--${TOP[i] ? TOP[i].sev : "low"})"/>`).join("");
  };
  $("#mark").innerHTML = star(16.5, 1.3); $("#mark").style.color = "var(--red)";
  if (!gl) $("#plan").innerHTML = `<svg viewBox="-520 -520 1040 1040" style="color:var(--red)">${star(500, 3)}</svg>`;

  const face = i => { if (!Fort.breachPos) return 0; const b = Fort.breachPos(i), a = Math.atan2(b.z, b.x), n = Math.atan2(b.nz, b.nx); let d = n - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * .62; };
  // Dời tâm ngắm sang ngang để vết nứt i nằm giữa khung
  const side = (i, k) => { if (!gl) return {}; const b = Fort.breachPos(i), a = face(i), c = Math.cos(a), s = Math.sin(a), d = b.x * c + b.z * s; return { tx: (b.x - d * c) * k, tz: (b.z - d * s) * k }; };
  const REST = { tx: 0, tz: 0, sx: 0, sy: 0, fov: .62, fade0: 5, fade1: 11, fs: .56, o: 1 };   // fs: cỡ cờ, chỉ lớn hẳn ở mục CTF
  const K = (Fort.R + 1.9) / 4.9;                              // thành càng nhiều góc càng rộng, camera lùi ra theo
  let act = Math.max(0, TOP.findIndex(f => f.sev === "critical")), route = "home", sleeping = false, lastO = -1;

  // Bố cục xếp dọc: dời khung hình để vết nứt đang chọn rơi vào khoảng trống giữa tiêu đề và các thẻ
  function aim(P) {
    const v = $(".map-v"), b = Fort.breachPos(act), c = Math.cos(P.el), s = Math.sin(P.el); if (!v) return;
    const d = (b.x - P.tx) * Math.cos(P.az) + (b.z - P.tz) * Math.sin(P.az), h = b.y - P.ty, y = (v.offsetTop + v.offsetHeight * .64) / canvas.clientHeight;
    P.sy = 1 - 2 * y - (h * c - d * s) / ((P.dist - d * c - h * s) * Math.tan(REST.fov / 2));
  }
  // Trang tổng quan khi xếp dọc: nâng hoặc hạ thành để các vết nứt phía trước nằm ngay trên khối chữ, máy cao thấp hay chữ dài ngắn đều đúng
  function rest(P) {
    const e = $(".hero-foot", main); if (!e) return;
    const c = Math.cos(P.el), s = Math.sin(P.el), H = canvas.clientHeight, room = e.offsetTop - $("#name").offsetHeight; let low = 9;
    TOP.forEach((_, i) => { const b = Fort.breachPos(i), d = (b.x - P.tx) * Math.cos(P.az) + (b.z - P.tz) * Math.sin(P.az), h = b.y - P.ty; if (d > 0) low = Math.min(low, (h * c - d * s) / ((P.dist - d * c - h * s) * Math.tan(P.fov / 2))); });
    if (low < 9) P.sy = 1 - 2 * (e.offsetTop - 34 - clamp((room - 230) * .22, 0, 70)) / H - low;
  }
  // Mỗi khu vực trên trang có một góc máy. o = độ rõ của toà thành.
  // Những khu vực kéo cờ lên. Các chỗ còn lại hạ cờ để không che vết nứt và chữ
  const wide = () => innerWidth >= 1280 && innerWidth / innerHeight >= 1.3;      // đủ rộng để chữ và cờ đứng cạnh nhau
  const flat = () => innerHeight <= 520 && innerWidth >= 560;                    // điện thoại xoay ngang, cùng ngưỡng với styles.css
  const FLY = { hero: [-.97, .97], flags: [-.97, .97], fold: 0, cta: [-.97, .97] }, SIDE_BY = { about: [-.04, .97], journey: [.05, .97] };
  // Giữ mọi lá cờ trong khoảng lo..hi của bề ngang: rộng quá thì lùi máy, lệch thì dịch sang
  function frame(P, [lo, hi]) {
    let s = Fort.flagSpan(P);
    for (let n = 0; n < 4; n++) { const k = (s[1] - s[0]) / (hi - lo); if (k <= 1) break; P.dist *= k; s = Fort.flagSpan(P); }
    P.sx = clamp(P.sx, lo - s[0], hi - s[1]);
  }
  function pose(k, i) {
    const a = innerWidth / innerHeight, tall = a < .8, mid = a >= .8 && a < 1.3, b = gl && i !== undefined ? Fort.breachPos(slot(i)) : null;
    const P = {
      hero: flat() ? { fs: .5, az: Fort.flagAngle(0) - .137, el: .36, dist: 11.4, ty: .55, sx: .5, sy: .04 } : tall ? { fs: .5, az: Fort.flagAngle(0) - .307, el: .44, dist: innerWidth < 640 ? 17.4 : 14.4, ty: .5, sy: innerWidth < 640 ? -.06 : .06, fade0: 1.1, fade1: 4.6 } : mid ? { fs: .5, az: Fort.flagAngle(0) - .137, el: .31, dist: 11.8, ty: .8, sy: -.02 } : { fs: .5, az: Fort.flagAngle(0) + .12, el: .25, dist: 8.7, ty: .95, sx: .06, sy: -.13 },
      map: Object.assign(phone() ? { az: face(act), el: .6, dist: innerWidth < 640 ? 16.4 : tall ? 15.5 : 17, ty: .1 } : { az: face(act), el: .62, dist: tall ? 22 : mid ? 16.5 : 13, ty: 0, sx: -.48, sy: .02 }, side(act, phone() ? .85 : .5)),
      flags: { fs: 1, az: Fort.flagAngle(0), el: tall ? .2 : mid ? .15 : .13, dist: 8.3, ty: tall ? 1.25 : mid ? 1.35 : 1.5, sx: .2, sy: tall ? .25 : mid ? .06 : -.12 },
      fold: { fs: 1, az: Fort.flagAngle(0), el: .5, dist: 13, ty: .4, sx: .1, sy: .3, o: .07 },
      about: phone() ? { az: face(act) + .7, el: 1.05, dist: 24, ty: 0, o: .16 } : { az: Fort.flagAngle(0) - .2, el: .3, dist: tall ? 19 : mid ? 14 : 12, ty: 1.1, sx: tall ? .2 : .42, sy: tall ? -.42 : -.04 },
      cta: { az: Fort.flagAngle(0) + 2.8, el: tall ? .2 : .13, dist: 10, ty: tall ? .9 : 1.15, sx: .1, sy: !tall ? .04 : fitH < 720 ? .42 : .24 },
      index: tall ? { az: 2, el: 1.18, dist: 21, ty: 0, sy: .5, o: .5 } : mid ? { az: 2, el: 1.14, dist: 18.5, ty: 0, sx: .58, sy: .5, o: .75 } : { az: 2, el: 1.12, dist: 13.5, ty: 0, sx: .56, sy: .28, o: .85 },
      far: { az: 2.6, el: 1.2, dist: 17, ty: 0, sx: .5, o: .07 },
      close: b ? { az: face(slot(i)), el: tall ? .30 : .26, dist: tall ? 7.2 : 4.7, tx: b.x * (tall ? .9 : .82), tz: b.z * (tall ? .9 : .82), ty: tall ? .15 : .3, sx: tall ? 0 : .42, sy: tall ? .34 : mid ? .16 : .02 } : {},
      journey: tall ? { az: 4.4, el: .5, dist: 20, sy: .5, o: .45 } : mid ? { az: 4.4, el: .5, dist: 17, ty: .6, sx: .5, sy: .42, o: .7 } : { az: Fort.flagAngle(0) + 2.8, el: .32, dist: 14.6, ty: .8, sx: .45, sy: .08, o: .75 },
      contact: tall ? { az: 5.4, el: .34, dist: 17, ty: .6, sy: -.42 } : { az: 5.4, el: .2, dist: 9.8, ty: 1, sx: .42, sy: -.2 }
    }[k];
    if (P.dist && k !== "close") P.dist *= K;
    if (k === "map" && gl && phone()) aim(P);
    const Q = Object.assign({}, REST, P), f = k === "hero" && flat() ? [.02, .97] : FLY[k] || wide() && SIDE_BY[k];
    // Điện thoại: khung 3D cao bằng màn hình lúc thanh địa chỉ đã ẩn. Đặt cảnh gọn trong phần nhìn thấy lúc mở trang, để chữ không đè lên vết nứt
    const v = gl && tall && k !== "hero" && k !== "map" ? clamp(fitH / canvas.clientHeight, .8, 1) : 1;
    if (v < 1) { Q.dist /= v; Q.sy = 1 - (1 - Q.sy) * v; }
    if (gl && f) frame(Q, f);
    if (gl && tall && k === "hero") rest(Q);
    return Q;
  }
  const ang = (a, b, k) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * k; };
  function direct(snap) {
    const y = scrollY, vh = innerHeight, secs = $$("[data-pose]", main);
    if (!secs.length) return;
    let cur = secs[0], nxt = null, k = 0;
    for (const s of secs) {
      const top = s.getBoundingClientRect().top;
      if (s === secs[0]) continue;
      const p = clamp((vh - top) / vh, 0, 1);
      if (p >= 1) { cur = s; nxt = null; k = 0; } else if (p > 0) { nxt = s; k = ease(p); break; } else break;
    }
    const g = e => pose(e.dataset.pose, e.dataset.i === undefined ? undefined : +e.dataset.i), A = g(cur), B = nxt ? g(nxt) : A, out = {};
    for (const q in A) out[q] = q === "az" ? ang(A.az, B.az, k) : lerp(A[q], B[q], k);
    const o = out.o; delete out.o;
    if (gl) {
      const sl = o < .09; if (sl !== sleeping) { sleeping = sl; Fort.sleep(sl); }
      if (!sl) Fort.pose(out, snap);
    }
    if (Math.abs(o - lastO) > .004) { lastO = o; (gl ? canvas : $("#plan")).style.opacity = gl ? o.toFixed(3) : (o * .5).toFixed(3); }
    const where = (nxt && k > .5 ? nxt : cur).dataset.pose;
    if (gl) Fort.hoist(where in FLY && !(where === "cta" && vh < 600) || where in SIDE_BY && wide());
    if (where !== direct.w) {
      direct.w = where; mark();
      Fort.focus(where === "map" ? act : where === "close" ? slot(+cur.dataset.i) : null);
      if (where !== "hero") setLead(-1);
    }
    // Nhãn tan đi ngay khi bắt đầu cuộn, để không đè lên chữ đang trôi lên. Tan hết thì tắt hẳn, không còn bấm trúng được
    const seen = where === "hero" ? clamp(1.1 - y / (vh * .17), 0, 1) : where === "map" && !phone() ? 1 : 0;
    pins.classList.toggle("off", !gl || seen < .03); pins.style.opacity = where === "hero" ? seen.toFixed(3) : "";
    if (route === "home") { const n = $("#name"); n.style.transform = still ? "" : `translate3d(0,${(y * .34).toFixed(1)}px,0)`; n.style.opacity = clamp(1 - y / (vh * .62), 0, 1).toFixed(3); }
  }

  /* ── Nhãn CVE trên thành ───────────────────────────────────────────────── */
  // Trang tổng quan: mỗi vết nứt một nhãn. Trang bản đồ: chỉ nhãn của vết nứt đang chọn.
  const pins = $("#pins");
  pins.innerHTML = TOP.map((f, i) => `<a class="pin sev-${f.sev} is-${f.kind}" href="#/${f.id}" data-i="${i}" tabindex="-1" aria-hidden="true"><i></i><span class="plq"><b>${f.score.toFixed(1)}</b><span><strong>${esc(label(f))}</strong><small>${f.kind === "cve" ? esc(f.pkg) : t("kind." + f.kind) + (f.reward ? " " + f.reward : "")}</small></span></span></a>`).join("");
  const pinEls = $$(".pin", pins), behind = (i, az) => { const b = Fort.breachPos(i); return Math.cos(Math.atan2(b.z, b.x) - az) < .12; };
  // Trên điện thoại, thanh địa chỉ ẩn hiện chỉ đổi chiều cao, thành và chữ vẫn đứng yên nên không xếp lại
  const seatOf = () => [innerWidth, phone() ? ($(".hero-foot", main) || {}).offsetTop : innerHeight, L].join();
  let seats = [], seatKey = "", lead = -1, leadAt = 0, held = -1;

  // Xếp chỗ cho nhãn: thử nhiều độ cao và nhiều vị trí dọc theo cọc, chọn chỗ không đè lên chữ, lên nhãn khác, và ít che cờ, che vết nứt nhất.
  // Thử ở mọi vị trí mà camera đung đưa tới, nên lúc chạy các nhãn không chạm nhau. Không còn chỗ thì ẩn nhãn đó.
  function seat() {
    const P = pose("hero"), W = canvas.clientWidth, sm = phone() || flat(), Z = sm ? 1 : parseFloat(getComputedStyle(pins).fontSize) / 16, m = sm ? 8 : 18, gap = sm ? 5 : 9 * Z, V = [[0, 0], [-.12, 0], [.12, 0], [0, .05], [0, -.05]].map(([a, e]) => Fort.view(P, a, e));
    const box = (e, d) => { const r = e.getBoundingClientRect(); return [r.left - d, r.top + scrollY - d, r.right + d, r.bottom + scrollY + d]; };
    const text = $$(".hero .who, .hero .desc, .hero .cta, .hero-r > *", main).filter(e => e.offsetWidth).map(e => box(e, sm ? 6 : 14)), bar = $("#bar").offsetHeight + 4;
    const name = $$("#name .ln").map(e => { const r = box(e, 0); return [r[0], r[1], r[2], r[3] - (r[3] - r[1]) * .1]; });
    const both = (a, b, d) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0]) + d) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]) + d);
    const flags = V.map(v => v.flags()), fire = V.map(v => TOP.map((_, i) => { const b = Fort.breachPos(i), [x, y] = v(b.x, b.y, b.z), r = sm ? 16 : 40 * Z; return behind(i, P.az) ? [0, 0, 0, 0] : [x - r, y - r, x + r, y + r]; }));
    const mid = V[0](0, 0, 0)[0], ids = TOP.map((_, i) => i);
    // Mọi chỗ được phép của từng nhãn, chỗ tốt đứng trước
    const spots = ids.map(i => {
      const e = pinEls[i], b = Fort.breachPos(i), back = behind(i, P.az), A = V.map(v => v(b.x, b.y + (back ? .22 : .16), b.z)), away = A[0][0] < mid ? 1 : 0, L = []; e.classList.toggle("bk", back);
      const pn = $(".plq", e), w = pn.offsetWidth, h = pn.offsetHeight;
      // k: phần của tấm biển nằm bên trái cọc. Nhỏ hơn 0 hay lớn hơn 1 thì biển rời hẳn sang một bên và cọc nghiêng theo, dành cho vết nứt sát mép màn hình
      for (const s of (sm ? [14, 20, 27, 35, 45, 57, 71, 87, 105, 125, 147, 170] : [44, 56, 70, 92, 116, 142, 170, 200]).map(n => n * Z)) for (let k = sm ? -.25 : 0; k <= (sm ? 1.25 : 1); k += sm ? .0625 : .125) {
        const o = Math.round((2 - w) * k) - 1, lean = o > 0 ? o + 9 : o < -w ? o + w - 9 : 0, B = A.map(([x, y]) => [x + o, y - s - h, x + o + w, y - s]);
        if (B.some(r => r[0] < m || r[2] > W - m || r[1] < bar || text.some(q => both(r, q, 0)))) continue;
        let c = Math.abs(s / Z - (sm ? (back ? 45 : 27) : back ? 92 : 70)) * .12 + Math.abs(k - away) * 4 + Math.abs(lean) * .5;
        B.forEach((r, v) => { flags[v].forEach(q => { c += both(r, q, 0) * .032; }); fire[v].forEach((q, n) => { if (n !== i) c += both(r, q, 0) * .01; }); name.forEach(q => { c += both(r, q, 0) * .01; }); });
        L.push({ i, s, o, lean, B, c, U: [0, 1, 2, 3].map(n => Math[n < 2 ? "min" : "max"](...B.map(r => r[n]))) });
      }
      return L.sort((a, b) => a.c - b.c);
    });
    // Tìm cách xếp cả bộ sao cho hiện đủ nhãn và ít che nhất: thử từng chỗ của từng nhãn, bỏ nhánh nào chắc chắn thua cách đang giữ.
    // Đổi thứ tự nhãn vài lần, mỗi lần chỉ thử một số bước, để máy yếu cũng xong ngay
    const miss = i => 4000 + heft[i] * 200, clash = (a, b) => both(a.U, b.U, gap) && a.B.some((r, v) => both(r, b.B[v], gap)), order = ids.slice().sort((a, b) => spots[a].length - spots[b].length);
    let seed = 7, low = Infinity, best = []; const rnd = n => (seed = seed * 48271 % 2147483647) % n;
    for (let n = 0; n < 40; n++) {
      const got = [], rem = []; let sum = 0, left = 1500; for (let k = order.length; k--;) rem[k] = sum += spots[order[k]].length ? spots[order[k]][0].c : miss(order[k]);
      (function place(k, c) {
        if (k === order.length) { if (c < low) { low = c; best = got.slice(); } return; }
        const i = order[k], after = rem[k + 1] || 0;
        for (const q of spots[i]) {
          if (c + q.c + after >= low || left-- < 0) break;
          if (!got.some(g => clash(g, q))) { got.push(q); place(k + 1, c + q.c); got.pop(); }
        }
        if (c + miss(i) + after < low) place(k + 1, c + miss(i));
      })(0, 0);
      for (let a = order.length - 1; a > 0; a--) { const b = rnd(a + 1); [order[a], order[b]] = [order[b], order[a]]; }
    }
    seats = []; best.forEach(q => { seats[q.i] = q; const st = pinEls[q.i].style; st.setProperty("--s", q.s + "px"); st.setProperty("--o", q.o + "px"); st.setProperty("--h", Math.hypot(q.s, q.lean).toFixed(1) + "px"); st.setProperty("--a", Math.atan2(q.lean, q.s).toFixed(3) + "rad"); });
  }
  // Lần lượt nhấn từng vết nứt: lửa bùng lên, nhãn sáng viền
  function setLead(i) { if (i === lead) return; lead = i; pinEls.forEach((e, k) => e.classList.toggle("on", k === i)); Fort.spot(i); }
  pins.addEventListener("pointerover", e => { const p = e.target.closest(".pin"); if (p && e.pointerType === "mouse" && direct.w === "hero") { held = +p.dataset.i; setLead(held); } });
  pins.addEventListener("pointerout", () => { held = -1; leadAt = performance.now(); });
  if (gl) Fort.onFrame = now => {
    if (pins.classList.contains("off")) return;
    const map = direct.w === "map"; pins.classList.toggle("one", map);
    if (!map) {
      if (!seatKey) { seat(); seatKey = seatOf(); }
      if (!still && held < 0 && now - leadAt > 2800) { const A = seats.map((q, i) => q && Fort.project(i, 0).on > .5 ? [q.B[0][0], i] : null).filter(Boolean).sort((a, b) => a[0] - b[0]); if (A.length === seats.filter(Boolean).length && A.length) { leadAt = now; setLead(A[(A.findIndex(a => a[1] === lead) + 1) % A.length][1]); } }
    }
    pinEls.forEach((e, i) => {
      const p = Fort.project(i, map ? .34 : e.classList.contains("bk") ? .22 : .16), show = p && p.on > .1 && (map ? i === act : !!seats[i]);
      e.classList.toggle("in", !!show);
      if (p) e.style.transform = `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0)`;
    });
  };

  /* ── Các mảnh giao diện dùng chung ─────────────────────────────────────── */
  const sevTag = f => `<span class="sv sev-${f.sev}">${t("sev." + f.sev)}</span>`;
  const STATS = [["findings", F.length], ["cves", F.filter(f => f.kind === "cve").length], ["projects", uniq(F.map(f => f.repo || f.pkg))], ["cwes", uniq(F.flatMap(f => Object.keys(f.cwe)))], ["bounty", F.filter(f => f.reward).length], ["ctf", C.length]].filter(s => s[1]);
  let pageTitle = "";

  /* ── Trang chủ ─────────────────────────────────────────────────────────── */
  const home = () => `
<section class="hero" data-pose="hero">
  <h1 class="sr">Võ Phú Vinh (Fortress) - Security Researcher</h1>
  <div class="hero-foot">
    <div>
      <p class="who"><span class="at"><b>fortress</b>@hcmute:</span>~$ <span id="typed"></span><span class="caret"></span></p>
      <p class="desc">${t("hero.desc")}</p>
      <div class="cta"><a class="btn btn-p" href="#cve">${t("hero.btn1")}${ARROW}</a><a class="btn btn-s" href="#/contact">${t("hero.btn2")}</a></div>
    </div>
    <div class="hero-r"><p>${t("hero.hint")}</p><div class="soc"><a href="${GH}" target="_blank" rel="noopener">GitHub</a><a href="${FB}" target="_blank" rel="noopener">Facebook</a></div></div>
  </div>
</section>
<section class="map" id="cve" data-pose="map">
  <div class="map-h"><h2 class="h-lg">${t("map.h2")}</h2><p class="lead">${t("map.sub")}${F.length > TOP.length ? " " + t("map.newest") : ""}</p></div>
  <div class="map-v"></div>
  <div class="map-t">
    <div class="seg" role="group" aria-label="${t("map.state")}"><button type="button" data-patch="0" aria-pressed="${!Fort.isPatched()}">${t("map.before")}</button><button type="button" class="ok" data-patch="1" aria-pressed="${Fort.isPatched()}">${t("map.after")}</button></div>
  </div>
  <div class="map-l"><ul aria-label="${t("map.list")}">${TOP.map((f, i) => `
    <li class="row sev-${f.sev}${i === act ? " on" : ""}" data-i="${i}"><a href="#/${f.id}">
      <span class="sc"><b>${f.score.toFixed(1)}</b></span>
      <span class="bd"><span class="ti">${t(f.title)}</span><span class="id"><span class="sv">${t("sev." + f.sev)}</span><span>${esc(label(f))}</span>${f.kind !== "cve" ? `<span class="kd">${t("kind." + f.kind)}${f.reward ? " · " + f.reward : ""}</span>` : ""}</span>
        <span class="tz"><span><span>${t(f.teaser)}<br><span class="go">${t("map.read")}${ARROW}</span></span></span></span></span>
      <time datetime="${f.date}">${day(f.date)}</time></a></li>`).join("")}${F.length > TOP.length ? `<li class="more"><a href="#/writeup">${t("map.all")} ${F.length}${ARROW}</a></li>` : ""}</ul></div>
  <dl class="stats">${STATS.map(([k, n]) => `<div><dt>${t("stat." + k)}</dt><dd data-n="${n}">${n}</dd></div>`).join("")}</dl>
</section>
${C.length ? flagsHTML() : ""}
<section class="about" data-pose="about">
  <div class="txt rv"><h2 class="h-lg">${t("about.h2")}</h2><p>${t("about.p1")}</p><p>${t("about.p2")}</p>
    <dl class="facts"><div><dt>${t("fact.edu")}</dt><dd>${t("fact.edu.v")}</dd></div><div><dt>${t("fact.gpa")}</dt><dd>${t("fact.gpa.v")}</dd></div><div><dt>${t("fact.focus")}</dt><dd>${t("fact.focus.v")}</dd></div><div><dt>${t("fact.email")}</dt><dd><a href="mailto:${MAIL}">${MAIL}</a></dd></div></dl></div>
</section>
<section class="end" data-pose="cta"><h2 class="h-lg rv">${t("cta.h2")}</h2><p class="lead rv" style="--d:1">${t("cta.p")}</p><a class="btn btn-p rv" style="--d:2" href="#/writeup">${t("cta.btn")}${ARROW}</a></section>`;

  function setActive(i, scroll) {
    if (i === act && !scroll) return;
    act = i; $$(".map .row").forEach(r => r.classList.toggle("on", +r.dataset.i === i));
    if (direct.w === "map") Fort.focus(i);
    direct();
    if (scroll && phone()) { const ul = $(".map-l ul"), r = $(`.map .row[data-i="${i}"]`); if (ul && r) ul.scrollTo({ left: r.offsetLeft - (ul.clientWidth - r.offsetWidth) / 2, behavior: scroll === 1 ? "instant" : "smooth" }); }
  }
  function wireHome() {
    typeRoles(); countUp(); if (C.length) wireFlags();
    $$(".map .row").forEach(r => { const go = () => { if (!phone()) setActive(+r.dataset.i); }; r.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") go(); }); r.addEventListener("focusin", go); });
    const ul = $(".map-l ul"); let tk = 0;
    ul.addEventListener("scroll", () => { if (tk || !phone()) return; tk = requestAnimationFrame(() => { tk = 0; const c = ul.scrollLeft + ul.clientWidth / 2; let b = null, bd = 1e9; $$(".row", ul).forEach(r => { const d = Math.abs(r.offsetLeft + r.offsetWidth / 2 - c); if (d < bd) { bd = d; b = r; } }); if (b) setActive(+b.dataset.i); }); }, { passive: true });
    if (phone()) setActive(act, 1);
    $$("[data-patch]").forEach(b => b.addEventListener("click", () => setPatch(b.dataset.patch === "1")));
  }
  function setPatch(on) { Fort.patch(on); $$("[data-patch]").forEach(b => b.setAttribute("aria-pressed", String((b.dataset.patch === "1") === on))); }

  let typeT = 0;
  function typeRoles() {
    clearTimeout(typeT); const el = $("#typed"), R = t("roles"); if (!el) return; if (still) { el.textContent = R[0]; return; }
    let r = 0, n = 0, back = false;
    (function step() {
      if (!el.isConnected) return; const w = R[r]; n += back ? -1 : 1; el.textContent = w.slice(0, n);
      let d = back ? 26 : 52; if (!back && n === w.length) { back = true; d = 1900; } else if (back && n === 0) { back = false; r = (r + 1) % R.length; d = 320; }
      typeT = setTimeout(step, d);
    })();
  }
  function countUp() {
    const box = $(".stats"); if (still || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(es => { if (!es.some(e => e.isIntersecting)) return; io.disconnect(); const t0 = performance.now(); (function f(now) { const k = clamp((now - t0) / 900, 0, 1); $$("dd", box).forEach(d => { d.textContent = Math.round(d.dataset.n * (1 - Math.pow(1 - k, 3))); }); if (k < 1) requestAnimationFrame(f); })(t0); }, { threshold: .3 });
    io.observe(box); offs.push(() => io.disconnect());
  }

  /* ── Cờ trên thành: mỗi cuộc thi một băng cờ ───────────────────────────── */
  const BN = 6, ico = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const SIDE = { attack: ico('<path d="M4 20l5-5M6.500 12.500l5 5M9.500 14.500L20 4M14 4h6v6"/>'), defense: ico('<path d="M12 3l8 2.800V12c0 4.600-3.400 7.600-8 9-4.600-1.400-8-4.400-8-9V5.800z"/><path d="M8.500 12l2.500 2.500 4.500-5"/>') };
  const FLAG = ico('<path d="M6 21V4M6 5h12l-3 3.700 3 3.800H6"/>');
  const meta = r => [r.format && t("fmt." + r.format), r.where && t(r.where), r.date && day(r.date)].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join("");
  // Quy mô cuộc thi: mỗi chấm một đội. Các chấm vàng ở đầu là những đội vào vòng cuối, xếp theo thứ hạng, chấm trắng là đội mình
  function crowd(c) {
    const [all, top, us] = c.crowd, n = Math.ceil(Math.sqrt(all * (phone() ? 4.6 : 7.6))), at = k => [k % n * 10 + 5, Math.floor(k / n) * 10 + 5], run = (a, b) => { let d = ""; for (let k = a; k < b; k++) d += `M${at(k).join(" ")}h.01`; return d; }, [x, y] = at(us - 1);
    const A = c.rounds[0], Z = c.rounds[c.rounds.length - 1], say = (k, r) => esc(t(k).replace("{}", t(r.name).toLowerCase()));
    return `<div class="fg-q"><div class="fg-qw" style="max-width:${n * 16}px"><svg viewBox="0 0 ${n * 10} ${Math.ceil(all / n) * 10}" aria-hidden="true"><path d="${run(top, all)}"/><path class="q1" d="${run(0, top)}"/><circle class="q2" cx="${x}" cy="${y}" r="5"/></svg></div>
          <ul><li><b>${all}</b><span>${say("ctf.q.all", A)}</span></li><li class="q1"><b>${top}</b><span>${say("ctf.q.top", Z)}${c.group ? ` ${esc(t(c.group))}` : ""}</span></li><li class="q2"><b>Top ${us}</b><span>${esc(c.team)}</span></li></ul><p>${t("ctf.q.dot")}</p></div>`;
  }
  const banner = (c, i) => `
    <article class="fg tier-${c.prize}${c.major ? " is-major" : ""}${c.major && !i ? " is-lead" : ""}" id="${c.id}" style="--i:${i % 3}"><i class="fg-rod"></i><div class="fg-win"><div class="fg-cloth"><div class="fg-in">
      ${(c.photos || []).length ? `<div class="fg-ph"><a class="fg-shot" href="ctf/${c.photos[0][0]}" target="_blank" rel="noopener" data-shot="0" aria-haspopup="dialog"><img src="ctf/${c.photos[0][0]}" alt="${esc(t(c.photos[0][1]))}" loading="lazy" decoding="async"${c.photos[0][2] ? ` style="object-position:${c.photos[0][2]}"` : ""}></a>${c.photos.length > 1 ? `<span class="fg-more">${c.photos.slice(1, 4).map((p, k) => `<a href="ctf/${p[0]}" target="_blank" rel="noopener" data-shot="${k + 1}" aria-haspopup="dialog"><img src="ctf/${p[0]}" alt="${esc(t(p[1]))}" loading="lazy" decoding="async"></a>`).join("")}</span>` : ""}</div>` : ""}
      <div class="fg-b"><h3><span class="fg-pz">${c.major ? esc(t(c.name)) : t("prize." + c.prize)}</span>${c.major ? `<span class="fg-n">${t("prize." + c.prize)}</span>` : ""}${(c.extra || []).map(x => `<span class="fg-ex">${ico('<path d="M12 3.500l2.600 5.400 5.900.800-4.300 4.100 1 5.900-5.200-2.800-5.200 2.800 1-5.900L3.500 9.700l5.900-.800z"/>')}${esc(t(x))}</span>`).join("")}${c.major ? "" : `<span class="fg-n">${esc(t(c.name))}</span>`}</h3>
        ${c.full ? `<p class="fg-f">${esc(t(c.full))}</p>` : ""}
        <p class="fg-t"><span>${t("ctf.team")}</span><b>${esc(c.team)}</b>${c.group ? `<em>${esc(t(c.group))}</em>` : ""}</p>
        ${c.crowd ? crowd(c) : ""}
        <ol class="fg-r">${c.rounds.map(r => `<li class="is-${r.side}"><p class="fg-rh"><span>${esc(t(r.name))}</span>${r.result ? `<b>${esc(t(r.result))}</b>` : ""}</p><p class="fg-ro">${SIDE[r.side] || ""}${esc(t(r.role))}</p><p class="fg-m">${meta(r)}</p></li>`).join("")}</ol>
        ${c.note ? `<p class="fg-note">${esc(t(c.note))}</p>` : ""}
        ${(c.links || []).length ? `<p class="fg-src"><span>${t("ctf.src")}</span><span>${c.links.map(([n, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t(n))}</a>`).join("")}</span></p>` : ""}
      </div></div></div><i class="fg-roll"></i></div></article>`;
  // Nhiều giải thì trang chủ hiện trước vài băng cờ, bấm nút hoặc mở thẳng địa chỉ của giải thì hiện hết
  let fgAll = false, fgSee = null;
  function allFlags() {
    const p = $(".fgs-all"), box = $(".fgs"); fgAll = true; if (!p) return;
    box.insertAdjacentHTML("beforeend", C.slice(BN).map((c, i) => banner(c, i + BN)).join("")); p.remove(); $$(".fg:not(.in)", box).forEach(fgSee);
  }
  const flagsHTML = () => `
<section class="flags" id="ctf" data-pose="flags">
  <div class="flags-h"><h2 class="h-lg">${t("ctf.h2")}</h2><p class="lead">${t("ctf.sub")}</p></div>
  <div class="fgs${C.length > 2 && C[0].major ? " fgs-pod" : ""}" data-pose="fold">${(fgAll ? C : C.slice(0, BN)).map(banner).join("")}</div>
  ${!fgAll && C.length > BN ? `<p class="fgs-all"><button type="button" class="btn btn-s">${t("ctf.all")} (${C.length - BN})</button></p>` : ""}
  ${formats()}
</section>`;

  // Hai thể thức thi, vẽ thành hình. Chỉ hiện thể thức nào có trong danh sách cuộc thi.
  const CATS = [["web", "Web"], ["pwn", "Pwnable"], ["reverse", "Reverse"], ["crypto", "Crypto"], ["forensic", "Forensic"], ["ai", "AI/IoT"]];
  function formats() {
    const of = k => C.flatMap(c => c.rounds.filter(r => r.format === k).map(r => ({ c, r })));
    const fig = (k, art) => { const A = of(k); return A.length ? `<figure class="fmt fmt-${k} rv">${art(A)}<figcaption><h3>${t("fmt." + k)}</h3><p>${t(`fmt.${k}.p`)}</p><ul aria-label="${t("fmt.mine")}">${A.map(({ c, r }) => `<li class="is-${r.side}">${SIDE[r.side] || ""}<span><b>${esc(t(r.role))}</b><small>${esc(t(c.name))}, ${esc(t(r.name)).toLowerCase()}</small></span></li>`).join("")}</ul></figcaption></figure>` : ""; };
    const body = fig("jeopardy", board) + fig("ad", duel);
    return body ? `<div class="fmts"><div class="fmts-g">${body}</div><p class="fmts-n">${t("fmt.note")}</p></div>` : "";
  }
  function board(A) {
    const mine = new Set(A.map(x => x.r.cat)), order = [7, 2, 14, 10, 19, 5, 22, 0, 12, 17, 4, 9];
    return `<div class="jb" aria-hidden="true">${CATS.map(([k, n], i) => `<div class="jc${mine.has(k) ? " on" : ""}"><b>${n}</b>${[100, 200, 300, 400].map((p, j) => { const o = mine.has(k) ? j * 3 + 1 : order.indexOf(i * 4 + j); return `<i${o >= 0 ? ` data-k="${o}"${still ? ' class="lit"' : ""}` : ""}><span>${p}</span>${o >= 0 ? FLAG : ""}</i>`; }).join("")}</div>`).join("")}</div>`;
  }
  function duel() {
    const P = Fort.planPaths(Math.max(5, TOP.length), 88), Q = Fort.planPaths(5, 46), U = [142, 196], foes = [[400, 62], [462, 196], [400, 330]], T = 7.2;
    const fort = ([x, y], p, k) => `<g class="${k}" transform="translate(${x} ${y})"><path class="gl" d="${p.glacis}"/><path class="wl" d="${p.wall}"/><path class="in" d="${p.inner}"/></g>`;
    const at = (a, b, r) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]); return [a[0] + (b[0] - a[0]) / d * r, a[1] + (b[1] - a[1]) / d * r].map(n => +n.toFixed(1)); };
    const seq = (path, a, b, shape) => { const x = (a / T).toFixed(3), y = (b / T).toFixed(3); return still ? "" : `<g opacity="0">${shape}<animateMotion path="${path}" dur="${T}s" repeatCount="indefinite" rotate="${shape === PEN ? 0 : "auto"}" calcMode="linear" keyPoints="0;0;1;1" keyTimes="0;${x};${y};1"/><animate attributeName="opacity" dur="${T}s" repeatCount="indefinite" calcMode="discrete" values="0;1;0" keyTimes="0;${x};${y}"/></g>`; };
    const pop = ([x, y], b, k) => { const a = (b / T).toFixed(3), e = (Math.min(b + .7, T - .01) / T).toFixed(3); return still ? "" : `<circle class="${k}" cx="${x}" cy="${y}" r="0" opacity="0"><animate attributeName="r" dur="${T}s" repeatCount="indefinite" values="3;3;24;24" keyTimes="0;${a};${e};1"/><animate attributeName="opacity" dur="${T}s" repeatCount="indefinite" values="0;0;1;0;0" keyTimes="0;${a};${(+a + .004).toFixed(3)};${e};1"/></circle>`; };
    const DART = '<path class="dart" d="M-13 -5.500L8 0L-13 5.500L-8.500 0Z"/>', PEN = '<path class="pen" d="M-7 11V-12M-7 -11H11L6.500 -5L11 1H-7"/>', arc = a => [U[0] + 124 * Math.cos(a), U[1] + 124 * Math.sin(a)].map(n => n.toFixed(1)).join(" ");
    const fix = (x, y, r, shape) => `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${r.toFixed(0)})">${shape}</g>`, deg = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
    let g = foes.map(f => { const [a, b] = [at(f, U, 54), at(U, f, 128)]; return `<path class="ln" d="M${a}L${b}"/>`; }).join("");
    const shots = foes.map((f, i) => { const a = at(f, U, 54), b = at(U, f, 128), s = .2 + i * .95; if (still) return fix(lerp(a[0], b[0], .62), lerp(a[1], b[1], .62), deg(a, b), DART) + `<circle class="stop" cx="${b[0]}" cy="${b[1]}" r="13"/>`; return seq(`M${a}L${b}`, s, s + .95, DART) + pop(b, s + .95, "stop"); }).join("");
    const mine = [[0, 3.3], [2, 4.3]].map(([i, s]) => { const f = foes[i], n = i ? 1 : -1, a = at([U[0], U[1] + n * 34], [f[0] - 40, f[1]], 84), b = at(f, a, 50), mid = [(a[0] + b[0]) / 2 - 26, (a[1] + b[1]) / 2 + n * 34], p = `M${a}Q${mid} ${b}`, r = `M${b}Q${mid} ${a}`; g += `<path class="ln out" d="${p}"/>`; if (still) return fix(a[0] / 4 + mid[0] / 2 + b[0] / 4, a[1] / 4 + mid[1] / 2 + b[1] / 4, i ? 0 : deg(a, b), i ? PEN : DART); return seq(p, s, s + .85, DART) + pop(b, s + .85, "hit") + seq(r, s + .95, s + 2.1, PEN); }).join("");
    return `<svg class="duel" viewBox="0 0 520 392" aria-hidden="true">${g}${fort(U, P, "us")}${foes.map(f => fort(f, Q, "foe")).join("")}<path class="waf" d="M${arc(-.86)}A124 124 0 0 1 ${arc(.86)}"/>${shots}${mine}
      <text x="${U[0]}" y="${U[1] + 5}" class="us-t">${t("fmt.us")}</text><text x="${U[0] + 64}" y="${U[1] + 126}" class="waf-t">WAF</text><text x="512" y="${foes[1][1] + 74}" class="foe-t">${t("fmt.them")}</text></svg>`;
  }
  // Bảng Jeopardy: cứ nửa giây một ô được giải, đầy bảng thì dừng một lúc rồi chơi lại
  function play(box) {
    const A = $$("[data-k]", box).sort((a, b) => a.dataset.k - b.dataset.k); let n = 0, id = 0;
    const step = () => { if (n < A.length) A[n].classList.add("lit"); else if (n > A.length + 6) { A.forEach(e => e.classList.remove("lit")); n = -3; } n++; };
    return on => { clearInterval(id); if (on) { step(); id = setInterval(step, 520); } };
  }
  function wireFlags() {
    const more = $(".fgs-all button"); if (more) more.addEventListener("click", () => { allFlags(); const e = $$(".fg")[BN]; e.tabIndex = -1; e.focus({ preventScroll: true }); });
    const io = still || !window.IntersectionObserver ? null : new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: .12 });
    fgSee = e => io ? io.observe(e) : e.classList.add("in"); $$(".fg", main).forEach(fgSee);
    if (!window.IntersectionObserver) return;
    const jb = $(".jb", main), duel = $(".duel", main), roll = jb && !still ? play(jb) : () => { };
    const run = new IntersectionObserver(es => es.forEach(({ target: e, isIntersecting: on }) => { if (e === jb) roll(on); else on ? e.unpauseAnimations() : e.pauseAnimations(); }));
    [jb, duel].forEach(e => e && run.observe(e)); offs.push(() => { if (io) io.disconnect(); run.disconnect(); roll(false); });
  }

  /* ── Trình xem ảnh ─────────────────────────────────────────────────────── */
  let vw = null, set = [], cur = 0;
  function show(i) { cur = (i + set.length) % set.length; const [f, cap] = set[cur], m = $("img", vw); m.src = "ctf/" + f; m.alt = t(cap); $("figcaption", vw).innerHTML = `<span>${esc(t(cap))}</span>${set.length > 1 ? `<small>${cur + 1}/${set.length}</small>` : ""}`; }
  function openShot(a) {
    if (!window.HTMLDialogElement) return false;
    if (!vw) {
      vw = document.createElement("dialog"); vw.className = "vw"; document.body.append(vw);
      vw.addEventListener("click", e => { const b = e.target.closest("button"); if (b && b.dataset.go) show(cur + +b.dataset.go); else if (!e.target.closest("img, figcaption")) vw.close(); });
      vw.addEventListener("keydown", e => { if (set.length > 1 && (e.key === "ArrowLeft" || e.key === "ArrowRight")) { e.preventDefault(); show(cur + (e.key === "ArrowLeft" ? -1 : 1)); } });
      vw.addEventListener("wheel", e => { if (!e.ctrlKey) e.preventDefault(); }, { passive: false }); vw.addEventListener("touchmove", e => { if (e.touches.length === 1 && (!window.visualViewport || visualViewport.scale < 1.05)) e.preventDefault(); }, { passive: false });
      let x0 = 0; vw.addEventListener("touchstart", e => { x0 = e.touches[0].clientX; }, { passive: true }); vw.addEventListener("touchend", e => { const d = e.changedTouches[0].clientX - x0; if (set.length > 1 && Math.abs(d) > 46) { vw.dataset.sw = "1"; setTimeout(() => { delete vw.dataset.sw; }, 80); show(cur + (d < 0 ? 1 : -1)); } }, { passive: true });
      vw.addEventListener("click", e => { if (vw.dataset.sw) e.stopImmediatePropagation(); }, true);
    }
    set = C.find(c => c.id === a.closest(".fg").id).photos; vw.setAttribute("aria-label", t("ctf.gallery")); vw.classList.toggle("solo", set.length < 2);
    vw.innerHTML = `<figure><img alt=""><figcaption aria-live="polite"></figcaption></figure><button type="button" class="vw-x" aria-label="${t("ctf.close")}">×</button><button type="button" class="vw-p" data-go="-1" aria-label="${t("ctf.prev")}">${ARROW}</button><button type="button" class="vw-n" data-go="1" aria-label="${t("ctf.next")}">${ARROW}</button>`;
    const th = $("img", a), go = () => { show(+a.dataset.shot); vw.showModal(); };
    // Ảnh nhỏ phóng thẳng thành ảnh lớn nếu trình duyệt hỗ trợ
    if (still || !document.startViewTransition) { go(); return true; }
    root.classList.add("vt-shot"); th.style.viewTransitionName = "shot";
    const v = document.startViewTransition(async () => { th.style.viewTransitionName = ""; go(); const m = $("img", vw); m.style.viewTransitionName = "shot"; try { await Promise.race([m.decode(), new Promise(r => setTimeout(r, 400))]); } catch (e) { } });
    v.finished.finally(() => { root.classList.remove("vt-shot"); const m = $("img", vw); if (m) m.style.viewTransitionName = ""; }); return true;
  }

  /* ── Danh sách writeup ─────────────────────────────────────────────────── */
  // Bộ lọc nào không có finding nào thì không hiện nút. Ít finding thì không cần ô tìm kiếm.
  const PICK = { all: () => true, critical: f => f.sev === "critical", high: f => f.sev === "high", moderate: f => f.sev === "moderate", low: f => f.sev === "low", bounty: f => f.kind === "bounty" };
  const fold = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();
  const HAY = new Map(F.map(f => [f, fold([f.id, f.name, f.pkg, f.repo, f.date, f.sev, f.title, f.sub, Object.entries(f.cwe).map(([n, s]) => `cwe-${n} ${s}`)].flat(3).join(" ").replace(/<[^>]*>/g, ""))]));
  const BIG = 6, MORE = 30, view = { f: "all", q: "", by: "date", n: MORE };
  const index = () => `
<section class="page" data-pose="index"><h1 class="h-xl">${t("wu.h1")}</h1><p class="lead">${t("wu.sub")}</p>
  <div class="shade">
  <section class="wall"><h2>${t("wall.h2")}</h2><p class="lead">${t("wall.sub")}</p><div class="wall-g" id="wall"></div></section>
  <section class="wl" data-pose="far">
    <div class="tb"><div class="chips" role="group" aria-label="${t("filter.aria")}">${Object.keys(PICK).filter(k => F.some(PICK[k])).map(k => `<button type="button" data-f="${k}" class="sev-${k}">${k === "all" || k === "bounty" ? "" : "<i></i>"}${t(STR["sev." + k] ? "sev." + k : "filter." + k)} <small>${F.filter(PICK[k]).length}</small></button>`).join("")}</div>
      ${F.length > 8 ? `<div class="tb-r"><input type="search" id="find" placeholder="${t("list.find")}" aria-label="${t("list.find")}" value="${esc(view.q)}" autocomplete="off" spellcheck="false"><div class="seg" role="group" aria-label="${t("list.sort")}"><button type="button" data-by="date">${t("list.date")}</button><button type="button" data-by="score">${t("list.score")}</button></div></div>` : ""}</div>
    <div id="list" aria-live="polite"></div>
  </section></div></section>`;

  // Bức tường: mỗi finding một viên gạch, xếp theo thời gian. Tự gom theo tháng, quý, năm sao cho vừa bề ngang.
  let wallCols = 0;
  const colsFit = () => innerWidth < 640 ? 6 : innerWidth < 1080 ? 9 : 14;
  function wall() {
    const box = $("#wall"); if (!box) return; wallCols = colsFit();
    const at = f => +f.date.slice(0, 4) * 12 + +f.date.slice(5, 7) - 1, lo = at(F[F.length - 1]), hi = at(F[0]);
    const step = [1, 3, 12, 24, 60].find(s => Math.floor(hi / s) - Math.floor(lo / s) < wallCols) || 120, k0 = Math.floor(lo / step), cols = Array.from({ length: Math.floor(hi / step) - k0 + 1 }, () => []);
    F.forEach(f => cols[Math.floor(at(f) / step) - k0].push(f));
    const tag = i => { const m = (k0 + i) * step, y = Math.floor(m / 12), q = m % 12; return step === 1 ? (L ? new Date(Date.UTC(y, q, 1)).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }) : `${q + 1}/${y}`) : step === 3 ? `${L ? "Q" : "Quý "}${q / 3 + 1}/${y}` : step === 12 ? y : `${y}-${y + step / 12 - 1}`; };
    const h = clamp(Math.floor(260 / Math.max(...cols.map(c => c.length))), 10, 46); let n = 0;
    box.style.setProperty("--h", h + "px"); box.style.setProperty("--s", Math.min(70, 1100 / F.length).toFixed(1) + "ms"); box.classList.toggle("tiny", h < 20);
    box.innerHTML = cols.map((c, i) => `<div class="wall-c"><div>${c.slice().reverse().map(f => `<a class="brk sev-${f.sev}" href="#/${f.id}" data-i="${F.indexOf(f)}" style="--n:${n++}" aria-label="${esc(label(f))}, ${esc(f.pkg)}, ${f.score.toFixed(1)} ${t("sev." + f.sev)}, ${day(f.date)}"><b>${f.score.toFixed(1)}</b><span>${esc(f.pkg.split("/").pop())}</span></a>`).join("")}</div><small>${tag(i)}</small></div>`).join("") + '<p class="tip" hidden></p>';
    const tip = $(".tip", box), over = e => {
      const b = e.target.closest(".brk"); if (!b) { tip.hidden = true; return; } const f = F[+b.dataset.i], r = b.getBoundingClientRect(), o = box.getBoundingClientRect();
      tip.innerHTML = `<b>${esc(label(f))}</b><span>${esc(f.pkg)}</span><span class="sev-${f.sev}"><span class="sv">${f.score.toFixed(1)} ${t("sev." + f.sev)}</span> · ${cvss(f)} · ${day(f.date)}</span>`; tip.hidden = false;
      tip.style.left = clamp(r.left - o.left + r.width / 2, tip.offsetWidth / 2, o.width - tip.offsetWidth / 2) + "px"; tip.style.top = r.top - o.top - 8 + "px";
    };
    box.onpointerover = e => { if (e.pointerType !== "touch") over(e); }; box.onfocusin = over; box.onpointerleave = box.onfocusout = () => { tip.hidden = true; };
    // Nhiều finding thì gạch mỏng, ngón tay dễ chạm nhầm: chạm lần đầu xem tên, chạm lần nữa mới mở
    let touch = false, held = ""; box.onpointerdown = e => { touch = e.pointerType === "touch"; };
    box.onclick = e => { const b = e.target.closest(".brk"); if (b && touch && h < 30 && held !== b.dataset.i) { e.preventDefault(); e.stopPropagation(); held = b.dataset.i; over(e); } };
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { box.classList.add("in"); io.disconnect(); } }, { threshold: .2 }); io.observe(box); offs.push(() => io.disconnect());
  }

  const bars = f => `<span class="ch-b" aria-hidden="true">${Array.from({ length: 10 }, (_, i) => `<i style="--f:${clamp(f.score - i, 0, 1).toFixed(2)}"></i>`).join("")}</span>`;
  const big = f => `<article class="card sev-${f.sev} rv"><a href="#/${f.id}"><div class="cv">${window.SCENES.cover(f, L)}</div><div><p class="mt"><span class="sc"><b>${f.score.toFixed(1)}</b></span>${sevTag(f)}<span>${esc(f.name)}</span>${f.kind !== "cve" ? kindTag(f) : ""}<time datetime="${f.date}">${day(f.date)}</time></p><h2>${t(f.title)}</h2><p class="tz">${t(f.teaser)}</p><span class="go">${t("map.read")}${ARROW}</span></div></a></article>`;
  const small = f => `<a class="lr sev-${f.sev}" href="#/${f.id}"><span class="sc"><b>${f.score.toFixed(1)}</b></span><span class="lr-t"><b>${t(f.title)}</b><small><i>${esc(label(f))} ·</i> <i>${esc(f.pkg)}</i></small></span>${bars(f)}<time datetime="${f.date}">${day(f.date)}</time></a>`;
  // Sáu bài đầu hiện thẻ lớn có hình, phần còn lại là dòng gọn, chia theo năm
  function list() {
    const box = $("#list"); if (!box) return; const words = fold(view.q).split(/\s+/).filter(Boolean), A = F.filter(f => PICK[view.f](f) && words.every(w => HAY.get(f).includes(w)));
    if (view.by === "score") A.sort((a, b) => b.score - a.score || b.date.localeCompare(a.date));
    let year = ""; const rest = A.slice(BIG, view.n).map(f => { const y = f.date.slice(0, 4), h = view.by === "date" && y !== year ? `<h3 class="yr">${y}</h3>` : ""; year = y; return h + small(f); }).join("");
    box.innerHTML = A.length ? A.slice(0, BIG).map(big).join("") + (rest ? `<div class="lrs">${rest}</div>` : "") + (A.length > view.n ? `<button type="button" class="btn btn-s" id="more">${t("list.more")} (${A.length - view.n})</button>` : "") : `<p class="none-f">${t("list.none")}</p>`;
    $$(".wl [data-f]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.f === view.f))); $$(".wl [data-by]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.by === view.by)));
    const on = new Set(A); $$(".brk").forEach(b => b.classList.toggle("off", !on.has(F[+b.dataset.i])));
    Fort.dim(A.length === F.length ? null : i => on.has(TOP[i])); codes(box); reveal(box);
  }
  function wireIndex() {
    wall(); list(); const q = $("#find"); if (q) q.addEventListener("input", () => { view.q = q.value; view.n = MORE; list(); });
    $(".wl").addEventListener("click", e => {
      const f = e.target.closest("[data-f]"), by = e.target.closest("[data-by]"); if (e.target.closest("#more")) view.n += MORE; else if (f) { view.f = f.dataset.f; view.n = MORE; } else if (by) view.by = by.dataset.by; else return; list();
    });
  }

  /* ── Hành trình: gom theo tháng, nhiều năm thì mỗi năm một ngăn gấp lại ── */
  const STAR = `<svg class="st" viewBox="-17 -17 34 34" aria-hidden="true" style="color:var(--red)">${star(16, 1.6)}</svg>`;
  function journey() {
    const ALL = F.concat(C.map(c => ({ ctf: c, date: c.date }))).sort((a, b) => b.date.localeCompare(a.date));
    const years = []; for (const f of ALL) {
      const y = f.date.slice(0, 4), m = f.date.slice(0, 7); let Y = years[years.length - 1]; if (!Y || Y.y !== y) years.push(Y = { y, n: 0, c: 0, m: [] });
      let M = Y.m[Y.m.length - 1]; if (!M || M.m !== m) Y.m.push(M = { m, f: [] }); M.f.push(f); f.ctf ? Y.c++ : Y.n++;
    }
    const month = m => { const [y, k] = m.split("-"); return L ? new Date(Date.UTC(+y, k - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }) : `Tháng ${+k}, ${y}`; }, brief = ALL.length > 14;
    const won = c => `<div class="tl-i tl-c tier-${c.prize}${c.major ? " is-major" : ""}"><h3><a class="h" href="#/${c.id}">${FLAG}${t("prize." + c.prize)}, ${esc(t(c.name))}</a></h3><p class="tm">${(c.extra || []).map(x => `<span class="ex">${esc(t(x))}</span>`).join("")}<span>${esc(c.team)}</span><time datetime="${c.date}">${day(c.date)}</time></p>${brief ? "" : `<p>${c.rounds.map(r => `${esc(t(r.name))}: ${[r.role, r.result].filter(Boolean).map(x => esc(t(x))).join(", ")}.`).join(" ").replace(/Top (?=\d)/g, "Top\u00a0")}</p>`}</div>`;
    const item = f => f.ctf ? won(f.ctf) : `<div class="tl-i sev-${f.sev}"><h3><a class="h" href="#/${f.id}">${t(f.title)}</a></h3><p class="tm"><span>${esc(f.name)}</span><span>${esc(f.pkg)}</span><span class="sv">${f.score.toFixed(1)} ${t("sev." + f.sev)}</span><time datetime="${f.date}">${day(f.date)}</time></p>${brief ? "" : `<p>${t(f.teaser)}</p>`}</div>`;
    const tl = Y => `<ol class="tl">${Y.m.map(M => `<li class="rv">${STAR}<h2>${month(M.m)}</h2>${M.f.map(item).join("")}</li>`).join("")}</ol>`;
    const sum = Y => [Y.n && `${Y.n} finding`, Y.c && `${Y.c} CTF`].filter(Boolean).join(", ");
    return `
<section class="page" data-pose="journey"><h1 class="h-xl">${t("journey.h1")}</h1><p class="lead">${t("journey.sub")}</p>
  <div class="shade tls">${years.length > 1 ? years.map((Y, i) => `<details class="yrs"${i ? "" : " open"}><summary>${Y.y}<small>${sum(Y)}</small></summary>${tl(Y)}</details>`).join("") : years.map(tl).join("")}
    <ol class="tl"><li class="rv">${STAR}<h2>${t("journey.start.h")}</h2><div class="tl-i"><p class="tm">${t("journey.start.time")}</p><p>${t("journey.start.p")}</p></div></li></ol></div></section>`;
  }

  /* ── Liên hệ ───────────────────────────────────────────────────────────── */
  const contact = () => `
<section class="page contact" data-pose="contact"><h1 class="h-xl">${t("contact.h1")}</h1><p class="lead">${t("contact.p")}</p>
  <div class="mail"><a href="mailto:${MAIL}">${MAIL}</a><button type="button" class="btn btn-s" data-copy="${MAIL}">${t("btn.copy")}</button></div>
  <div class="chan"><a class="btn btn-s" href="${GH}" target="_blank" rel="noopener">GitHub · fortress07</a><a class="btn btn-s" href="${FB}" target="_blank" rel="noopener">Facebook · f0r7r355</a></div></section>`;

  /* ── Trang writeup ─────────────────────────────────────────────────────── */
  function writeup(f) {
    const i = F.indexOf(f), up = F[i - 1], dn = F[i + 1];
    return `<article class="wu sev-${f.sev}"><header class="wu-h" data-pose="close" data-i="${i}"><a class="back" href="#/writeup">${t("link.back")}</a>
      <h1>${t(f.title)}</h1>${f.sub ? `<p class="sub">${t(f.sub)}</p>` : ""}
      <p class="mt"><span class="big"><b>${f.score.toFixed(1)}</b>${sevTag(f)}<small>${cvss(f)}</small></span><span>${esc(f.name)}</span>${f.kind !== "cve" ? kindTag(f) : ""}<time datetime="${f.date}">${day(f.date)}</time></p></header>
      ${POST.body(f, { t, esc, day, L })}
      <nav class="pn">${up ? `<a href="#/${up.id}"><small>${t("link.prev")}</small><b>${t(up.title)}</b></a>` : "<span></span>"}${dn ? `<a class="r" href="#/${dn.id}"><small>${t("link.next")}</small><b>${t(dn.title)}</b></a>` : ""}</nav></article>`;
  }

  /* ── Bộ định tuyến ─────────────────────────────────────────────────────── */
  let offs = [], first = true, clicked = false, key = ""; const pos = {};
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  // Địa chỉ cũ dạng #/wu-71538 vẫn mở đúng bài
  const find = h => F.find(f => f.id.toLowerCase() === h.toLowerCase()) || (h.startsWith("wu-") ? F.find(f => f.id.endsWith(h.slice(3))) : null);
  function parse() {
    const h = decodeURIComponent(location.hash.replace(/^#\/?/, "")), f = find(h);
    if (f) return { r: "writeup", f, html: () => writeup(f), title: bare(t(f.title)) + " | Fortress", k: f.id };
    if (h === "writeup" || /^(wu|cve)-/i.test(h)) return { r: "index", html: index, title: t("wu.h1") + " | Fortress", k: "writeup", wire: wireIndex };
    if (h === "journey") return { r: "journey", html: journey, title: t("journey.h1") + " | Fortress", k: h };
    if (h === "contact") return { r: "contact", html: contact, title: t("nav.contact") + " | Fortress", k: h };
    const c = C.find(x => x.id === h.toLowerCase()); if (c && C.indexOf(c) >= BN) allFlags();
    return { r: "home", html: home, title: "", k: "home", to: c ? c.id : h === "ctf" ? "ctf" : h === "cve" ? "cve" : null, wire: wireHome };
  }
  // Mã ngắn trong câu văn không bị gãy giữa chừng khi xuống dòng
  const codes = box => $$("code", box).forEach(e => { window.SCENES.tie(e); if (e.textContent.length < 18 && !e.closest(".cl,.scn,.lab,.cmd")) e.classList.add("tight"); });
  // Mục đang xem trên thanh điều hướng. CTF là một phần của trang chủ nên đổi theo chỗ đang cuộn tới
  function mark() {
    const nav = route === "index" ? "writeup" : route === "home" && (direct.w === "flags" || direct.w === "fold") ? "ctf" : route;
    $$("[data-nav]").forEach(a => { const on = a.dataset.nav === nav; a.classList.toggle("on", on); on ? a.setAttribute("aria-current", nav === "ctf" ? "true" : "page") : a.removeAttribute("aria-current"); });
  }
  function render(p, y) {
    offs.forEach(f => f()); offs = []; route = p.r; key = p.k; pageTitle = p.title; direct.w = null;
    main.innerHTML = p.html(); $("#name").classList.toggle("off", p.r !== "home"); if (p.r !== "home") $("#name").style.opacity = "";
    chrome(); if (gl) { TOP.forEach((f, i) => Fort.put(i, f)); if (p.f) Fort.put(slot(F.indexOf(p.f)), p.f); Fort.dim(null); }
    if (p.wire) p.wire(); if (p.f) POST.wire(main, p.f, { t, esc, L, still, offs });
    codes(main); window.SCENES.tie(main, /(CVE-\d{4}-\d+|GHSA(?:-\w{4}){3})/);
    reveal(main); scrollTo({ top: y || 0, behavior: "instant" }); if (first) direct(true); onScroll();
  }
  const spot = id => id && document.getElementById(id);
  let touched = false; ["wheel", "touchstart", "pointerdown", "keydown"].forEach(k => addEventListener(k, () => { touched = true; }, { once: true, passive: true }));
  function go() {
    const p = parse(), wait = p.f && POST.load(p.f); if (wait) { const h = location.hash; wait.then(() => { if (location.hash === h) go(); }); return; }
    const back = !clicked; clicked = false;
    if (!first && p.k === key) { if (spot(p.to)) spot(p.to).scrollIntoView({ behavior: still ? "instant" : "smooth" }); else scrollTo({ top: 0, behavior: still ? "instant" : "smooth" }); return; }
    const y = back && !first ? pos[p.k] : 0;
    const land = () => { if (spot(p.to)) spot(p.to).scrollIntoView({ behavior: "instant" }); }, run = () => { render(p, y); land(); };
    if (first && p.to && document.fonts) { const again = () => { if (!touched && key === p.k) land(); }; document.fonts.ready.then(again); addEventListener("load", () => document.fonts.ready.then(again)); }
    if (!first && !still && document.startViewTransition && !document.hidden) { const v = document.startViewTransition(run); v.finished.then(onScroll, () => { }); } else run();
    if (!first) main.focus({ preventScroll: true }); first = false; toggleCon(false);
  }
  addEventListener("hashchange", go);
  document.addEventListener("click", e => {
    const a = e.target.closest("a[href^='#']");
    if (a) { clicked = true; pos[key] = scrollY; if (a.classList.contains("skip")) { e.preventDefault(); main.focus(); } else if (a.getAttribute("href") === (location.hash || "#/")) { e.preventDefault(); go(); } return; }
    const s = e.target.closest("[data-shot]"); if (s) { if (!e.ctrlKey && !e.metaKey && !e.shiftKey && openShot(s)) e.preventDefault(); return; }
    const c = e.target.closest("[data-copy]"); if (c) { copy(c.dataset.copy, c); return; }
  });
  // Chạm hoặc rê vào link là tải trước bài viết, để lúc mở không phải chờ
  ["pointerover", "touchstart", "focusin"].forEach(k => document.addEventListener(k, e => { const a = e.target.closest && e.target.closest('a[href^="#/"]'), f = a && find(a.getAttribute("href").slice(2)); if (f) POST.load(f); }, { passive: true }));
  function copy(s, b) { const done = ok => { const o = b.innerHTML; b.textContent = t(ok ? "btn.copied" : "btn.copyFail"); setTimeout(() => { b.innerHTML = o; }, 1500); }; navigator.clipboard ? navigator.clipboard.writeText(s).then(() => done(true), () => done(false)) : done(false); }
  function reveal(box) {
    const els = $$(".rv:not(.in)", box); if (still || !("IntersectionObserver" in window)) { els.forEach(e => e.classList.add("in")); return; }
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px" }); els.forEach(e => io.observe(e)); offs.push(() => io.disconnect());
  }

  /* ── Cuộn ──────────────────────────────────────────────────────────────── */
  let sy = 0, st = 0;
  function onScroll() {
    st = 0; const y = scrollY, max = document.body.scrollHeight - innerHeight;
    direct(); $("#bar").classList.toggle("solid", y > 40); $("#toTop").classList.toggle("on", y > innerHeight * 1.4 && (!phone() || (y < sy && route === "writeup")));
    $("#prog").style.transform = `scaleX(${route === "writeup" && max > 0 ? clamp(y / max, 0, 1) : 0})`;
    if (Math.abs(y - sy) > 8) { $("#dock").classList.toggle("hide", y > sy && y > 160 && y < max - 40 && route === "writeup"); sy = y; } if (!clicked) pos[key] = y;
  }
  addEventListener("scroll", () => { if (!st) st = requestAnimationFrame(onScroll); }, { passive: true });
  if (MQ.addEventListener) MQ.addEventListener("change", () => { if (route === "home") setActive(act, 1); });   // xoay máy
  addEventListener("resize", () => { fit(); direct(); if (seatKey !== seatOf()) seatKey = ""; if (route === "index" && colsFit() !== wallCols) { wall(); list(); } });
  $("#toTop").addEventListener("click", () => scrollTo({ top: 0, behavior: still ? "instant" : "smooth" }));
  function setLang(n) {
    L = n; try { localStorage.setItem("fortress-lang", L ? "en" : "vi"); } catch (e) { }
    const y = scrollY, h = document.body.scrollHeight, p = parse(), run = () => { render(p, 0); scrollTo({ top: y * (document.body.scrollHeight / h), behavior: "instant" }); $$(".rv", main).forEach(e => { if (e.getBoundingClientRect().top < innerHeight) e.classList.add("in"); }); onScroll(); };
    !still && document.startViewTransition ? document.startViewTransition(run) : run(); conQuick();
  }
  $("#btnLang").addEventListener("click", () => setLang(L ? 0 : 1));

  /* ── Console ───────────────────────────────────────────────────────────── */
  const con = $("#console"), out = $("#conOut"), inp = $("#conIn"), hist = []; let hi = 0, back = null;
  const BANNER = " ___ ___  ___ _____ ___ ___ ___ ___\n| __/ _ \\| _ \\_   _| _ \\ __/ __/ __|\n| _| (_) |   / | | |   / _|\\__ \\__ \\\n|_| \\___/|_|_\\ |_| |_|_\\___|___/___/";
  const put = (h, c) => { const d = document.createElement("div"); d.className = c || "o"; d.innerHTML = h; out.append(d); out.scrollTop = out.scrollHeight; };
  const kv = r => `<div class="kv">${r.map(([a, b]) => `<b>${esc(a)}</b><span>${b}</span>`).join("")}</div>`;
  const CMD = {
    help: () => put(t("term.help") + kv(t("term.cmds").map(([a, b]) => [a, esc(b)]))),
    whoami: () => put(kv(t("term.whoami").map(([a, b]) => [a, esc(b)]).concat(C.length ? [["ctf", [...new Set(C.flatMap(c => c.rounds.map(r => esc(t(r.role)))))].join(", ")]] : []))),
    findings: () => put(t("term.findHead") + kv(F.map((f, i) => [String(i + 1), `<a href="#/${f.id}">${esc(f.name)}</a> · ${esc(f.pkg)} · ${f.score.toFixed(1)} ${t("sev." + f.sev)}${f.kind !== "cve" ? " · " + t("kind." + f.kind) : ""}`])) + t("term.findTail")),
    open: a => { const f = F[a - 1]; if (!f) return put(t("term.nofind"), "e"); location.hash = "#/" + f.id; },
    ctf: () => put(t("term.ctfHead") + kv(C.map((c, i) => [String(i + 1), `<a href="#/${c.id}">${esc(t(c.name))}</a> · ${[t("prize." + c.prize), ...(c.extra || []).map(t), c.team, ...new Set(c.rounds.map(r => t(r.role)))].map(esc).join(" · ")}`]))),
    writeup: () => { put(t("term.goWriteup")); setTimeout(() => { location.hash = "#/writeup"; }, 350); },
    contact: () => put(t("term.contact") + kv([["email", `<a href="mailto:${MAIL}">${MAIL}</a>`], ["github", `<a href="${GH}" target="_blank" rel="noopener">fortress07</a>`], ["facebook", `<a href="${FB}" target="_blank" rel="noopener">f0r7r355</a>`]])),
    siege: () => { put(t("term.siege")); Fort.siege(14); setTimeout(() => toggleCon(false), 900); },
    patch: () => { const on = !Fort.isPatched(); setPatch(on); put(t(on ? "term.patched" : "term.unpatched")); },
    lang: () => setLang(L ? 0 : 1),
    banner: () => put(`<pre>${esc(BANNER)}</pre>`), clear: () => { out.innerHTML = ""; }, exit: () => toggleCon(false)
  };
  CMD.cve = CMD.ls = CMD.findings; CMD.flags = CMD.ctf;
  function exec(s) { s = s.trim(); if (!s) return; put(`<b>$</b> ${esc(s)}`, "c"); hist.push(s); hi = hist.length; const [c, ...a] = s.toLowerCase().split(/\s+/); Object.prototype.hasOwnProperty.call(CMD, c) ? CMD[c](...a) : put(`${esc(c)}: ${t("term.notfound")}`, "e"); }
  function conQuick() { $("#conQ").innerHTML = ["help", "whoami", "findings", "ctf", "siege", "patch", "contact"].map(c => `<button type="button">${c}</button>`).join(""); }
  function toggleCon(on) {
    if (on === con.classList.contains("on")) return; con.classList.toggle("on", on); $("#btnCon").setAttribute("aria-expanded", String(on));
    if (on) { back = document.activeElement; if (!out.childElementCount) { CMD.banner(); put(t("term.welcome")); } if (matchMedia("(pointer:fine)").matches) setTimeout(() => inp.focus(), 60); } else if (con.contains(document.activeElement)) { document.activeElement.blur(); if (back) back.focus({ preventScroll: true }); }
  }
  $("#btnCon").addEventListener("click", () => toggleCon(!con.classList.contains("on"))); $("#conX").addEventListener("click", () => toggleCon(false));
  $("#conForm").addEventListener("submit", e => { e.preventDefault(); exec(inp.value); inp.value = ""; });
  $("#conQ").addEventListener("click", e => { if (e.target.tagName === "BUTTON") exec(e.target.textContent); });
  inp.addEventListener("keydown", e => {
    if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); hi = clamp(hi + (e.key === "ArrowUp" ? -1 : 1), 0, hist.length); inp.value = hist[hi] || ""; }
    if (e.key === "Tab" && inp.value) { const m = Object.keys(CMD).filter(c => c.startsWith(inp.value.toLowerCase())); if (m.length) { e.preventDefault(); m.length === 1 ? inp.value = m[0] : put(m.join("  ")); } }
  });
  addEventListener("keydown", e => {
    if (e.key === "Escape") return toggleCon(false);
    if ((e.key === "`" || e.key === "~") && !e.ctrlKey && !e.metaKey && (e.target === inp || !/INPUT|TEXTAREA/.test(e.target.tagName))) { e.preventDefault(); toggleCon(!con.classList.contains("on")); }
  });
  document.addEventListener("pointerdown", e => { if (con.classList.contains("on") && !con.contains(e.target) && !e.target.closest("#btnCon")) toggleCon(false); });

  /* ── Ngày cập nhật: lấy từ commit mới nhất trên GitHub ─────────────────── */
  let upd = null; try { upd = sessionStorage.getItem("fortress-updated"); } catch (e) { }
  function showUpdated() { const e = $("#updated"); if (upd) { e.hidden = false; e.textContent = `${t("foot.updated")}: ${day(upd)}`; } }
  if (!upd) fetch("https://api.github.com/repos/fortress07/profile/commits/main").then(r => r.ok ? r.json() : null).then(j => { if (!j) return; upd = j.commit.committer.date.slice(0, 10); try { sessionStorage.setItem("fortress-updated", upd); } catch (e) { } showUpdated(); }).catch(() => { });

  /* ── Khởi động ─────────────────────────────────────────────────────────── */
  let ci = 0; $$("#name .w").forEach(w => { w.innerHTML = Array.from(w.textContent).map(c => `<span class="ch" style="--i:${ci++}">${c}</span>`).join(""); });
  const up = () => { root.classList.add("up"); if (document.fonts && document.fonts.load) Promise.all([700, 800].map(w => document.fonts.load(w + ' 80px "Big Shoulders"', "NHẤT KHUYẾN KHÍCH"))).then(() => { hoist(true); seatKey = ""; }, () => { }); };
  // Phông chữ tải xong thì chữ có thể xuống dòng khác đi: tính lại góc máy và xếp lại nhãn
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener("loadingdone", () => { direct(); seatKey = ""; });
  (document.fonts && document.fonts.load ? Promise.race([document.fonts.load('900 80px "Big Shoulders Stencil"', "VÕPHÚVINH"), new Promise(r => setTimeout(r, 1800))]) : Promise.resolve()).then(up, up);
  if (!C.length) $$('[data-nav="ctf"]').forEach(a => a.remove());
  fit(); conQuick(); go();
})();
