(function () {
  'use strict';

  var DEG = Math.PI / 180;
  var THIGH = 5, SHIN = 5.5, FOOT = 7.5, UPPER = 4.5, FORE = 5.5, EAR_L = 8.0, EAR_F = 6.6;

  function seatedPose() {
    return {
      hx: -2.5, hy: -8, pitch: 30, spine: 6.9, sq: 1,
      neck: 47, neckL: 6.1, head: 0,
      ear: 0, earF: 0, tail: 0,
      fnx: 7.5, fny: -1.5, ffx: 8.3, ffy: -1.5,
      tnx: 1.3, tny: -1.1, tna: 0, tfx: 1.9, tfy: -1.1, tfa: 0,
      blink: 0, floor: 0
    };
  }

  var FIELDS = Object.keys(seatedPose());

  function copy(p) {
    var o = {};
    for (var i = 0; i < FIELDS.length; i++) o[FIELDS[i]] = p[FIELDS[i]];
    return o;
  }

  function len(x, y) { return Math.sqrt(x * x + y * y); }

  function sdCircle(px, py, c, r) { return len(px - c[0], py - c[1]) - r; }

  function sdEllipse(px, py, c, rx, ry, ang) {
    var dx = px - c[0], dy = py - c[1];
    var ca = Math.cos(ang), sa = Math.sin(ang);
    var qx = dx * ca - dy * sa, qy = dx * sa + dy * ca;
    var k0 = len(qx / rx, qy / ry);
    var k1 = len(qx / (rx * rx), qy / (ry * ry));
    if (k1 < 1e-9) return -Math.min(rx, ry);
    return k0 * (k0 - 1) / k1;
  }

  function sdCapsule(px, py, a, b, ra, rb) {
    var bx = b[0] - a[0], by = b[1] - a[1];
    var l2 = bx * bx + by * by;
    var t = l2 > 0 ? ((px - a[0]) * bx + (py - a[1]) * by) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return len(px - a[0] - bx * t, py - a[1] - by * t) - (ra + (rb - ra) * t);
  }

  function smin(a, b, k) {
    var h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.min(a, b) - h * h * k * 0.25;
  }

  function add(a, b, s) { return [a[0] + b[0] * s, a[1] + b[1] * s]; }

  function ik(root, target, l1, l2, bend) {
    var dx = target[0] - root[0], dy = target[1] - root[1];
    var d = len(dx, dy);
    var dmax = l1 + l2 - 0.01, dmin = Math.abs(l1 - l2) + 0.01;
    var dc = d < dmin ? dmin : d > dmax ? dmax : d;
    var a = Math.atan2(dy, dx);
    var c = (l1 * l1 + dc * dc - l2 * l2) / (2 * l1 * dc);
    c = c < -1 ? -1 : c > 1 ? 1 : c;
    var b = Math.acos(c) * bend;
    var joint = [root[0] + Math.cos(a + b) * l1, root[1] + Math.sin(a + b) * l1];
    var ja = Math.atan2(target[1] - joint[1], target[0] - joint[0]);
    var end = [joint[0] + Math.cos(ja) * l2, joint[1] + Math.sin(ja) * l2];
    if (d <= dmax) end = [target[0], target[1]];
    return { joint: joint, end: end };
  }

  function build(p) {
    var g = {};
    var pa = p.pitch * DEG;
    var fb = [Math.cos(pa), -Math.sin(pa)], db = [Math.sin(pa), Math.cos(pa)];
    var H = [p.hx, p.hy];
    var S = add(H, fb, p.spine);
    var sq = p.sq;
    g.H = H; g.S = S;
    g.hrx = 6.6 * Math.sqrt(sq); g.hry = 6.1 / Math.sqrt(sq);
    g.hang = -(p.pitch - 30) * 0.6 * DEG;
    g.br = 6 * Math.pow(6.9 / p.spine, 0.45);
    var na = (p.pitch + p.neck) * DEG;
    var C = [S[0] + Math.cos(na) * p.neckL, S[1] - Math.sin(na) * p.neckL];
    var ha = p.head * DEG;
    var f = [Math.cos(ha), -Math.sin(ha)], d = [-f[1], f[0]];
    g.C = C; g.f = f; g.d = d; g.ha = ha;
    g.snout = add(add(C, f, 5), d, 1.2);
    g.nose = add(add(C, f, 7.9), d, 0.7);
    g.eye = add(add(C, f, 2.9), d, -0.1);
    var tdir = Math.atan2(-0.24, -0.97) + ((p.pitch - 30) * 0.6 - p.tail) * DEG;
    var tx = Math.cos(tdir), ty = -Math.sin(tdir);
    var hc = Math.cos(g.hang), hs = Math.sin(g.hang);
    var lx = tx * hc - ty * hs, ly = tx * hs + ty * hc;
    var rr = 1 / Math.sqrt((lx / g.hrx) * (lx / g.hrx) + (ly / g.hry) * (ly / g.hry));
    g.tail = [H[0] + tx * (rr + 1.4), H[1] + ty * (rr + 1.4)];
    // ears
    var nb = add(add(C, f, -4), d, -4.3);
    var fbse = add(add(C, f, 1.2), d, -4.6);
    var ean = (p.ear + 16) * DEG, eaf = (p.ear + p.earF - 7) * DEG;
    g.earN = [nb, [nb[0] - Math.sin(ean) * EAR_L, nb[1] - Math.cos(ean) * EAR_L]];
    g.earF = [fbse, [fbse[0] - Math.sin(eaf) * EAR_F, fbse[1] - Math.cos(eaf) * EAR_F]];
    g.earNdir = [-Math.sin(ean), -Math.cos(ean)];
    // forelegs
    var A = add(add(S, fb, 1.5), db, 2.5);
    var Af = add(A, [1, -0.3], 1);
    g.foreN = ik(A, [p.fnx, p.fny], UPPER, FORE, 1); g.foreN.root = A;
    g.foreF = ik(Af, [p.ffx, p.ffy], UPPER, FORE, 1); g.foreF.root = Af;
    // hind legs
    var J = add(add(H, fb, 0.5), db, 1);
    function hind(tx, ty, a) {
      var ar = a * DEG;
      var toe = [tx, ty];
      var heel = [tx - Math.cos(ar) * FOOT, ty + Math.sin(ar) * FOOT];
      var r = ik(J, heel, THIGH, SHIN, -1);
      var dx = toe[0] - heel[0], dy = toe[1] - heel[1];
      return { root: J, knee: r.joint, heel: r.end, toe: [r.end[0] + dx, r.end[1] + dy] };
    }
    g.hindN = hind(p.tnx, p.tny, p.tna);
    g.hindF = hind(p.tfx, p.tfy, p.tfa);
    return g;
  }

  function sdFore(g, leg, px, py) {
    var b = sdCapsule(px, py, leg.joint, leg.end, 1.9, 1.5);
    var pc = [leg.end[0] + 1.0, leg.end[1] + 0.05];
    var c = sdEllipse(px, py, pc, 2.2, 1.5, 0);
    return smin(b, c, 1.2);
  }

  function sdUpperArm(leg, px, py) {
    return sdCapsule(px, py, leg.root, leg.joint, 2.4, 2.0);
  }

  function sdShinFoot(g, leg, px, py) {
    var b = sdCapsule(px, py, leg.knee, leg.heel, 1.8, 1.3);
    var c = sdCapsule(px, py, leg.heel, leg.toe, 1.3, 1.15);
    return smin(b, c, 1.0);
  }

  function sdThigh(g, leg, px, py) {
    return sdCapsule(px, py, leg.root, leg.knee, 3.0, 2.0);
  }

  function sdHead(g, px, py) {
    var h = sdCircle(px, py, g.C, 5.7);
    var s = sdEllipse(px, py, g.snout, 3.3, 2.7, g.ha);
    return smin(h, s, 2.0);
  }

  function sdBody(g, px, py) {
    var a = sdEllipse(px, py, g.H, g.hrx, g.hry, g.hang);
    var b = sdCapsule(px, py, g.H, g.S, g.br * 0.95, g.br);
    var t = sdThigh(g, g.hindN, px, py);
    var u = sdUpperArm(g.foreN, px, py);
    return smin(smin(smin(a, b, 3), t, 1.5), u, 1.5);
  }

  var NEAR_EAR = 1, NEAR_FORE = 2, NEAR_HIND = 3, TAIL = 4, HEAD = 5, BODY = 6,
    FAR_FORE = 7, FAR_HIND = 8, FAR_EAR = 9;

  function owner(g, px, py) {
    if (sdCapsule(px, py, g.earN[0], g.earN[1], 2.0, 2.5) < 0) return NEAR_EAR;
    if (sdFore(g, g.foreN, px, py) < 0) return NEAR_FORE;
    if (sdCircle(px, py, g.tail, 2.6) < 0) return TAIL;
    var h = sdHead(g, px, py), b = sdBody(g, px, py);
    if (h < 0) return HEAD;
    if (smin(h, b, 4.5) < 0) return BODY;
    if (sdShinFoot(g, g.hindN, px, py) < 0) return NEAR_HIND;
    if (sdFore(g, g.foreF, px, py) < 0 || sdUpperArm(g.foreF, px, py) < 0) return FAR_FORE;
    if (sdShinFoot(g, g.hindF, px, py) < 0 || sdThigh(g, g.hindF, px, py) < 0) return FAR_HIND;
    if (sdCapsule(px, py, g.earF[0], g.earF[1], 1.9, 1.7) < 0) return FAR_EAR;
    return 0;
  }

  function bounds(g) {
    var pts = [g.H, g.S, g.C, g.snout, g.tail, g.earN[1], g.earF[1],
      g.foreN.end, g.foreF.end, g.foreN.joint, g.foreF.joint,
      g.hindN.toe, g.hindN.heel, g.hindN.knee, g.hindF.toe, g.hindF.heel, g.hindF.knee];
    var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (var i = 0; i < pts.length; i++) {
      x0 = Math.min(x0, pts[i][0]); x1 = Math.max(x1, pts[i][0]);
      y0 = Math.min(y0, pts[i][1]); y1 = Math.max(y1, pts[i][1]);
    }
    var m = 10;
    return [Math.floor(x0 - m), Math.ceil(x1 + m), Math.floor(y0 - m), Math.ceil(y1 + m)];
  }

  function draw(put, x, y, pose) {
    var g = build(pose);
    var b = bounds(g);
    var i0 = b[0], i1 = b[1], j0 = b[2], j1 = b[3];
    var W = i1 - i0 + 1, Hh = j1 - j0 + 1;
    var grid = new Uint8Array(W * Hh);
    for (var j = j0; j <= j1; j++) {
      for (var i = i0; i <= i1; i++) {
        grid[(j - j0) * W + (i - i0)] = j > pose.floor ? 0 : owner(g, i + 0.5, j - 0.5);
      }
    }
    function at(i, j) {
      if (i < i0 || i > i1 || j < j0 || j > j1) return 0;
      return grid[(j - j0) * W + (i - i0)];
    }
    function isMass(o) { return o === HEAD || o === BODY || o === TAIL; }
    var ex = Math.floor(g.eye[0]), ey = Math.floor(g.eye[1] + 1);
    var nn = g.earNdir;
    for (var j = j0; j <= j1; j++) {
      for (var i = i0; i <= i1; i++) {
        var o = at(i, j);
        if (!o) continue;
        var px = i + 0.5, py = j - 0.5;
        var below = at(i, j + 1), right = at(i + 1, j), dr = at(i + 1, j + 1);
        var slot = 'k5';
        if (o === HEAD || o === BODY) {
          if (!below) {
            slot = (!at(i - 1, j + 1) && !at(i + 1, j + 1) && o === BODY) ? 'k3' : 'k4';
          } else if (!dr && !right) {
            slot = 'k4';
          } else if (!dr && o === BODY) {
            slot = 'k4';
          } else if (o === BODY && (right === NEAR_FORE || below === NEAR_HIND || below === NEAR_FORE)) {
            slot = 'k4';
          } else if (o === BODY && sdHead(g, px - 0.6, py - 1.6) < 0) {
            slot = 'k4';
          }
          if (o === HEAD) {
            if (sdCircle(px, py, g.nose, 1.15) < 0 && !at(i + 1, j - 1) ) slot = 'r2';
          }
        } else if (o === TAIL) {
          if (!below || below === BODY || right === BODY && at(i + 1, j - 1) !== TAIL) slot = 'k4';
        } else if (o === NEAR_FORE || o === NEAR_HIND) {
          if (!below) slot = 'k4';
          else if (!right && !dr) slot = 'k4';
        } else if (o === NEAR_EAR) {
          var e0 = g.earN[0], e1 = g.earN[1];
          var ia = add(add(e0, nn, 1.0), [g.f[0], g.f[1]], 0.7);
          var ib = add(add(e1, nn, -0.7), [g.f[0], g.f[1]], 0.7);
          if (sdCapsule(px, py, ia, ib, 0.95, 1.0) < 0) {
            var t = ((px - e0[0]) * nn[0] + (py - e0[1]) * nn[1]) / EAR_L;
            slot = t > 0.72 ? 'r3' : 'r2';
          }
        } else if (o === FAR_FORE || o === FAR_HIND) {
          slot = (!below || (!right && !dr)) ? 'k3' : 'k4';
        } else if (o === FAR_EAR) {
          slot = (!right || !dr) ? 'k3' : 'k4';
        }
        put(x + i, y + j, slot);
      }
    }
    // eye
    var eyeCells = pose.blink ? [[-1, 1], [0, 1], [1, 1]] :
      [[0, -1], [1, -1], [-1, 0], [0, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
    for (var k = 0; k < eyeCells.length; k++) {
      var ci = ex + eyeCells[k][0], cj = ey + eyeCells[k][1];
      if (at(ci, cj) === HEAD) put(x + ci, y + cj, pose.blink ? 'k3' : 'k0');
    }
  }

  // ---- interpolation ----
  function monotone(xs, ys, x) {
    var n = xs.length;
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    var k = 0;
    while (k < n - 2 && x > xs[k + 1]) k++;
    function slope(i) {
      if (i <= 0 || i >= n - 1) return 0;
      var d0 = (ys[i] - ys[i - 1]) / (xs[i] - xs[i - 1]);
      var d1 = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
      if (d0 * d1 <= 0) return 0;
      return 2 / (1 / d0 + 1 / d1);
    }
    var h = xs[k + 1] - xs[k];
    var t = (x - xs[k]) / h;
    var m0 = slope(k) * h, m1 = slope(k + 1) * h;
    var t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[k] + (t3 - 2 * t2 + t) * m0 +
      (-2 * t3 + 3 * t2) * ys[k + 1] + (t3 - t2) * m1;
  }

  function track(keys) {
    var xs = [], ys = [];
    for (var i = 0; i < keys.length; i++) { xs.push(keys[i][0]); ys.push(keys[i][1]); }
    return function (x) { return monotone(xs, ys, x); };
  }

  function timeline(keys) {
    var full = [];
    var cur = seatedPose();
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var p = copy(cur);
      for (var f in k[1]) if (Object.prototype.hasOwnProperty.call(k[1], f) && f.charAt(0) !== '_') p[f] = k[1][f];
      bodyRel(p, k[1]);
      full.push([k[0], p]);
      cur = p;
    }
    var tracks = {};
    for (var n = 0; n < FIELDS.length; n++) {
      var name = FIELDS[n];
      tracks[name] = track(full.map(function (e) { return [e[0], e[1][name]]; }));
    }
    return function (u) {
      var o = {};
      for (var n = 0; n < FIELDS.length; n++) o[FIELDS[n]] = tracks[FIELDS[n]](u);
      return o;
    };
  }

  // Limb targets given in the body frame: _fore [dx, dy] from the shoulder,
  // _hind [dx, dy, footAngle] from the hip, both rotated by pitch.
  function bodyRel(p, k) {
    var pa = p.pitch * DEG;
    var fb = [Math.cos(pa), -Math.sin(pa)], db = [Math.sin(pa), Math.cos(pa)];
    var S = [p.hx + fb[0] * p.spine, p.hy + fb[1] * p.spine];
    if (k._fore) {
      var a = k._fore;
      p.fnx = S[0] + fb[0] * a[0] + db[0] * a[1];
      p.fny = S[1] + fb[1] * a[0] + db[1] * a[1];
      var b = k._foreF || [a[0] - 1.5, a[1] + 0.5];
      p.ffx = S[0] + fb[0] * b[0] + db[0] * b[1];
      p.ffy = S[1] + fb[1] * b[0] + db[1] * b[1];
    }
    if (k._hind) {
      var h = k._hind;
      p.tnx = p.hx + fb[0] * h[0] + db[0] * h[1];
      p.tny = p.hy + fb[1] * h[0] + db[1] * h[1];
      p.tna = p.pitch + h[2];
      var hf = k._hindF || [h[0] + 1.2, h[1] - 0.6, h[2] + 6];
      p.tfx = p.hx + fb[0] * hf[0] + db[0] * hf[1];
      p.tfy = p.hy + fb[1] * hf[0] + db[1] * hf[1];
      p.tfa = p.pitch + hf[2];
    }
  }

  var CROUCH = { hx: -2.3, hy: -6.8, pitch: 23, spine: 7.1, sq: 1.12, neck: 49, head: -4 };

  function merge(a, b) {
    var o = {};
    for (var k in a) o[k] = a[k];
    for (var k2 in b) o[k2] = b[k2];
    return o;
  }

  var HOP_KEYS = [
    [0.00, merge(CROUCH, { ear: 0, tail: 0 })],
    [0.10, { hx: -2.8, hy: -5.7, pitch: 16, spine: 7.4, sq: 1.24, neck: 48, head: -8 }],
    [0.16, { floor: 0, hx: 3, hy: -9.5, pitch: 30, spine: 8.8, sq: 0.95, neck: 35, head: 12, fnx: 10.5, fny: -4.5, ffx: 10, ffy: -3.2,
      tnx: 1.4, tny: -1.0, tna: -48, tfx: 2.0, tfy: -1.0, tfa: -44 }],
    [0.22, { floor: 1, hx: 9.5, hy: -12, pitch: 36, spine: 9.6, sq: 0.86, neck: 25, head: 22,
      _fore: [5.5, 1.5], tnx: 1.2, tny: -0.9, tna: -110, tfx: 1.8, tfy: -0.9, tfa: -104 }],
    [0.32, { floor: 60, hx: 8, hy: -12.5, pitch: 26, spine: 10, sq: 0.84, neck: 18, head: 14,
      _fore: [8, 3.5], _hind: [-15, 3.5, -170] }],
    [0.42, { hx: 6, hy: -12.5, pitch: 12, spine: 9.8, sq: 0.86, neck: 20, head: 4,
      _fore: [8.5, 4.5], _hind: [-14, 5, -175] }],
    [0.52, { hx: 3.5, hy: -12, pitch: 0, spine: 9, sq: 0.94, neck: 28, head: -4,
      _fore: [7.5, 6.5], _hind: [-6, 9, -150] }],
    [0.64, { hx: 1, hy: -11.5, pitch: -14, spine: 8.6, sq: 0.97, neck: 40, head: -10,
      _fore: [4, 7.5], _hind: [2, 8, -40] }],
    [0.74, { floor: 60, hx: -2, hy: -11, pitch: -24, spine: 9.2, sq: 0.95, neck: 52, head: -12,
      _fore: [3.5, 9], _hind: [4, 6.5, 0] }],
    [0.80, { floor: 1, hx: -4.5, hy: -10.5, pitch: -22, spine: 9.4, sq: 0.97, neck: 60, head: -10,
      fnx: 7.5, fny: -1.5, ffx: 8.3, ffy: -1.5, _hind: [4, 6, 10] }],
    [0.86, { floor: 0, hx: -3.2, hy: -7.0, pitch: 6, spine: 8.0, sq: 1.12, neck: 44, head: -12,
      tnx: 1.3, tny: -1.1, tna: 0, tfx: 1.9, tfy: -1.1, tfa: 0 }],
    [0.92, { hx: -2.6, hy: -5.6, pitch: 15, spine: 7.4, sq: 1.26, neck: 47, head: -10 }],
    [1.00, merge(CROUCH, { ear: 0, tail: 0 })]
  ];

  var hopBody = timeline(HOP_KEYS);

  // Ears (world angle, + = swept back) and tail lag the body and overshoot.
  var earTrack = track([
    [-0.08, -14], [0.00, 0], [0.10, 18], [0.16, 24], [0.22, 40], [0.32, 74], [0.44, 84],
    [0.54, 74], [0.64, 50], [0.74, 26], [0.80, 16], [0.86, -10], [0.91, -26], [0.96, -14], [1.00, 0], [1.08, 18]
  ]);
  var tailTrack = track([
    [-0.08, 12], [0.00, 0], [0.10, -16], [0.18, -6], [0.24, 24], [0.34, 40], [0.50, 18],
    [0.66, -10], [0.80, -24], [0.86, 14], [0.91, 34], [0.96, 14], [1.00, 0], [1.08, -16]
  ]);

  function wrapEval(tr, u) {
    if (u < 0) u += 1;
    return tr(u);
  }

  function travelLift(u) {
    var a = 0.22, b = 0.80;
    if (u <= a) return [0, 0];
    if (u >= b) return [1, 0];
    var s = (u - a) / (b - a);
    var k = 0.5;
    var tr = s - k * Math.sin(2 * Math.PI * s) / (2 * Math.PI);
    return [tr, 4 * s * (1 - s)];
  }

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

  function hop(u) {
    u = clamp01(+u || 0);
    var p = hopBody(u);
    p.ear = wrapEval(earTrack, u);
    p.earF = wrapEval(earTrack, u - 0.045) - p.ear;
    p.tail = wrapEval(tailTrack, u);
    p.blink = 0;
    var tl = travelLift(u);
    return { travel: tl[0], lift: tl[1], pose: p };
  }

  var SETTLE_KEYS = [
    [0.00, merge(CROUCH, {})],
    [0.30, { hx: -2.6, hy: -8.6, pitch: 34, spine: 7.1, sq: 0.94, neck: 45, head: 3 }],
    [0.55, { hx: -2.5, hy: -7.8, pitch: 28.5, spine: 6.85, sq: 1.02, neck: 47, head: -1 }],
    [0.80, { hx: -2.5, hy: -8.1, pitch: 30.5, spine: 6.9, sq: 1.0, neck: 47, head: 0.3 }],
    [1.00, seatedPose()]
  ];
  var settleBody = timeline(SETTLE_KEYS);
  var settleEar = track([[0, 0], [0.18, -22], [0.42, 10], [0.64, -4], [0.82, 1.5], [1, 0]]);
  var settleTail = track([[0, 0], [0.2, 18], [0.45, -6], [0.7, 3], [1, 0]]);

  function settle(v) {
    v = clamp01(+v || 0);
    var p = settleBody(v);
    p.ear = settleEar(v);
    p.earF = settleEar(Math.max(0, v - 0.06)) - p.ear;
    p.tail = settleTail(v);
    p.blink = 0;
    return p;
  }

  function idle(tMs) {
    var t = Math.max(0, +tMs || 0);
    var p = seatedPose();
    // breathing: 3.6 s cycle, chest up for the middle third
    var bp = (t % 3600) / 3600;
    if (bp >= 0.35 && bp < 0.8) { p.spine += 0.45; p.hy -= 0.25; p.sq = 0.97; }
    // ear flick every 5.3 s: back, forward, home
    var fp = t % 5300;
    if (fp >= 4200 && fp < 4320) { p.ear = 18; p.earF = -18; }
    else if (fp >= 4320 && fp < 4480) { p.ear = -8; p.earF = 8; }
    // blink every 4.1 s for 130 ms
    var kp = t % 4100;
    if (kp >= 2500 && kp < 2630) p.blink = 1;
    return p;
  }

  globalThis.Rabbit = {
    draw: draw,
    seated: seatedPose,
    idle: idle,
    hop: hop,
    settle: settle
  };
})();
