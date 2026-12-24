/* fort.js - Toà thành hình sao (kiểu Vauban) dựng bằng WebGL2 thuần, không thư viện.

   Mỗi góc thành (bastion) ứng với một finding:
     - số góc thành  = số finding, từ 5 tới 8 góc
     - vết nứt rộng  = điểm CVSS cao
     - màu lửa       = mức nghiêm trọng
   Mỗi lá cờ ứng với một cuộc thi trong ctf/index.js, chữ và màu cờ theo tên cuộc thi và giải.
   Có thêm finding thì thành tự mọc thêm góc. Quá 8 finding thì thành hiện 8 cái mới nhất, còn khi mở
   bài cũ hơn thì Fort.put() cho góc thành tương ứng mượn tạm điểm và màu của bài đó.

   API: Fort.init(canvas, items, { front }) → Fort.pose({...}), Fort.focus(i), Fort.spot(i), Fort.put(i, item),
        Fort.patch(true|false), Fort.siege(), Fort.project(i), Fort.view(pose), Fort.onFrame = fn, Fort.sleep(true|false),
        Fort.flags([{ tier, major, big, name }]), Fort.hoist(true|false)
   front là góc thành quay ra phía trước, cờ đầu tiên cắm ở đó. fs trong pose là cỡ cờ, 1 là cỡ đầy đủ.   */
(function () {
  "use strict";

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const MAX_B = 8, MAX_F = 8;

  /* ── Ma trận 4x4, theo cột ─────────────────────────────────────────────── */
  function mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
    return o;
  }
  function perspective(fov, asp, n, f, sx, sy) {
    const t = 1 / Math.tan(fov / 2), o = new Float32Array(16);
    o[0] = t / asp; o[5] = t; o[8] = sx; o[9] = sy;
    o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f);
    return o;
  }
  function ortho(s, n, f) {
    const o = new Float32Array(16);
    o[0] = 1 / s; o[5] = 1 / s; o[10] = -2 / (f - n); o[14] = -(f + n) / (f - n); o[15] = 1;
    return o;
  }
  function lookAt(e, c, u) {
    let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2];
    let l = 1 / Math.hypot(zx, zy, zz); zx *= l; zy *= l; zz *= l;
    let xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx;
    l = 1 / (Math.hypot(xx, xy, xz) || 1); xx *= l; xy *= l; xz *= l;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    return new Float32Array([
      xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
      -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1
    ]);
  }

  /* ── Bình đồ: dựng tường thành theo hệ thống thứ nhất của Vauban ───────── */
  function plan(n) {
    const L = 3, R = L / (2 * Math.sin(Math.PI / n)), p = L * (n <= 5 ? 1 / 7 : 1 / 6), f = L * 2 / 7;
    const S = i => { const a = (i % n) * TAU / n; return [Math.cos(a) * R, Math.sin(a) * R]; };
    const fronts = [];
    for (let i = 0; i < n; i++) {
      const A = S(i), B = S(i + 1), mx = (A[0] + B[0]) / 2, mz = (A[1] + B[1]) / 2, ml = Math.hypot(mx, mz);
      const m = [mx / ml, mz / ml], D = [mx - m[0] * p, mz - m[1] * p];
      const dir = (a, b) => { const x = b[0] - a[0], z = b[1] - a[1], l = Math.hypot(x, z); return [x / l, z / l]; };
      const da = dir(A, D), db = dir(B, D);
      const E = [A[0] + da[0] * f, A[1] + da[1] * f], F = [B[0] + db[0] * f, B[1] + db[1] * f];
      const EF = Math.hypot(E[0] - F[0], E[1] - F[1]);
      const G = [E[0] + da[0] * EF, E[1] + da[1] * EF], H = [F[0] + db[0] * EF, F[1] + db[1] * EF];
      fronts.push({ A, B, E, F, G, H, m, t: [-m[1], m[0]], ml, curtain: Math.hypot((G[0] + H[0]) / 2, (G[1] + H[1]) / 2) });
    }
    return { n, R, fronts };
  }

  const FACE_T = [.24, .36, .62, .76];       // vị trí vết nứt trên mặt phải của mỗi góc thành

  function outline(P) {
    const pts = [];
    P.fronts.forEach((q, i) => {
      const on = t => [lerp(q.A[0], q.E[0], t), lerp(q.A[1], q.E[1], t)];
      pts.push({ p: q.A, i, k: 0 });
      FACE_T.forEach((t, j) => pts.push({ p: on(t), i, k: 1 + j }));
      pts.push({ p: q.E, i, k: 5 }, { p: q.H, i, k: 6 }, { p: q.G, i, k: 7 }, { p: q.F, i, k: 8 });
    });
    return pts;
  }
  // Dời một đường gấp khúc khép kín ra ngoài (d > 0) hoặc vào trong (d < 0).
  function offset(loop, d) {
    const N = loop.length;
    return loop.map((_, i) => {
      const a = loop[(i + N - 1) % N], b = loop[i], c = loop[(i + 1) % N];
      const e = (p, q) => { const x = q[0] - p[0], z = q[1] - p[1], l = Math.hypot(x, z) || 1; return [z / l, -x / l]; };
      const n1 = e(a, b), n2 = e(b, c), k = d / Math.max(.32, 1 + n1[0] * n2[0] + n1[1] * n2[1]);
      return [b[0] + (n1[0] + n2[0]) * k, b[1] + (n1[1] + n2[1]) * k];
    });
  }

  /* ── Lưới tam giác ─────────────────────────────────────────────────────── */
  // Mỗi đỉnh: pos3, off3 (dịch chuyển khi tường vỡ), bid, mat, edge4 (khoảng cách tới 4 cạnh)
  const STRIDE = 12, OFF = 99;
  function builder() {
    const v = [];
    const put = (P, m, e) => { v.push(P[0], P[1], P[2], P[3] || 0, P[4] || 0, P[5] || 0, P[6] === undefined ? -1 : P[6], m, e[0], e[1], e[2], e[3]); };
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    // a,b cạnh dưới; c,d cạnh trên (a-b / d-c). E: cạnh nào được kẻ viền [dưới, trên, trái, phải]
    function quad(a, b, c, d, m, E) {
      const h1 = dist(a, d), h2 = dist(b, c), w1 = dist(a, b), w2 = dist(d, c);
      const e = (B, T, Lf, Rt) => [E[0] ? B : OFF, E[1] ? T : OFF, E[2] ? Lf : OFF, E[3] ? Rt : OFF];
      const ea = e(0, h1, 0, w1), eb = e(0, h2, w1, 0), ec = e(h2, 0, w2, 0), ed = e(h1, 0, 0, w2);
      put(a, m, ea); put(b, m, eb); put(c, m, ec);
      put(a, m, ea); put(c, m, ec); put(d, m, ed);
    }
    function tri(a, b, c, m, E) {
      const e = E ? [[0, OFF, OFF, OFF], [0, OFF, OFF, OFF], [dist(a, c), OFF, OFF, OFF]] : [[OFF, OFF, OFF, OFF], [OFF, OFF, OFF, OFF], [OFF, OFF, OFF, OFF]];
      put(a, m, e[0]); put(b, m, e[1]); put(c, m, e[2]);
    }
    // Hộp đặt trên mặt đất, xoay theo trục (ux,uz)
    function box(cx, cz, y0, y1, w, d, ux, uz, m, roof, bid, off) {
      const P = (s, t, y) => {
        const q = [cx + ux * s * w / 2 - uz * t * d / 2, y, cz + uz * s * w / 2 + ux * t * d / 2];
        if (off) q.push(off[0], off[1], off[2], bid);
        return q;
      };
      const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (let i = 0; i < 4; i++) {
        const a = c[i], b = c[(i + 1) % 4];
        quad(P(a[0], a[1], y0), P(b[0], b[1], y0), P(b[0], b[1], y1), P(a[0], a[1], y1), m, [0, 1, 1, 0]);
      }
      if (!roof) { quad(P(-1, -1, y1), P(1, -1, y1), P(1, 1, y1), P(-1, 1, y1), m + .5, [1, 1, 1, 1]); return; }
      const r1 = P(-1, 0, y1 + roof), r2 = P(1, 0, y1 + roof);
      quad(P(-1, -1, y1), P(1, -1, y1), r2, r1, 5, [1, 1, 1, 1]);
      quad(P(1, 1, y1), P(-1, 1, y1), r1, r2, 5, [1, 1, 1, 1]);
      tri(P(1, -1, y1), P(1, 1, y1), r2, m, 0); tri(P(-1, 1, y1), P(-1, -1, y1), r1, m, 0);
    }
    function prism(cx, cz, y0, y1, r0, r1, k, rot, m, cap) {
      const at = (i, r, y) => { const a = rot + i * TAU / k; return [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r]; };
      for (let i = 0; i < k; i++) {
        if (r1 > 0) quad(at(i, r0, y0), at(i + 1, r0, y0), at(i + 1, r1, y1), at(i, r1, y1), m, [0, 1, 1, 0]);
        else tri(at(i, r0, y0), at(i + 1, r0, y0), [cx, y1, cz], m, 1);
        if (cap && r1 > 0) tri(at(i, r1, y1), at(i + 1, r1, y1), [cx, y1, cz], m + .5, 0);
      }
    }
    return { v, quad, tri, box, prism };
  }

  function buildMesh(P) {
    const B = builder(), pts = outline(P), raw = pts.map(q => q.p), N = pts.length, n = P.n;
    const rnd = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(77117);

    // Độ lún của từng đỉnh khi tường vỡ. k = 2,3 là hai đỉnh giữa vết nứt.
    const nrm = P.fronts.map(q => { const x = q.E[0] - q.A[0], z = q.E[1] - q.A[1], l = Math.hypot(x, z); return [z / l, -x / l]; });
    const loop = (xz, y, br) => xz.map((p, j) => {
      const q = pts[j], b = br && br[q.k], nn = nrm[q.i];
      return b ? [p[0], y, p[1], nn[0] * b[0], b[1], nn[1] * b[0], q.i] : [p[0], y, p[1]];
    });
    const strip = (lo, hi, m, E, corners) => {
      for (let j = 0; j < N; j++) {
        const k = (j + 1) % N, q = pts[j].k, c = corners && (q === 0 || q >= 5) ? 1 : 0, cr = corners && (pts[k].k === 0 || pts[k].k >= 5) ? 1 : 0;
        B.quad(lo[j], lo[k], hi[k], hi[j], m, [E[0], E[1], c, cr]);
      }
    };

    // Đường viền phía hào: đi vòng quanh góc thành và công sự tiền tiêu (ravelin)
    const rav = P.fronts.map(q => {
      const at = (r, s) => [q.m[0] * r + q.t[0] * s, q.m[1] * r + q.t[1] * s];
      const base = q.ml + .02, apex = q.ml + .72;
      return { apex: at(apex, 0), r: at(base, -.52), l: at(base, .52), g: at(base - .13, 0), out: at(apex + .42, 0) };
    });
    const ditch = [];
    P.fronts.forEach((q, i) => {
      const s = [q.A[0] * (1 + .5 / P.R), q.A[1] * (1 + .5 / P.R)], s2 = [q.B[0] * (1 + .5 / P.R), q.B[1] * (1 + .5 / P.R)];
      const at = (r, u) => [q.m[0] * r + q.t[0] * u, q.m[1] * r + q.t[1] * u];
      const qa = at(q.ml + .2, -.98), qb = at(q.ml + .2, .98), mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
      ditch.push(s, mix(s, qa, .25), mix(s, qa, .45), mix(s, qa, .65), mix(s, qa, .85), qa, rav[i].out, qb, mix(qb, s2, .5));
    });
    const push = (loopXZ, d) => loopXZ.map(p => { const l = Math.hypot(p[0], p[1]); return [p[0] * (1 + d / l), p[1] * (1 + d / l)]; });

    // Cao độ: đáy hào, mặt thành, gờ đá, đỉnh tường, sân trong
    const yD = -.42, yT = .78, yW = .66, yC = .58, yY = .1, base = offset(raw, .09);
    const cw = push(ditch, .3), foot = push(ditch, 1.45);
    const far = foot.map(p => { const a = Math.atan2(p[1], p[0]); return [Math.cos(a) * (P.R + 17), Math.sin(a) * (P.R + 17)]; });

    const lo = {
      far: loop(far, 0), foot: loop(foot, 0), crest: loop(cw, .22), cwIn: loop(cw, .09), cwEdge: loop(ditch, .09), dOut: loop(ditch, yD),
      b0: loop(base, yD, { 1: [.05, .03], 2: [.40, .15], 3: [.34, .10], 4: [.05, .02] }),
      b1: loop(offset(raw, .015), yC, { 1: [0, -.04], 2: [.15, -.60], 3: [.10, -.55], 4: [0, -.08] }),
      t0: loop(raw, yT, { 1: [0, -.07], 2: [.02, -.72], 3: [-.02, -.65], 4: [0, -.15] }),
      t1: loop(offset(raw, -.1), yT, { 1: [0, -.05], 2: [-.06, -.65], 3: [-.08, -.58], 4: [0, -.12] }),
      t2: loop(offset(raw, -.1), yW, { 1: [0, 0], 2: [-.08, -.53], 3: [-.09, -.46], 4: [0, 0] }),
      t3: loop(offset(raw, -.34), yW, { 1: [0, 0], 2: [-.02, -.28], 3: [-.02, -.20], 4: [0, 0] })
    };
    const w = .42, inR = (P.fronts[0].curtain - w) / Math.cos(Math.PI / n);
    const inner = pts.map(q => {
      const fr = P.fronts[q.i], c = i => { const a = (i % n) * TAU / n; return [Math.cos(a) * inR, Math.sin(a) * inR]; };
      if (q.k <= 5) return c(q.i);
      if (q.k === 8) return c(q.i + 1);
      const p = q.k === 6 ? fr.H : fr.G;
      return [p[0] - fr.m[0] * w, p[1] - fr.m[1] * w];
    });
    const q0 = loop(inner, yW), q1 = loop(inner.map(p => [p[0] * .965, p[1] * .965]), yY);

    strip(lo.far, lo.foot, 0, [0, 0]);
    strip(lo.foot, lo.crest, 1, [1, 1]);
    strip(lo.crest, lo.cwIn, 2, [0, 1]);
    strip(lo.cwIn, lo.cwEdge, 3, [0, 1]);
    strip(lo.cwEdge, lo.dOut, 2, [1, 1], 1);
    strip(lo.dOut, lo.b0, 8, [0, 0]);
    strip(lo.b0, lo.b1, 2, [1, 1], 1);
    strip(lo.b1, lo.t0, 2, [1, 1], 1);
    strip(lo.t0, lo.t1, 3, [1, 1]);
    strip(lo.t1, lo.t2, 2, [0, 1]);
    strip(lo.t2, lo.t3, 3, [0, 0]);
    strip(lo.t3, q0, 3, [0, 1]);
    strip(q0, q1, 2, [1, 1]);
    for (let j = 0; j < N; j++) B.tri(q1[j], q1[(j + 1) % N], [0, yY, 0], 9, 0);

    // Công sự tiền tiêu trong hào
    rav.forEach((r, i) => {
      const poly = [r.r, r.apex, r.l, r.g], L4 = (p, y) => p.map(a => [a[0], y, a[1]]);
      const bs = L4(offset(poly, .06), yD), tp = L4(poly, .42), ti = L4(offset(poly, -.08), .42), tl = L4(offset(poly, -.08), .33);
      for (let j = 0; j < 4; j++) {
        const k = (j + 1) % 4;
        B.quad(bs[j], bs[k], tp[k], tp[j], 2, [1, 1, 1, 0]);
        B.quad(tp[j], tp[k], ti[k], ti[j], 3, [1, 1, 0, 0]);
        B.quad(ti[j], ti[k], tl[k], tl[j], 2, [0, 1, 0, 0]);
      }
      const c = [(r.apex[0] + r.g[0]) / 2, .33, (r.apex[1] + r.g[1]) / 2];
      for (let j = 0; j < 4; j++) B.tri(tl[j], tl[(j + 1) % 4], c, 3, 0);

      // Cầu bắc qua hào ở hai mặt đối nhau: tường thành → ravelin → bờ ngoài
      const fr = P.fronts[i];
      if (i % Math.max(2, Math.round(n / 2)) === 1) {
        const br = (r0, r1, y) => B.box(fr.m[0] * (r0 + r1) / 2, fr.m[1] * (r0 + r1) / 2, y - .05, y, r1 - r0, .17, fr.m[0], fr.m[1], 6);
        br(fr.curtain - .02, fr.ml - .08, .33);
        br(fr.ml + .46, fr.ml + 1.2, .30);
        const g = fr.curtain + .02;
        B.box(fr.m[0] * g, fr.m[1] * g, yD, 1.0, .16, .46, fr.m[0], fr.m[1], 4);
        B.box(fr.m[0] * (g + .075), fr.m[1] * (g + .075), .33, .62, .03, .2, fr.m[0], fr.m[1], 7);
      }
    });

    // Chòi canh ở mỗi mũi thành
    P.fronts.forEach(q => {
      const l = Math.hypot(q.A[0], q.A[1]), x = q.A[0] * (1 - .02 / l), z = q.A[1] * (1 - .02 / l), rot = Math.atan2(z, x);
      B.prism(x, z, .50, .70, .02, .085, 6, rot, 4); B.prism(x, z, .70, 1.0, .085, .085, 6, rot, 4);
      B.prism(x, z, 1.0, 1.035, .11, .11, 6, rot, 4, 1); B.prism(x, z, 1.035, 1.22, .102, 0, 6, rot, 5);
    });

    // Doanh trại bên trong
    P.fronts.forEach((q, i) => {
      const r = q.curtain - .82;
      B.box(q.m[0] * r, q.m[1] * r, yY, .38, .2, Math.min(.92, r * .62), q.m[0], q.m[1], 4, 0);
      const cx = q.m[0] * r, cz = q.m[1] * r, len = Math.min(.92, r * .62);
      B.box(cx, cz, .38, .39, len + .04, .25, q.t[0], q.t[1], 4, .14);
      const a = i * TAU / n, r2 = inR * .74;
      if (r2 > .8) B.prism(Math.cos(a) * r2, Math.sin(a) * r2, yY, .32, .12, .12, 4, a, 4), B.prism(Math.cos(a) * r2, Math.sin(a) * r2, .32, .47, .15, 0, 4, a, 5);
    });

    // Tháp chính giữa: to theo bề rộng của thành, để thành tám góc không thành một cái sân trống
    const K = (P.R + 1.9) / 4.452, Y = y => yY + (y - yY) * K;
    const tier = (r, y0, y1, k) => {
      B.prism(0, 0, Y(y0), Y(y1), (r + .03) * K, r * K, 6, .26, 6, 1);
      for (let i = 0; i < k; i++) { const a = .26 + (i + .5) * TAU / k, d = r * .9 * K; B.box(Math.cos(a) * d, Math.sin(a) * d, Y(y1), Y(y1 + .08), .05 * K, .09 * K, Math.cos(a), Math.sin(a), 6); }
    };
    tier(.5, yY, .82, 18); tier(.35, .82, 1.42, 12); tier(.21, 1.42, 1.98, 6);
    B.prism(0, 0, Y(1.98), Y(2.62), .2 * K, 0, 6, .26, 5);

    // Còn nhiều chỗ thì xây thêm một vòng thành trong, có chòi ở mỗi góc và nhà dọc theo tường
    const rk = .53 * K, rb = P.fronts[0].curtain - .95, gap = rb - rk;
    if (gap > .6) {
      const rw = (rk + gap * .56) / Math.cos(Math.PI / n), th = .13, h = .46;
      const at = (i, r, y) => { const a = i * TAU / n; return [Math.cos(a) * r, y, Math.sin(a) * r]; };
      for (let i = 0; i < n; i++) {
        const j = i + 1, q = P.fronts[i];
        B.quad(at(i, rw, yY), at(j, rw, yY), at(j, rw, h), at(i, rw, h), 6, [0, 1, 1, 1]);
        B.quad(at(i, rw, h), at(j, rw, h), at(j, rw - th, h), at(i, rw - th, h), 3, [1, 1, 0, 0]);
        B.quad(at(i, rw - th, h), at(j, rw - th, h), at(j, rw - th, yY), at(i, rw - th, yY), 6, [1, 0, 0, 0]);
        const [x, , z] = at(i, rw - th / 2, 0), a = i * TAU / n;
        B.prism(x, z, yY, .62, .13, .12, 6, a, 4); B.prism(x, z, .62, .88, .155, 0, 6, a, 5);
        const rh = (rw - th) * Math.cos(Math.PI / n) - .16, len = Math.min(.5, rh * .5);
        if (rh - .1 > rk + .1) B.box(q.m[0] * rh, q.m[1] * rh, yY, .28, len, .18, q.t[0], q.t[1], 4, .12);
      }
    }

    // Gạch vụn đổ xuống hào ở mỗi vết nứt: nằm dưới đất cho tới khi tường vỡ
    const breaches = P.fronts.map((q, i) => {
      const t = (FACE_T[1] + FACE_T[2]) / 2, c = [lerp(q.A[0], q.E[0], t), lerp(q.A[1], q.E[1], t)], nn = nrm[i], tg = [-nn[1], nn[0]];
      for (let k = 0; k < 16; k++) {
        const o = rnd() * .62 - .02, s = (rnd() - .5) * .42, z = .03 + rnd() * .075, a = rnd() * TAU;
        const y = Math.max(yD, lerp(.10, yD, clamp(o / .5, 0, 1)));
        B.box(c[0] + nn[0] * o + tg[0] * s, c[1] + nn[1] * o + tg[1] * s, -3, -3 + z * 1.5, z * 1.5, z, Math.cos(a), Math.sin(a), 7, 0, i, [0, 3 + y - .01, 0]);
      }
      return { x: c[0], y: .30, z: c[1], nx: nn[0], nz: nn[1] };
    });

    // Tầm bán kính tường theo hướng, để tia dò biết chỗ dừng
    const hit = ang => {
      const dx = Math.cos(ang), dz = Math.sin(ang); let best = 0;
      for (let j = 0; j < N; j++) {
        const a = raw[j], b = raw[(j + 1) % N], ex = b[0] - a[0], ez = b[1] - a[1], den = dx * ez - dz * ex;
        if (Math.abs(den) < 1e-6) continue;
        const r = (a[0] * ez - a[1] * ex) / den, u = (a[0] * dz - a[1] * dx) / den;
        if (r > 0 && u >= 0 && u <= 1 && r > best) best = r;
      }
      return best || P.R;
    };
    return { data: new Float32Array(B.v), count: B.v.length / STRIDE, breaches, hit, raw, rav, foot, cw, ditch, inner };
  }

  /* ── Shader ────────────────────────────────────────────────────────────── */
  const DEFORM = `
  uniform float u_br[${MAX_B}]; uniform float u_rise; uniform float u_R;
  vec3 deform(vec3 p, vec3 o, float id){
    if(id > -.5) p += o * u_br[int(id + .5)];
    float r = length(p.xz) / (u_R + 1.);
    float k = clamp(u_rise * 1.9 - (1. - min(r, 1.)) * .9, 0., 1.);
    k = 1. - pow(1. - k, 3.); k += sin(k * 3.1416) * .07;
    p.y *= mix(.004, 1., k);
    return p;
  }`;

  const VS = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 a_p; layout(location=1) in vec3 a_o; layout(location=2) in vec2 a_m; layout(location=3) in vec4 a_e;
  uniform mat4 u_vp; ${DEFORM}
  out vec3 v_p; out vec4 v_e; flat out float v_m;
  void main(){ vec3 p = deform(a_p, a_o, a_m.x); v_p = p; v_e = a_e; v_m = a_m.y; gl_Position = u_vp * vec4(p, 1.); }`;

  const FS = q => `#version 300 es
  precision highp float; precision highp sampler2DShadow;
  in vec3 v_p; in vec4 v_e; flat in float v_m; out vec4 o;
  uniform vec3 u_cam, u_L, u_key; uniform mat4 u_sm; uniform sampler2DShadow u_sh;
  uniform vec4 u_b[${MAX_B}]; uniform vec3 u_bc[${MAX_B}]; uniform int u_n;
  uniform float u_R, u_scan, u_rise, u_t, u_px, u_safe; uniform vec2 u_fade;
  float h1(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  vec2 h2(vec2 p){ return vec2(h1(p), h1(p + 17.7)); }
  float line(float d){ float w = max(fwidth(d), 1e-5); return 1. - smoothstep(.25, 1.25 * u_px, d / w); }
  float crack(vec2 p){
    vec2 g = floor(p), f = fract(p); float a = 9., b = 9.;
    for(int y = -1; y <= 1; y++) for(int x = -1; x <= 1; x++){
      vec2 c = vec2(x, y), r = c + h2(g + c) - f; float d = dot(r, r);
      if(d < a){ b = a; a = d; } else if(d < b) b = d;
    }
    return sqrt(b) - sqrt(a);
  }
  void main(){
    vec3 V = u_cam - v_p; float dc = length(V); V /= dc;
    vec3 N = normalize(cross(dFdx(v_p), dFdy(v_p))); if(dot(N, V) < 0.) N = -N;
    float r = length(v_p.xz), up = clamp(N.y, 0., 1.);
    int m = int(v_m + .001); bool cap = fract(v_m) > .25;

    vec3 alb = vec3(.090, .032, .036);
    if(m == 0) alb = vec3(.0030, .0012, .0016);
    else if(m == 1) alb = vec3(.0085, .0029, .0036);
    else if(m == 3) alb = vec3(.027, .0086, .0105);
    else if(m == 4) alb = vec3(.105, .040, .042);
    else if(m == 5) alb = vec3(.190, .016, .024);
    else if(m == 6) alb = vec3(.125, .048, .050);
    else if(m == 7) alb = vec3(.090, .034, .034);
    else if(m == 8) alb = vec3(.0040, .0015, .0019);
    else if(m == 9) alb = vec3(.020, .0066, .0080);
    if(cap) alb *= .55;

    // Mạch đá trên tường, chỉ hiện khi đủ gần
    if(m == 2 || m == 6 || m == 4){
      vec2 tn = normalize(vec2(-N.z, N.x) + 1e-4); float u = dot(v_p.xz, tn) * 7., y = v_p.y * 11.;
      float row = floor(y), bx = u + .5 * mod(row, 2.); float fw = max(fwidth(y), fwidth(u));
      float vis = (1. - smoothstep(.16, .55, fw)) * (1. - up);
      float jt = min(min(fract(y), 1. - fract(y)), min(fract(bx), 1. - fract(bx)) * 1.4);
      alb *= mix(1., (.72 + .5 * h1(vec2(floor(bx), row))) * (.55 + .45 * smoothstep(.02, .10, jt)), vis * .9);
    }

    // Ánh sáng chính có đổ bóng
    float nl = dot(N, u_L); vec4 sc = u_sm * vec4(v_p + N * .035, 1.); vec3 s = sc.xyz * .5 + .5; float sh = 1.;
    if(nl > 0. && s.x > 0. && s.x < 1. && s.y > 0. && s.y < 1.){
      ${q > 1 ? `vec2 e = vec2(1. / 1024.); sh = 0.;
      sh += texture(u_sh, vec3(s.xy + e * vec2(-.7, -.7), s.z - .0016)); sh += texture(u_sh, vec3(s.xy + e * vec2(.7, -.7), s.z - .0016));
      sh += texture(u_sh, vec3(s.xy + e * vec2(-.7, .7), s.z - .0016)); sh += texture(u_sh, vec3(s.xy + e * vec2(.7, .7), s.z - .0016)); sh *= .25;`
      : `sh = texture(u_sh, vec3(s.xy, s.z - .0022));`}
    }
    vec3 H = normalize(u_L + V);
    vec3 col = alb * u_key * max(nl, 0.) * sh * 4.6;
    col += u_key * pow(max(dot(N, H), 0.), 30.) * sh * .020 * step(1.5, float(m)) * step(0., nl);
    col += alb * vec3(.60, .20, .27) * (.34 + .66 * up) * .55;
    col += vec3(.50, .03, .06) * pow(1. - max(dot(N, V), 0.), 3.) * .012 * step(1.5, float(m));

    // Lửa hắt ra từ các vết nứt
    float near = 9.; vec3 nc = vec3(1.);
    for(int i = 0; i < u_n; i++){
      vec3 d = u_b[i].xyz - v_p; float q = dot(d, d), l = sqrt(q);
      if(l < near && u_b[i].w > .01){ near = l; nc = u_bc[i]; }
      if(q > 14.) continue;
      float a = u_b[i].w / (.05 + q * 2.6) * (.35 + .65 * max(dot(N, d / l), 0.));
      col += (alb * 1.7 + .0035) * u_bc[i] * a * 1.5;
    }
    if(near < .92 && m != 0 && m != 5){
      vec2 tn = normalize(vec2(-N.z, N.x) + 1e-4);
      vec2 cp = up > .5 ? v_p.xz * 6.4 : vec2(dot(v_p.xz, tn), v_p.y) * 6.4;
      cp += .22 * vec2(sin(cp.y * 2.7 + cp.x), cos(cp.x * 3.1 - cp.y)) + .07 * vec2(sin(cp.y * 9.), cos(cp.x * 8.));
      float c = crack(cp), fall = smoothstep(.86, .10, near);
      float ln = 1. - smoothstep(.0, .035 + .10 * fall, c);
      col += nc * ln * fall * fall * mix(1.5 + .5 * sin(u_t * 3. + near * 9.), .5, u_safe);
      col += mix(nc, vec3(1., .70, .38), .5) * smoothstep(.30, .02, near) * 1.15 * (1. - u_safe);
    }

    // Mặt đất: đường đồng mức và tia trắc địa
    if(m == 0){
      float a = atan(v_p.z, v_p.x), c = r * 1.15 + .16 * sin(a * float(${"${N}"})) + .1 * sin(a * 3. + 1.);
      float f = abs(fract(c) - .5), w = fwidth(c);
      float iso = 1. - smoothstep(.5, 1.5, f / max(w, 1e-4));
      col += vec3(.30, .030, .050) * iso * .085 * smoothstep(.7, .1, w);
    }

    // Sân trong lát đá: vòng tròn đồng tâm
    if(m == 9){
      float c = r * 5., w = fwidth(c), f = abs(fract(c) - .5);
      col += vec3(.30, .030, .050) * (1. - smoothstep(.5, 1.5, f / max(w, 1e-4))) * .07 * smoothstep(.6, .1, w);
    }

    // Đường nét bản vẽ + vòng quét
    float ed = max(max(line(v_e.x), line(v_e.y)), max(line(v_e.z), line(v_e.w)));
    float sd = r - u_scan, ring = exp(-sd * sd * 9.) + .42 * smoothstep(-2.6, 0., sd) * step(sd, 0.);
    float fd = exp(-dc * .035);
    col += vec3(1., .10, .15) * ed * ((m == 3 || m == 2 ? .13 : .06) + .42 * ring + .8 * (1. - u_rise)) * fd * (m == 1 ? .4 : 1.);
    if(m == 1){
      float a = atan(v_p.z, v_p.x) * 57.2958 / 1.5, k = abs(fract(a) - .5), wa = fwidth(a);
      if(wa < .5) col += vec3(.60, .05, .08) * (1. - smoothstep(.5, 1.6, k / max(wa, 1e-4))) * .10 * smoothstep(.0, .10, v_p.y) * smoothstep(.5, .15, wa) * (.35 + ring);
    }
    col += vec3(1., .07, .12) * exp(-sd * sd * 26.) * .030 * (m == 0 ? 1. : .6);

    // Tông phim + khử vệt màu
    col = col * (2.51 * col + .03) / (col * (2.43 * col + .59) + .14);
    col = pow(clamp(col, 0., 1.), vec3(1. / 2.2));
    col += (h1(gl_FragCoord.xy + fract(u_t)) - .5) / 190.;
    float a = 1. - smoothstep(u_fade.x, u_fade.y, r);
    o = vec4(max(col, 0.) * a, a);
  }`.replace("${N}", "6.");

  const VS_D = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 a_p; layout(location=1) in vec3 a_o; layout(location=2) in vec2 a_m;
  uniform mat4 u_vp; ${DEFORM}
  void main(){ gl_Position = u_vp * vec4(deform(a_p, a_o, a_m.x), 1.); }`;
  const FS_D = `#version 300 es
  precision mediump float; void main(){}`;

  // Tia dò: phần lớn đập vào tường, một số tìm được khe nứt và chui vào trong
  const VS_P = `#version 300 es
  precision highp float;
  layout(location=0) in vec2 a_c; layout(location=1) in vec4 a_d; layout(location=2) in vec4 a_g;
  uniform mat4 u_vp; uniform vec2 u_res; uniform float u_t, u_w, u_rise; uniform vec4 u_b[${MAX_B}]; uniform float u_br[${MAX_B}]; uniform int u_mode;
  out vec2 v_c; flat out float v_hot; out float v_a;
  float hot; int bi;
  vec3 path(float u){
    vec3 s = vec3(cos(a_d.x + a_g.w) * a_d.y, .62, sin(a_d.x + a_g.w) * a_d.y);
    if(hot < .5) return mix(s, vec3(cos(a_d.x) * a_d.z, a_g.y, sin(a_d.x) * a_d.z), clamp(u, 0., 1.));
    vec3 b = u_b[bi].xyz;
    return u < .74 ? mix(s, b, u / .74) : mix(b, vec3(0., 1.1, 0.), clamp((u - .74) / .26, 0., 1.));
  }
  void main(){
    bi = int(max(a_g.z, 0.) + .5); hot = a_g.z > -.5 && u_br[bi] > .3 ? 1. : 0.;
    float u = fract(u_t * a_g.x + a_d.w), k = u * 1.16; v_hot = hot; v_c = a_c;
    if(u_mode == 0){
      vec3 h = path(k), t = path(k - .055);
      v_a = smoothstep(0., .12, u) * (1. - smoothstep(1., 1.02, k)) * u_rise;
      vec4 A = u_vp * vec4(t, 1.), B = u_vp * vec4(h, 1.);
      vec2 d = (B.xy / B.w - A.xy / A.w) * u_res; d = d / max(length(d), 1e-3);
      vec4 P = mix(A, B, a_c.y); P.xy += vec2(-d.y, d.x) * a_c.x * u_w * (hot > .5 ? 1.5 : 1.) / u_res * P.w; gl_Position = P;
    } else {
      float z = clamp((k - 1.) / .16, 0., 1.); v_a = step(1., k) * (1. - z) * u_rise;
      vec4 C = u_vp * vec4(path(1.), 1.); vec2 q = vec2(a_c.x, a_c.y * 2. - 1.);
      C.xy += q * mix(5., hot > .5 ? 44. : 20., sqrt(z)) * u_w / u_res * C.w * step(1., k); gl_Position = C; v_c = q;
    }
  }`;
  const FS_P = `#version 300 es
  precision highp float; precision highp int; in vec2 v_c; flat in float v_hot; in float v_a; uniform int u_mode; out vec4 o;
  void main(){
    vec3 c = mix(vec3(.82, .62, .60), vec3(1., .22, .20), v_hot); float a;
    if(u_mode == 0) a = v_c.y * v_c.y * (1. - v_c.x * v_c.x) * v_a * mix(.62, 1., v_hot);
    else { float r = length(v_c); a = (smoothstep(1., .72, r) * smoothstep(.45, .8, r) + .5 * smoothstep(.5, 0., r)) * v_a * mix(.5, .9, v_hot); }
    o = vec4(c * a, 0.);
  }`;

  // Quầng sáng và cột sáng ở vết nứt
  const VS_G = `#version 300 es
  precision highp float;
  layout(location=0) in vec2 a_c; uniform mat4 u_vp; uniform vec4 u_b[${MAX_B}]; uniform vec3 u_bc[${MAX_B}]; uniform vec3 u_rt, u_up, u_cam;
  uniform int u_mode; uniform float u_t; out vec2 v_c; flat out vec3 v_col; flat out float v_i;
  void main(){
    vec4 b = u_b[gl_InstanceID]; v_c = vec2(a_c.x, a_c.y * 2. - 1.); v_col = u_bc[gl_InstanceID]; v_i = b.w; vec3 p = b.xyz;
    float fl = .93 + .07 * sin(u_t * 7. + float(gl_InstanceID) * 2.1) * sin(u_t * 3.3 + float(gl_InstanceID));
    if(u_mode == 0){ p += normalize(u_cam - p) * .42; p += (u_rt * v_c.x + u_up * v_c.y) * (.42 + .5 * b.w) * fl; }
    else { vec3 s = normalize(cross(vec3(0., 1., 0.), u_cam - p)); p += s * a_c.x * (.09 + .10 * b.w); p.y += a_c.y * (1.4 + 2.0 * b.w); v_c.y = a_c.y; }
    gl_Position = u_vp * vec4(p, 1.);
  }`;
  const FS_G = `#version 300 es
  precision highp float; precision highp int; in vec2 v_c; flat in vec3 v_col; flat in float v_i; uniform int u_mode; out vec4 o;
  void main(){
    float a; vec3 c = v_col;
    if(u_mode == 0){ float r = length(v_c), g = max(0., 1. - r); a = (g * g * .26 + pow(g, 7.) * .42) * min(v_i, 1.2); c = mix(c, vec3(1., .82, .6), pow(g, 5.)); }
    else { float x = 1. - abs(v_c.x), y = 1. - v_c.y; a = x * x * y * y * .42 * min(v_i, 1.2); }
    o = vec4(c * a, 0.);
  }`;

  // Tàn lửa
  const VS_E = `#version 300 es
  precision highp float;
  layout(location=0) in vec4 a_s; uniform mat4 u_vp; uniform vec4 u_b[${MAX_B}]; uniform vec3 u_bc[${MAX_B}]; uniform float u_t, u_ps;
  out float v_a; flat out vec3 v_col;
  void main(){
    int i = int(a_s.x + .5); vec4 b = u_b[i]; float k = fract(u_t * (.10 + .14 * a_s.z) + a_s.y), s = a_s.w * 6.2832;
    vec3 p = b.xyz + vec3(cos(s) * .22 + sin(k * 6. + s) * .16 * k, -.15 + k * (1.1 + 1.6 * a_s.z), sin(s) * .22 + cos(k * 5. + s) * .16 * k);
    v_a = smoothstep(0., .08, k) * (1. - k) * (1. - k) * min(b.w, 1.); v_col = mix(u_bc[i], vec3(1., .75, .45), .35);
    gl_Position = u_vp * vec4(p, 1.); gl_PointSize = u_ps * (1.2 + 2.2 * a_s.z) * (1. - .5 * k) * 9. / gl_Position.w;
  }`;
  const FS_E = `#version 300 es
  precision mediump float; in float v_a; flat in vec3 v_col; out vec4 o;
  void main(){ float r = length(gl_PointCoord - .5) * 2., a = max(0., 1. - r); a = a * a * v_a * 1.5; o = vec4(v_col * a, 0.); }`;

  /* ── Cờ ────────────────────────────────────────────────────────────────── */
  // Gió luôn thổi sang phải màn hình, nên chữ trên cờ lúc nào cũng đọc được
  const FW = 1.3, FH = .84, FY = .5;                           // bề rộng, bề cao của cờ cỡ 1. Mép dưới của cờ cỡ z nằm ở độ cao FY + z
  const BIG = 1.22;                                            // cờ của cuộc thi lớn to hơn các cờ khác chừng này
  function flagMesh() {
    const v = [], nx = 24, ny = 10, q = (i, j) => [i / nx, j / ny, 0, 0], p = (i, h) => [Math.cos(i * TAU / 6), Math.sin(i * TAU / 6), h, 1], t = i => [Math.cos(i * TAU / 4), 0, Math.sin(i * TAU / 4), 2];
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) v.push(...q(i, j), ...q(i + 1, j), ...q(i + 1, j + 1), ...q(i, j), ...q(i + 1, j + 1), ...q(i, j + 1));
    for (let k = 0; k < 6; k++) v.push(...p(k, 0), ...p(k + 1, 0), ...p(k + 1, 1), ...p(k, 0), ...p(k + 1, 1), ...p(k, 1));
    for (let k = 0; k < 4; k++) v.push(...t(k), ...t(k + 1), 0, 1.7, 0, 2, ...t(k + 1), ...t(k), 0, -1, 0, 2);
    return new Float32Array(v);
  }
  const VS_F = `#version 300 es
  precision highp float;
  layout(location=0) in vec4 a_v; layout(location=1) in vec4 a_i;
  uniform mat4 u_vp; uniform float u_t, u_wind, u_lum; uniform vec2 u_f[${MAX_F}];
  out vec3 v_p, v_n; out vec2 v_uv; flat out vec3 v_k;
  vec3 D, S;
  vec3 cloth(vec2 q, float k, float h, float z){
    float u = q.x, v = q.y, x = u * ${FW} * (1. - .2 * (1. - abs(2. * v - 1.)));
    float w = (sin(u * 6.1 - u_t * 4.3 + h + v * 1.2) * .115 + sin(u * 12.7 - u_t * 7.4 + h * 1.7 - v * 2.1) * .026) * u * (1.75 - .75 * u);
    float y = v * ${FH} - u * u * .06 - (1. - k) * u * .66 + .014 * u * sin(u * 5. - u_t * 3.1 + h);
    return (D * x * mix(.4, 1., k) + S * w * mix(1.6, 1., k) + vec3(0., y, 0.)) * z;
  }
  void main(){
    vec2 f = u_f[gl_InstanceID]; float up = f.x, z = f.y, thin = .5 + .5 * z, grow = smoothstep(0., .3, up), k = smoothstep(.3, 1., up), b = -.22 + .13 * sin(u_t * .43 + a_i.z);
    vec3 R = vec3(sin(u_wind), 0., -cos(u_wind)), C = vec3(cos(u_wind), 0., sin(u_wind));
    D = R * cos(b) + C * sin(b); S = vec3(-D.z, 0., D.x);
    float y0 = ${FY} + z * mix(.32, 1., k), top = mix(.6, ${FY} + z * ${1 + FH} + .07, grow); vec3 o = vec3(a_i.x, 0., a_i.y); v_uv = a_v.xy;
    if(a_v.w < .5){
      vec3 p = cloth(a_v.xy, k, a_i.z, z), du = cloth(a_v.xy + vec2(.02, 0.), k, a_i.z, z) - p, dv = cloth(a_v.xy + vec2(0., .02), k, a_i.z, z) - p;
      v_n = normalize(cross(du, dv)); v_p = o + p * step(.02, k) + vec3(0., y0, 0.); v_uv.x *= 1. - .2 * (1. - abs(2. * a_v.y - 1.));
    } else if(a_v.w < 1.5){ v_n = vec3(a_v.x, 0., a_v.y); v_p = o + vec3(a_v.x * .018 * thin, mix(.6, top, a_v.z), a_v.y * .018 * thin); }
    else { v_n = normalize(a_v.xyz + vec3(0., .2, 0.)); v_p = o + vec3(0., top + .03, 0.) + a_v.xyz * .042 * thin * grow; }
    v_k = vec3(a_v.w, u_lum, a_i.w); gl_Position = u_vp * vec4(v_p, 1.);
  }`;
  const FS_F = `#version 300 es
  precision highp float;
  in vec3 v_p, v_n; in vec2 v_uv; flat in vec3 v_k; out vec4 o;
  uniform sampler2D u_tx; uniform vec2 u_grid; uniform vec3 u_cam, u_L, u_key;
  void main(){
    vec3 V = normalize(u_cam - v_p), N = normalize(v_n), a; float back = dot(N, V) < 0. ? -1. : 1.; N *= back;
    bool cl = v_k.x < .5;
    if(cl) a = pow(texture(u_tx, (vec2(mod(v_k.z, 2.), floor(v_k.z * .5)) + vec2(v_uv.x, 1. - v_uv.y)) / u_grid).rgb, vec3(2.2));
    else a = v_k.x < 1.5 ? vec3(.17, .085, .07) : vec3(.95, .48, .12);
    float d = dot(N, u_L), l = max(d, 0.) + (cl ? .42 * max(-d, 0.) : 0.), fr = max(dot(N, V), 0.);
    vec3 col = a * (u_key * l * 2.3 + vec3(.50, .33, .34) * (.35 + .65 * fr * fr)) * v_k.y;
    if(cl) col *= .72 + .28 * smoothstep(0., .1, v_uv.x);
    col = col * (2.51 * col + .03) / (col * (2.43 * col + .59) + .14);
    o = vec4(pow(clamp(col, 0., 1.), vec3(1. / 2.2)), 1.);
  }`;
  // Mặt cờ vẽ bằng canvas 2D rồi dán lên vải: tên giải thật to, tên cuộc thi ở dưới. Cuộc thi lớn thì ngược lại: tên cuộc thi to, viền và chữ vàng
  const TIER = { nhat: ["#f7c65f", "#c67a14", "#2c0d03"], nhi: ["#e9e2de", "#a19491", "#1d0d0e"], ba: ["#e79c63", "#a4522a", "#240c05"], kk: ["#dc2439", "#7c0f1d", "#ffece6"] };
  function paintFlags() {
    const w = 512, h = 332, cols = Math.min(2, flags.length), rows = Math.ceil(flags.length / 2), c = document.createElement("canvas"); c.width = w * cols; c.height = h * rows;
    const g = c.getContext("2d"), font = (px, k) => `${k} ${px}px "Big Shoulders","Arial Narrow","Roboto Condensed",Impact,sans-serif`;
    const fit = (s, k, W, H) => { g.font = font(100, k); const m = g.measureText(s); return Math.min(W / m.width, H / (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent)) * 100; };
    flags.forEach((f, i) => {
      const [hi, lo, ink] = f.major ? ["#e01a33", "#7a0a1a", "#ffe3a6"] : TIER[f.tier] || TIER.kk, big = f.major ? f.name : f.big, sub = f.major ? f.big : f.name, X = i % 2 * w, Y = (i >> 1) * h, gr = g.createLinearGradient(0, Y, 0, Y + h);
      g.save(); g.beginPath(); g.rect(X, Y, w, h); g.clip(); gr.addColorStop(0, hi); gr.addColorStop(1, lo); g.fillStyle = gr; g.fillRect(X, Y, w, h);
      g.globalAlpha = .07; g.fillStyle = ink; for (let y = 0; y < h; y += 6) g.fillRect(X, Y + y, w, 2);
      if (f.major) { g.globalAlpha = 1; g.strokeStyle = "#f6bf54"; g.lineWidth = 15; g.strokeRect(X + 7, Y + 7, w + 20, h - 14); g.lineWidth = 3; g.strokeRect(X + 25, Y + 25, w, h - 50); }
      else { g.globalAlpha = .55; g.strokeStyle = ink; g.lineWidth = 4; g.strokeRect(X + 16, Y + 16, w, h - 32); }
      g.globalAlpha = 1; g.textAlign = "left"; g.textBaseline = "alphabetic";
      const put = (s, k, x, y, W, H) => { const px = fit(s, k, W, H); g.font = font(px, k); const m = g.measureText(s), a = m.actualBoundingBoxAscent, d = m.actualBoundingBoxDescent; g.fillText(s, x, y + (H - a - d) / 2 + a); };
      const words = big.split(" "), one = fit(big, 800, 350, 178), two = words.length > 1 ? Math.min(...words.map(s => fit(s, 800, 350, 84))) : 0;
      if (two > one) { put(words[0], 800, X + 42, Y + 34, 350, 84); put(words.slice(1).join(" "), 800, X + 42, Y + 130, 350, 84); } else put(big, 800, X + 42, Y + 34, 350, 178);
      g.globalAlpha = f.major ? 1 : .85; put(sub.toUpperCase(), 700, X + 42, Y + 238, 352, f.major ? 42 : 48); g.restore();
    });
    gl.bindTexture(gl.TEXTURE_2D, flTex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
    [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v));
    const x = gl.getExtension("EXT_texture_filter_anisotropic"); if (x) gl.texParameteri(gl.TEXTURE_2D, x.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    flGrid = [cols, rows]; dirty = 2;
  }
  // Lá đầu tiên cắm ở góc thành quay ra phía trước, các lá sau toả đều sang hai bên
  let front = 0;
  const flagSlot = i => front + (i % 2 ? 1 : -1) * Math.ceil(i / 2), flagSize = (i, fs) => fs * (flags[i] && flags[i].major ? BIG : 1);

  /* ── Trạng thái & vòng lặp vẽ ──────────────────────────────────────────── */
  const SEV = { critical: [1, .13, .15], high: [1, .33, .10], moderate: [1, .60, .16], low: [.35, .95, .72] };
  const SAFE = [.30, .92, .72];

  const Fort = window.Fort = { ok: false, onFrame: null, stats: { ms: 0, q: 1 } };
  let gl, cv, prog = {}, P, M, items = [], nB = 0;
  let vaoM, vaoP, vaoG, vaoE, shTex, shFbo, nProbe = 0, nEmber = 0;
  let raf = 0, last = 0, clock = 0, pclock = 0, rise = 0, riseTo = 0, asleep = false, still = false, coarse = false;
  let W = 0, H = 0, dpr = 1, scaleQ = 1, slow = 0, fast = 0, lastShadowKey = "", siegeLeft = 0, idle = 0, dirty = 2;
  let patched = 0, patchTo = 0, focus = -1, spot = -1;
  const glow = [], open = [];
  const cam = { az: .6, el: .5, dist: 12, tx: 0, ty: .3, tz: 0, sx: 0, sy: 0, fov: .62, fade0: 5, fade1: 11, fs: .56 };
  const goal = Object.assign({}, cam), vel = {};
  const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  let VP = null, camPos = [0, 0, 0], flags = [], flKey = "", flTex, flGrid = [1, 1], vaoF, nFlagV = 0, upTo = 1, upAt = -9, wind = null;
  const fly = new Float32Array(MAX_F * 2);                     // từng lá: độ kéo cờ, cỡ cờ

  function compile(vs, fs) {
    const p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([t, src]) => {
      const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error("fort shader: " + gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    });
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error("fort link: " + gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i), k = a.name.replace("[0]", ""); u[k] = gl.getUniformLocation(p, a.name); }
    return { p, u };
  }
  function buffer(data) { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; }
  function attr(loc, size, stride, off, div) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride * 4, off * 4); if (div) gl.vertexAttribDivisor(loc, div); }

  function setup() {
    const hi = !coarse;
    prog.m = compile(VS, FS(hi ? 2 : 1)); prog.d = compile(VS_D, FS_D); prog.p = compile(VS_P, FS_P); prog.g = compile(VS_G, FS_G); prog.e = compile(VS_E, FS_E); prog.f = compile(VS_F, FS_F);

    vaoM = gl.createVertexArray(); gl.bindVertexArray(vaoM); buffer(M.data);
    attr(0, 3, STRIDE, 0); attr(1, 3, STRIDE, 3); attr(2, 2, STRIDE, 6); attr(3, 4, STRIDE, 8);

    const quad = new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1]);
    nProbe = hi ? 620 : 380;
    const pr = new Float32Array(nProbe * 8), R = P.R;
    for (let i = 0; i < nProbe; i++) {
      const hot = nB && i % 5 === 0, b = hot ? (i / 5) % nB : -1;
      const a = hot ? Math.atan2(M.breaches[b].z, M.breaches[b].x) + (Math.random() - .5) * .5 : Math.random() * TAU;
      pr.set([a, R + 6 + Math.random() * 6, M.hit(a), Math.random(), .10 + Math.random() * .12, .28 + Math.random() * .5, b, (Math.random() - .5) * .35], i * 8);
    }
    vaoP = gl.createVertexArray(); gl.bindVertexArray(vaoP); buffer(quad); attr(0, 2, 2, 0); buffer(pr); attr(1, 4, 8, 0, 1); attr(2, 4, 8, 4, 1);
    vaoG = gl.createVertexArray(); gl.bindVertexArray(vaoG); buffer(quad); attr(0, 2, 2, 0);

    nEmber = nB * (hi ? 46 : 26);
    const em = new Float32Array(Math.max(1, nEmber) * 4);
    for (let i = 0; i < nEmber; i++) em.set([i % nB, Math.random(), Math.random(), Math.random()], i * 4);
    vaoE = gl.createVertexArray(); gl.bindVertexArray(vaoE); buffer(em); attr(0, 4, 4, 0);
    const fm = flagMesh(), fi = new Float32Array(MAX_F * 4), fr = P.R - .64;
    for (let i = 0; i < MAX_F; i++) { const a = flagSlot(i) * TAU / P.n; fi.set([Math.cos(a) * fr, Math.sin(a) * fr, i * 1.9, i], i * 4); }
    vaoF = gl.createVertexArray(); gl.bindVertexArray(vaoF); buffer(fm); attr(0, 4, 4, 0); buffer(fi); attr(1, 4, 4, 0, 1); nFlagV = fm.length / 4;
    flTex = gl.createTexture(); if (flags.length) paintFlags();
    gl.bindVertexArray(null);

    const S = 1024;
    shTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, shTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, S, S);
    [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]].forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v));
    shFbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, shFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shTex, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    lastShadowKey = "";
  }

  function resize() {
    const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
    dpr = Math.min(window.devicePixelRatio || 1, coarse ? 1.75 : 2) * scaleQ;
    W = Math.max(1, Math.round(w * dpr)); H = Math.max(1, Math.round(h * dpr));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    dirty = 2;
  }

  // Lò xo tắt dần tới hạn: camera bám theo mục tiêu mà không giật
  function spring(k, dt, w) {
    const x = cam[k] - goal[k], v = vel[k] || 0, e = Math.exp(-w * dt), c = (v + w * x) * dt;
    cam[k] = goal[k] + (x + c) * e; vel[k] = (v - w * c) * e;
    return Math.abs(cam[k] - goal[k]) + Math.abs(vel[k]);
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (asleep || document.hidden) { last = now; return; }
    idle += now - last;
    if (coarse && idle > 5000 && siegeLeft <= 0 && (frame.odd = !frame.odd)) return;     // máy cầm tay đứng yên: 30fps là đủ
    const dt = Math.min(.05, (now - last) / 1000 || .016), raw = now - last; last = now;

    let moving = 0;
    for (const k in goal) moving += spring(k, dt, 4.2);
    ptr.x += (ptr.tx - ptr.x) * Math.min(1, dt * 4); ptr.y += (ptr.ty - ptr.y) * Math.min(1, dt * 4);
    if (rise !== riseTo) { rise = still ? riseTo : Math.min(riseTo, rise + dt / 1.9); moving = 1; }
    patched += (patchTo - patched) * (still ? 1 : Math.min(1, dt * 3.4));
    if (Math.abs(patched - patchTo) > .002) moving = 1;
    if (still && moving < .0004 && dirty <= 0) return;
    dirty--;

    clock += dt; if (siegeLeft > 0) siegeLeft -= dt;
    pclock += dt * (siegeLeft > 0 ? 1.9 : 1);
    for (let i = 0; i < nB; i++) {
      const it = items[i], born = clamp((rise - .62) * 4.4 - i * .16, 0, 1), on = it.dim ? .16 : focus >= 0 ? (focus === i ? 1.45 : .42) : spot < 0 ? 1 : spot === i ? 1.42 : .84;
      glow[i] = lerp(glow[i] || 0, on * born * (.42 + it.score * .075) * (1 - patched * .78), still ? 1 : Math.min(1, dt * 6));
      open[i] = born * (.34 + it.score * .078) * (1 - patched * .985);
    }
    for (let i = 0; i < flags.length; i++) {
      const to = upTo && (still || clock - upAt >= i * .32) ? clamp((rise - .8) * 9 - i * .3, 0, 1) : 0, v = fly[i * 2]; fly[i * 2] = still ? to : v + clamp(to - v, -dt * 1.3, dt * .62);
      if (fly[i * 2] !== to) moving = 1; fly[i * 2 + 1] = flagSize(i, cam.fs);
    }
    if (wind === null || still) wind = cam.az; else { let d = cam.az - wind; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; wind += d * Math.min(1, dt * 1.5); }
    draw(dt);
    tune(raw);
    if (Fort.onFrame) Fort.onFrame(now);
  }

  // Tự hạ độ phân giải khi máy đuối, nâng lại khi dư sức
  function tune(ms) {
    if (still || rise < 1 || ms > 120) return;
    Fort.stats.ms += (ms - Fort.stats.ms) * .06;
    if (ms > 23) { slow++; fast = Math.max(0, fast - 2); } else { fast++; slow = Math.max(0, slow - 1); }
    if (slow > 26 && scaleQ > .52) { scaleQ = Math.max(.5, scaleQ * .82); slow = fast = 0; resize(); }
    else if (slow > 26) slow = 0;
    Fort.stats.q = scaleQ;
  }

  function draw() {
    const asp = W / H, drift = still ? 0 : Math.sin(clock * .13) * .10;
    const az = cam.az + drift + ptr.x * .16, el = clamp(cam.el - ptr.y * .07, .06, 1.53);
    const T = [cam.tx, cam.ty, cam.tz], ce = Math.cos(el);
    camPos = [T[0] + Math.cos(az) * ce * cam.dist, T[1] + Math.sin(el) * cam.dist, T[2] + Math.sin(az) * ce * cam.dist];
    const up = el > 1.45 ? [-Math.cos(az), 0, -Math.sin(az)] : [0, 1, 0];
    const V = lookAt(camPos, T, up);
    VP = mul(perspective(cam.fov, asp, .5, 60, -cam.sx, -cam.sy), V);

    const la = az + 1.75 + ptr.x * .85 + (still ? 0 : Math.sin(clock * .21) * .22), le = .50 + ptr.y * .16 + (still ? 0 : Math.sin(clock * .17) * .05);
    const Ld = [Math.cos(la) * Math.cos(le), Math.sin(le), Math.sin(la) * Math.cos(le)], sr = P.R + 1.9;
    const SM = mul(ortho(sr, 1, 40), lookAt([Ld[0] * 20, Ld[1] * 20, Ld[2] * 20], [0, 0, 0], [0, 1, 0]));

    const br = new Float32Array(MAX_B), b4 = new Float32Array(MAX_B * 4), bc = new Float32Array(MAX_B * 3);
    for (let i = 0; i < nB; i++) {
      const b = M.breaches[i], c = SEV[items[i].sev] || SEV.high;
      br[i] = open[i]; b4.set([b.x - b.nx * .05, b.y * Math.min(1, rise * 1.2), b.z - b.nz * .05, glow[i]], i * 4);
      for (let k = 0; k < 3; k++) bc[i * 3 + k] = lerp(c[k], SAFE[k], patched);
    }

    // 1. Bản đồ bóng (chỉ vẽ lại khi có gì đổi)
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
    const key = la.toFixed(3) + le.toFixed(3) + rise.toFixed(3) + br.join();
    if (key !== lastShadowKey) {
      lastShadowKey = key;
      gl.bindFramebuffer(gl.FRAMEBUFFER, shFbo); gl.viewport(0, 0, 1024, 1024); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(prog.d.p); gl.uniformMatrix4fv(prog.d.u.u_vp, false, SM); gl.uniform1fv(prog.d.u.u_br, br); gl.uniform1f(prog.d.u.u_rise, rise); gl.uniform1f(prog.d.u.u_R, P.R);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.6, 3); gl.bindVertexArray(vaoM); gl.drawArrays(gl.TRIANGLES, 0, M.count); gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    // 2. Toà thành
    gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    let u = prog.m.u; gl.useProgram(prog.m.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, shTex); gl.uniform1i(u.u_sh, 0);
    gl.uniformMatrix4fv(u.u_vp, false, VP); gl.uniformMatrix4fv(u.u_sm, false, SM);
    gl.uniform3fv(u.u_cam, camPos); gl.uniform3fv(u.u_L, Ld);
    gl.uniform3f(u.u_key, lerp(1, .74, patched), lerp(.50, .80, patched), lerp(.47, .76, patched));
    gl.uniform1fv(u.u_br, br); gl.uniform4fv(u.u_b, b4); gl.uniform3fv(u.u_bc, bc); gl.uniform1i(u.u_n, nB);
    gl.uniform1f(u.u_R, P.R); gl.uniform1f(u.u_rise, rise); gl.uniform1f(u.u_safe, patched); gl.uniform1f(u.u_t, clock); gl.uniform1f(u.u_px, Math.max(1, dpr * .75));
    gl.uniform1f(u.u_scan, still ? -9 : (clock % 7.5) / 7.5 * (P.R + 12) - 1); gl.uniform2f(u.u_fade, P.R + cam.fade0, P.R + cam.fade1);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(vaoM); gl.drawArrays(gl.TRIANGLES, 0, M.count);

    // 3. Cờ
    if (flags.length && (fly[0] > .001 || upTo)) {
      u = prog.f.u; gl.useProgram(prog.f.p); gl.bindTexture(gl.TEXTURE_2D, flTex); gl.uniform1i(u.u_tx, 0); gl.uniform2fv(u.u_grid, flGrid);
      gl.uniformMatrix4fv(u.u_vp, false, VP); gl.uniform3fv(u.u_cam, camPos); gl.uniform3fv(u.u_L, Ld); gl.uniform3f(u.u_key, lerp(1, .74, patched), lerp(.62, .80, patched), lerp(.56, .76, patched));
      gl.uniform1f(u.u_t, clock); gl.uniform1f(u.u_wind, wind); gl.uniform1f(u.u_lum, lerp(.8, 1, clamp((cam.fs - .55) / .45, 0, 1))); gl.uniform2fv(u.u_f, fly); gl.bindVertexArray(vaoF); gl.drawArraysInstanced(gl.TRIANGLES, 0, nFlagV, flags.length);
    }

    // 4. Ánh sáng cộng dồn
    gl.depthMask(false); gl.blendFunc(gl.ONE, gl.ONE);
    if (!still) {
      u = prog.p.u; gl.useProgram(prog.p.p); gl.uniformMatrix4fv(u.u_vp, false, VP); gl.uniform2f(u.u_res, W, H); gl.uniform1f(u.u_t, pclock);
      gl.uniform1fv(u.u_br, br); gl.uniform1f(u.u_w, dpr * 1.7); gl.uniform1f(u.u_rise, clamp(rise * 3 - 2, 0, 1)); gl.uniform4fv(u.u_b, b4);
      gl.bindVertexArray(vaoP); const c = siegeLeft > 0 ? nProbe : Math.round(nProbe * .26);
      gl.uniform1i(u.u_mode, 0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, c);
      gl.uniform1i(u.u_mode, 1); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, c);
      if (nEmber) {
        u = prog.e.u; gl.useProgram(prog.e.p); gl.uniformMatrix4fv(u.u_vp, false, VP); gl.uniform4fv(u.u_b, b4); gl.uniform3fv(u.u_bc, bc);
        gl.uniform1f(u.u_t, clock); gl.uniform1f(u.u_ps, dpr); gl.bindVertexArray(vaoE); gl.drawArrays(gl.POINTS, 0, nEmber);
      }
    }
    if (nB) {
      u = prog.g.u; gl.useProgram(prog.g.p); gl.uniformMatrix4fv(u.u_vp, false, VP); gl.uniform4fv(u.u_b, b4); gl.uniform3fv(u.u_bc, bc);
      gl.uniform3f(u.u_rt, V[0], V[4], V[8]); gl.uniform3f(u.u_up, V[1], V[5], V[9]); gl.uniform3fv(u.u_cam, camPos); gl.uniform1f(u.u_t, clock);
      gl.bindVertexArray(vaoG); gl.uniform1i(u.u_mode, 1); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nB);
      gl.uniform1i(u.u_mode, 0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nB);
    }
    gl.depthMask(true); gl.bindVertexArray(null);
  }

  /* ── API ───────────────────────────────────────────────────────────────── */
  Fort.init = function (canvas, list, opt) {
    cv = canvas; items = list.slice(0, MAX_B).map(x => ({ score: x.score, sev: x.sev })); nB = items.length;
    coarse = matchMedia("(pointer:coarse)").matches || innerWidth < 720;
    still = matchMedia("(prefers-reduced-motion:reduce)").matches;
    P = plan(clamp(nB, 5, MAX_B)); M = buildMesh(P); Fort.R = P.R; Fort.n = P.n; front = opt && opt.front || 0;
    if (opt && opt.planOnly) return false;
    gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: true, powerPreference: "high-performance", failIfMajorPerformanceCaveat: false });
    if (!gl) return false;
    try { setup(); } catch (err) { console.warn(err); return false; }
    resize(); new ResizeObserver(resize).observe(canvas);
    canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); cancelAnimationFrame(raf); Fort.ok = false; });
    canvas.addEventListener("webglcontextrestored", () => { try { setup(); Fort.ok = true; dirty = 2; last = performance.now(); raf = requestAnimationFrame(frame); } catch (e) { } });
    addEventListener("pointermove", e => { if (e.pointerType === "touch") return; ptr.tx = e.clientX / innerWidth * 2 - 1; ptr.ty = e.clientY / innerHeight * 2 - 1; }, { passive: true });
    ["scroll", "pointerdown", "touchmove", "resize"].forEach(t => addEventListener(t, () => { idle = 0; }, { passive: true }));
    for (let i = 0; i < nB; i++) glow[i] = open[i] = 0;
    Fort.ok = true; riseTo = 1; last = performance.now(); raf = requestAnimationFrame(frame);
    return true;
  };
  Fort.pose = function (p, snap) {
    for (const k in p) if (k in goal) goal[k] = p[k];
    // Luôn xoay theo chiều ngắn nhất
    if ("az" in p) { while (goal.az - cam.az > Math.PI) cam.az += TAU; while (goal.az - cam.az < -Math.PI) cam.az -= TAU; }
    if (snap || still) for (const k in goal) { cam[k] = goal[k]; vel[k] = 0; }
    dirty = 2;
  };
  Fort.breachAngle = i => Math.atan2(M.breaches[i].z, M.breaches[i].x);
  Fort.breachPos = i => M.breaches[i];
  Fort.spot = i => { if (i === spot) return; spot = i; dirty = 30; };            // nhấn nhẹ một vết nứt, các vết khác chỉ dịu đi chút ít
  Fort.focus = i => { focus = i === null || i === undefined ? -1 : i; dirty = 30; };
  Fort.put = (i, x) => { if (items[i].score === x.score && items[i].sev === x.sev) return; items[i] = { score: x.score, sev: x.sev }; dirty = 60; };
  Fort.dim = fn => { items.forEach((it, i) => { it.dim = fn ? !fn(i) : false; }); dirty = 30; };
  Fort.patch = on => { patchTo = on ? 1 : 0; dirty = 60; };
  Fort.isPatched = () => patchTo === 1;
  Fort.siege = s => { siegeLeft = s || 9; idle = 0; };
  Fort.rebuild = () => { rise = 0; };
  // Mỗi góc thành một lá, thành có bao nhiêu góc thì cắm được bấy nhiêu lá. Chữ không đổi thì không vẽ lại
  Fort.flags = (list, again) => { const k = JSON.stringify(list); if (k === flKey && !again) return; flKey = k; flags = list.slice(0, Math.min(MAX_F, P.n)); if (gl && flTex && flags.length && !gl.isContextLost()) paintFlags(); };
  Fort.hoist = on => { const v = on ? 1 : 0; if (v === upTo) return; upTo = v; upAt = clock; dirty = 60; };   // kéo lên lần lượt từng lá, hạ xuống cùng lúc
  Fort.flagAngle = i => flagSlot(i) * TAU / P.n;
  // Bề ngang các lá cờ chiếm trên màn hình khi camera ở vị trí p: -1 là mép trái, 1 là mép phải. Đã chừa phần cờ bay và thành đung đưa
  Fort.flagSpan = p => {
    const n = Math.min(flags.length, MAX_F, P.n), fr = P.R - .64, t = cv.clientHeight / (cv.clientWidth || 1) / Math.tan(p.fov / 2), ce = Math.cos(p.el), se = Math.sin(p.el);
    let l = n ? 9 : 0, r = n ? -9 : 0;
    for (let i = 0; i < n; i++) { const k = flagSize(i, p.fs); for (const d of [-.16, 0, .16]) {
      const a = Fort.flagAngle(i) - p.az - d, x = -Math.sin(a) * fr, z = p.dist - Math.cos(a) * fr * ce - (FY + k * (1 + FH / 2) - p.ty) * se, b = -.09 - d;
      l = Math.min(l, (x - .05) * t / z); r = Math.max(r, (x + FW * k * Math.cos(b)) * t / (z - FW * k * Math.sin(b) * ce));
    } }
    return [l, r];
  };
  // Phép chiếu ra px màn hình khi camera đứng ở p, có thể lệch thêm (da, de). Dùng để xếp chỗ trước khi camera bay tới
  Fort.view = (p, da, de) => {
    const az = p.az + (da || 0), el = p.el + (de || 0), ce = Math.cos(el), w = cv.clientWidth, h = cv.clientHeight, T = [p.tx, p.ty, p.tz];
    const m = mul(perspective(p.fov, w / h, .5, 60, -p.sx, -p.sy), lookAt([T[0] + Math.cos(az) * ce * p.dist, T[1] + Math.sin(el) * p.dist, T[2] + Math.sin(az) * ce * p.dist], T, [0, 1, 0]));
    const at = (x, y, z) => { const q = m[3] * x + m[7] * y + m[11] * z + m[15]; return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / q * .5 + .5) * w, (.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / q * .5) * h]; };
    // Khung chữ nhật quanh từng lá cờ
    at.flags = () => flags.map((_, i) => { const a = Fort.flagAngle(i), r = P.R - .64, k = flagSize(i, p.fs), x = Math.cos(a) * r, z = Math.sin(a) * r, u = at(x, FY + k * (1 + FH), z), v = at(x + Math.sin(az) * FW * k, FY + k * .94, z - Math.cos(az) * FW * k); return [u[0], u[1], v[0], v[1]]; });
    return at;
  };
  Fort.sleep = on => { if (asleep && !on) { last = performance.now(); idle = 0; dirty = 2; } asleep = on; };
  // Toạ độ màn hình (px CSS) của vết nứt i, ở độ cao h phía trên nó
  Fort.project = function (i, h) {
    if (!VP) return null;
    const b = M.breaches[i], x = b.x, y = (b.y + (h || 0)), z = b.z, m = VP;
    const w = m[3] * x + m[7] * y + m[11] * z + m[15]; if (w <= .01) return null;
    const px = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w, py = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w;
    const l = Math.hypot(b.x, b.z), cl = Math.hypot(camPos[0], camPos[2]) || 1;
    return { x: (px * .5 + .5) * cv.clientWidth, y: (.5 - py * .5) * cv.clientHeight, facing: (b.x * camPos[0] + b.z * camPos[2]) / (l * cl), on: glow[i] || 0 };
  };

  // Bình đồ phẳng dạng SVG path: dùng làm logo, hoạ tiết nền và bản thay thế khi máy không có WebGL2
  Fort.planPaths = function (n, scale) {
    const p = plan(n), m = buildMesh(p), k = scale / (p.R + 1.6);
    const d = (pts, close) => pts.map((q, i) => (i ? "L" : "M") + (q[0] * k).toFixed(1) + " " + (q[1] * k).toFixed(1)).join("") + (close === false ? "" : "Z");
    return {
      wall: d(m.raw), parapet: d(offset(m.raw, -.12)), inner: d(m.inner), ditch: d(m.ditch), glacis: d(m.cw), foot: d(m.foot),
      rav: m.rav.map(r => d([r.r, r.apex, r.l, r.g])), breaches: m.breaches.map(b => [b.x * k, b.z * k]), k
    };
  };
})();
