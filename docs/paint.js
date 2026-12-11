// MangaThai: วาดภาษาไทยลงในช่องคำพูด (ลบตัวอักษรเดิมด้วยสีพื้นของช่อง)
'use strict';

const seg = (typeof Intl !== 'undefined' && Intl.Segmenter) ? new Intl.Segmenter('th', { granularity: 'word' }) : null;
function tokens(t) { return seg ? Array.from(seg.segment(t), (s) => s.segment) : Array.from(t); }

function wrap(ctx, text, maxW) {
  const lines = [];
  for (const para of text.split('\n')) {
    let cur = '';
    for (let tok of tokens(para)) {
      if (ctx.measureText(cur + tok).width <= maxW || !cur.trim()) {
        cur += tok;
      } else {
        lines.push(cur.trim());
        cur = tok.replace(/^\s+/, '');
      }
      // คำเดียวยาวเกินกล่อง: ตัดเป็นตัวอักษร
      while (ctx.measureText(cur).width > maxW && cur.length > 1) {
        let k = cur.length - 1;
        while (k > 1 && ctx.measureText(cur.slice(0, k)).width > maxW) k--;
        lines.push(cur.slice(0, k));
        cur = cur.slice(k);
      }
    }
    if (cur.trim()) lines.push(cur.trim());
  }
  return lines;
}


function sampleColors(ctx, x, y, w, h, cw, chh) {
  const m = Math.max(3, Math.round(Math.min(w, h) * 0.12));
  const L = Math.max(0, Math.floor(x - m)), T = Math.max(0, Math.floor(y - m));
  const R = Math.min(cw - 1, Math.ceil(x + w + m)), B = Math.min(chh - 1, Math.ceil(y + h + m));
  const rw = R - L + 1, rh = B - T + 1;
  if (rw < 4 || rh < 4) return { bg: '#ffffff', fg: '#111111', u: 1 };
  const d = ctx.getImageData(L, T, rw, rh).data;
  const px = (xx, yy) => { const o = ((yy - T) * rw + (xx - L)) * 4; return [d[o], d[o + 1], d[o + 2]]; };
  const qk = (p) => ((p[0] >> 4) << 8) | ((p[1] >> 4) << 4) | (p[2] >> 4);
  const dominant = (pts) => {
    const hist = new Map();
    for (const p of pts) {
      const q = qk(p), e = hist.get(q) || [0, 0, 0, 0];
      e[0]++; e[1] += p[0]; e[2] += p[1]; e[3] += p[2];
      hist.set(q, e);
    }
    let best = null;
    for (const e of hist.values()) if (!best || e[0] > best[0]) best = e;
    return best ? [[best[1] / best[0], best[2] / best[0], best[3] / best[0]].map(Math.round), best[0] / pts.length] : [[255, 255, 255], 0];
  };
  const ring = [];
  const sx = Math.max(1, Math.floor(rw / 60)), sy = Math.max(1, Math.floor(rh / 60));
  for (let xx = L; xx <= R; xx += sx) { ring.push(px(xx, T), px(xx, B)); }
  for (let yy = T; yy <= B; yy += sy) { ring.push(px(L, yy), px(R, yy)); }
  // ตัวอักษรที่อยู่ในกรอบ (ใช้หาสีพื้น "ข้างใน" กรอบด้วย: กล่องจาก AI อาจใหญ่กว่าช่องจริงจนวงแหวนรอบกรอบหลุดไปนอกช่อง)
  const inner = [];
  const ix = Math.max(1, Math.floor(w / 40)), iy = Math.max(1, Math.floor(h / 20));
  for (let yy = Math.max(T, Math.floor(y)); yy < Math.min(B, y + h); yy += iy)
    for (let xx = Math.max(L, Math.floor(x)); xx < Math.min(R, x + w); xx += ix) inner.push(px(xx, yy));
  const near = (p, c, t) => Math.abs(p[0] - c[0]) + Math.abs(p[1] - c[1]) + Math.abs(p[2] - c[2]) < t;
  let [bg, ] = dominant(ring);
  let u = ring.filter((p) => near(p, bg, 48)).length / ring.length;
  if (u < 0.6 && inner.length) {
    const [bi, shareI] = dominant(inner);
    const lumI = (0.299 * bi[0] + 0.587 * bi[1] + 0.114 * bi[2]) / 255;
    // ในกรอบส่วนใหญ่เป็นสีเรียบเดียว (พื้นขาว/ดำ/สีอ่อน) = น่าจะเป็นช่องคำพูด
    if (shareI >= 0.5 && (lumI > 0.75 || lumI < 0.2)) { bg = bi; u = Math.max(0.6, shareI); }
  }
  const dist = (p) => Math.abs(p[0] - bg[0]) + Math.abs(p[1] - bg[1]) + Math.abs(p[2] - bg[2]);
  // สีตัวอักษร: กลุ่มสีที่ต่างจากพื้นมากและเจอบ่อยที่สุดในกรอบ
  const far = inner.filter((p) => dist(p) >= 90);
  const lum = (c) => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
  let fg = far.length ? dominant(far)[0] : null;
  if (!fg || Math.abs(lum(fg) - lum(bg)) < 0.35) fg = lum(bg) > 0.5 ? [17, 17, 17] : [245, 245, 245];
  const hex = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
  return { bg: hex(bg), fg: hex(fg), u };
}

const LH = 1.42;                       // ระยะบรรทัดไทย (สระ/วรรณยุกต์ซ้อนบนล่าง ต้องห่างพอไม่ให้ทับกัน)
const PUNCT = /^[\s.…·・。、,!?！？~～\-—–_*]+$/;
const hx3 = (c) => [1, 3, 5].map((i) => parseInt(c.substr(i, 2), 16));

/**
 * หารูปทรงจริงของช่องคำพูดรอบข้อความ: flood fill จากพื้นสีเดียวไปจนชนเส้นขอบช่อง (ตัวอักษรเป็นรูกลวงแล้วถมให้)
 * แล้วยิงรังสีจากกลางช่องเป็นโพลีกอนเรียบ ได้ทั้งวงรี สี่เหลี่ยม ช่องตะโกนหยัก หรือช่องมีหาง
 * คืน null ถ้ารั่วออกนอกช่อง/ไม่ใช่ช่องปิด (ผู้เรียกจะวาดช่องใหม่แทน)
 */
function findBubble(ctx, x, y, w, h, col, cw, chh) {
  if (w < 6 || h < 6) return null;
  const bg = hx3(col.bg), TOL = 60;
  const mx = Math.round(w * 1.1 + h * 0.7), my = Math.round(h * 1.5 + w * 0.2);
  const L = Math.max(0, Math.floor(x - mx)), T = Math.max(0, Math.floor(y - my));
  const R = Math.min(cw - 1, Math.ceil(x + w + mx)), B = Math.min(chh - 1, Math.ceil(y + h + my));
  const ww = R - L + 1, hh = B - T + 1;
  if (ww < 8 || hh < 8) return null;
  const d = ctx.getImageData(L, T, ww, hh).data;
  const step = Math.max(1, Math.floor(Math.sqrt(ww * hh / 24000)));
  const gw = Math.ceil(ww / step), gh = Math.ceil(hh / step);
  // ช่อง (cell) จะผ่านได้ก็ต่อเมื่อ "ทุกพิกเซล" ในช่องเป็นสีพื้น เส้นขอบบางๆ จึงไม่หลุดผ่านระหว่างจุดสุ่ม
  const ok = new Uint8Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    let good = 1;
    const y1 = Math.min(hh, (gy + 1) * step), x1 = Math.min(ww, (gx + 1) * step);
    for (let yy = gy * step; yy < y1 && good; yy++) for (let xx = gx * step; xx < x1; xx++) {
      const o = (yy * ww + xx) * 4;
      if (Math.abs(d[o] - bg[0]) + Math.abs(d[o + 1] - bg[1]) + Math.abs(d[o + 2] - bg[2]) >= TOL) { good = 0; break; }
    }
    ok[gy * gw + gx] = good;
  }
  const inn = new Uint8Array(gw * gh), q = new Int32Array(gw * gh);
  let head = 0, tail = 0;
  const tx0 = (x - L) / step, tx1 = (x + w - L) / step, ty0 = (y - T) / step, ty1 = (y + h - T) / step;
  for (let gy = Math.max(0, Math.floor(ty0)); gy <= Math.min(gh - 1, Math.floor(ty1)); gy++)
    for (let gx = Math.max(0, Math.floor(tx0)); gx <= Math.min(gw - 1, Math.floor(tx1)); gx++) {
      const id = gy * gw + gx;
      if (ok[id] && !inn[id]) { inn[id] = 1; q[tail++] = id; }
    }
  if (!tail) return null;
  let fx0 = gw, fx1 = -1, fy0 = gh, fy1 = -1;
  while (head < tail) {
    const id = q[head++], cx = id % gw, cy = (id / gw) | 0;
    if (cx < fx0) fx0 = cx; if (cx > fx1) fx1 = cx; if (cy < fy0) fy0 = cy; if (cy > fy1) fy1 = cy;
    if (cx + 1 < gw && ok[id + 1] && !inn[id + 1]) { inn[id + 1] = 1; q[tail++] = id + 1; }
    if (cx > 0 && ok[id - 1] && !inn[id - 1]) { inn[id - 1] = 1; q[tail++] = id - 1; }
    if (cy + 1 < gh && ok[id + gw] && !inn[id + gw]) { inn[id + gw] = 1; q[tail++] = id + gw; }
    if (cy > 0 && ok[id - gw] && !inn[id - gw]) { inn[id - gw] = 1; q[tail++] = id - gw; }
  }
  // รั่ว: ไหลชนขอบหน้าต่างค้นหา (ที่ไม่ใช่ขอบภาพ) เป็นแนวกว้าง = เส้นขอบช่องมีรู หรือพื้นช่องกลืนไปกับภาพ
  // (หางช่องคำพูดที่ยื่นไปชนขอบหน้าต่างเป็นแนวแคบๆ ไม่นับว่ารั่ว)
  let bc = 0, per = 0;
  if (T > 0) { per += gw; for (let gx = 0; gx < gw; gx++) bc += inn[gx]; }
  if (B < chh - 1) { per += gw; for (let gx = 0; gx < gw; gx++) bc += inn[(gh - 1) * gw + gx]; }
  if (L > 0) { per += gh; for (let gy = 0; gy < gh; gy++) bc += inn[gy * gw]; }
  if (R < cw - 1) { per += gh; for (let gy = 0; gy < gh; gy++) bc += inn[gy * gw + gw - 1]; }
  if (per && bc > Math.max(4, per * 0.06)) return null;
  // ถมรูตัวอักษร: cell ที่ไม่ใช่พื้นและต่อไม่ถึงขอบหน้าต่างผ่านพื้นที่ไม่ใช่พื้น = อยู่ในช่อง
  const out = new Uint8Array(gw * gh);
  head = tail = 0;
  const push = (id) => { if (!inn[id] && !out[id]) { out[id] = 1; q[tail++] = id; } };
  for (let gx = 0; gx < gw; gx++) { push(gx); push((gh - 1) * gw + gx); }
  for (let gy = 0; gy < gh; gy++) { push(gy * gw); push(gy * gw + gw - 1); }
  while (head < tail) {
    const id = q[head++], cx = id % gw, cy = (id / gw) | 0;
    if (cx + 1 < gw) push(id + 1); if (cx > 0) push(id - 1); if (cy + 1 < gh) push(id + gw); if (cy > 0) push(id - gw);
  }
  let area = 0, mx0 = gw, mx1 = -1, my0 = gh, my1 = -1;
  const inM = (gx, gy) => gx >= 0 && gy >= 0 && gx < gw && gy < gh && !out[gy * gw + gx];
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) if (!out[gy * gw + gx]) {
    area++; if (gx < mx0) mx0 = gx; if (gx > mx1) mx1 = gx; if (gy < my0) my0 = gy; if (gy > my1) my1 = gy;
  }
  const areaPx = area * step * step;
  if (areaPx > 0.6 * cw * chh || areaPx < 0.5 * w * h) return null;
  // ต้องครอบกรอบข้อความเดิมไว้เกือบหมด ไม่งั้นแปลว่าสแกนพลาด
  if (L + mx0 * step > x + 2 * step || L + (mx1 + 1) * step < x + w - 2 * step ||
      T + my0 * step > y + 2 * step || T + (my1 + 1) * step < y + h - 2 * step) return null;
  const gcx = Math.min(gw - 1, Math.max(0, (x + w / 2 - L) / step)), gcy = Math.min(gh - 1, Math.max(0, (y + h / 2 - T) / step));
  let cx = gcx, cy = gcy;
  if (!inM(Math.floor(cx), Math.floor(cy))) { cx = (mx0 + mx1 + 1) / 2; cy = (my0 + my1 + 1) / 2; if (!inM(Math.floor(cx), Math.floor(cy))) return null; }
  // cell ที่เป็นรูตัวอักษร (อยู่ในช่องแต่ไม่ใช่พื้น) ถมสีพื้นให้ครบ ตัวอักษรที่ชิดขอบก็ไม่เหลือเศษ
  const holes = [];
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) { const id = gy * gw + gx; if (!out[id] && !inn[id]) holes.push([L + gx * step, T + gy * step, step]); }
  // ช่องสี่เหลี่ยม (กล่องบรรยาย): มวลเต็มกรอบเกือบหมด ไม่ต้องวาดโพลีกอน แค่ถมรูตัวอักษร เส้นขอบเดิมคมอยู่แล้ว
  if (area >= 0.88 * (mx1 - mx0 + 1) * (my1 - my0 + 1)) {
    const rx = L + mx0 * step + 2, ry = T + my0 * step + 2, rw2 = (mx1 - mx0 + 1) * step - 4, rh2 = (my1 - my0 + 1) * step - 4;
    return { pts: [[rx, ry], [rx + rw2, ry], [rx + rw2, ry + rh2], [rx, ry + rh2]], strokes: [], oc: null, holes, lw: 0, rect: true,
      bbox: { x: rx, y: ry, w: rw2, h: rh2 }, cx: rx + rw2 / 2, cy: ry + rh2 / 2 };
  }
  // ยิงรังสีจากกลาง หาระยะถึงขอบช่อง (หยาบระดับ cell แล้วละเอียดระดับพิกเซลตรงเส้นขอบ)
  const N = 120, px0 = L + cx * step, py0 = T + cy * step, raw = new Float32Array(N);
  const pixNear = (xx, yy) => {
    xx = Math.round(xx) - L; yy = Math.round(yy) - T;
    if (xx < 0 || yy < 0 || xx >= ww || yy >= hh) return false;
    const o = (yy * ww + xx) * 4;
    return Math.abs(d[o] - bg[0]) + Math.abs(d[o + 1] - bg[1]) + Math.abs(d[o + 2] - bg[2]) < TOL;
  };
  for (let i = 0; i < N; i++) {
    const a = i * 2 * Math.PI / N, dx = Math.cos(a), dy = Math.sin(a);
    let r = 0;
    while (inM(Math.floor(cx + dx * (r + 0.5)), Math.floor(cy + dy * (r + 0.5)))) r += 0.5;
    let rp = Math.max(0, r * step - 1.5 * step);
    const lim = r * step + 1.5 * step;
    while (rp < lim && pixNear(px0 + dx * (rp + 0.5), py0 + dy * (rp + 0.5))) rp += 0.5;
    raw[i] = rp;                                   // รัศมีถึงขอบเส้นขอบ (พิกเซล)
  }
  // ตัดหางช่อง/หนามแหลมแคบๆ ออก (min ในหน้าต่าง ±2 รังสี) แล้วเฉลี่ยให้เรียบ ผลคือโพลีกอนอยู่ในช่องเสมอ
  const at = (arr, i) => arr[((i % N) + N) % N];
  const rf = new Float32Array(N), rs = new Float32Array(N);
  for (let i = 0; i < N; i++) rf[i] = Math.min(at(raw, i - 2), at(raw, i - 1), raw[i], at(raw, i + 1), at(raw, i + 2));
  for (let i = 0; i < N; i++) rs[i] = (at(rf, i - 1) + rf[i] + at(rf, i + 1)) / 3;
  let lw = Math.max(2.2, cw * 0.0035);
  // ขอบที่รังสีตรงกับโพลีกอน (ไม่ใช่หาง/หนาม) เอาไว้ลากเส้นขอบใหม่ทับขอบหยักของภาพต้นฉบับ
  const rmed = new Float32Array(N);                    // ค่ากลางในหน้าต่าง ±6 รังสี: หางช่องที่ยื่นออกไปจะสูงกว่าค่ากลางมาก
  for (let i = 0; i < N; i++) { const w13 = []; for (let k = -6; k <= 6; k++) w13.push(at(raw, i + k)); w13.sort((a, b) => a - b); rmed[i] = w13[6]; }
  const good = []; for (let i = 0; i < N; i++) good.push(raw[i] - rmed[i] <= Math.max(4, step * 1.5, rmed[i] * 0.03));
  const ra = new Float32Array(N);                      // รัศมีขอบจริงเฉลี่ยให้เรียบ (ใช้ลากเส้นขอบ ให้ทับเส้นเดิมพอดี)
  for (let i = 0; i < N; i++) ra[i] = (at(raw, i - 2) + at(raw, i - 1) + raw[i] + at(raw, i + 1) + at(raw, i + 2)) / 5;
  // ขอบภาพต้นฉบับหยักมาก (ภาพความละเอียดต่ำ) → เส้นขอบใหม่หนาขึ้นให้คลุมฟันปลาได้
  const devs = []; for (let i = 0; i < N; i++) if (good[i] && raw[i] > ra[i]) devs.push(raw[i] - ra[i]);
  devs.sort((a, b) => a - b);
  if (devs.length) lw = Math.max(lw, Math.min(8, devs[Math.floor(devs.length * 0.9)] * 1.25 + 1.2));
  const PR = (i, r) => { const a = i * 2 * Math.PI / N; return [px0 + Math.cos(a) * r, py0 + Math.sin(a) * r]; };
  // สีเส้นขอบ: พิกเซลที่เข้มสุดในแถบนอกขอบ ถ้าเข้มสม่ำเสมอค่อยลากเส้น
  const samp = [];
  for (let i = 0; i < N; i += 2) {
    if (!good[i]) continue;
    const a = i * 2 * Math.PI / N, dx = Math.cos(a), dy = Math.sin(a);
    let best = null, bl = 1e9;
    for (let t = 0; t <= 4 + step; t++) {
      const xx = Math.round(px0 + dx * (raw[i] + t)) - L, yy = Math.round(py0 + dy * (raw[i] + t)) - T;
      if (xx < 0 || yy < 0 || xx >= ww || yy >= hh) break;
      const o = (yy * ww + xx) * 4, lm = d[o] * 0.299 + d[o + 1] * 0.587 + d[o + 2] * 0.114;
      if (lm < bl) { bl = lm; best = [d[o], d[o + 1], d[o + 2]]; }
    }
    if (best) samp.push(best);
  }
  let oc = null;
  if (samp.length >= 12) {
    const med = [0, 1, 2].map((k) => samp.map((s) => s[k]).sort((a, b) => a - b)[samp.length >> 1]);
    const dark = samp.filter((s) => s[0] * 0.299 + s[1] * 0.587 + s[2] * 0.114 < 110).length / samp.length;
    if (dark >= 0.6 && med[0] * 0.299 + med[1] * 0.587 + med[2] * 0.114 < 110) oc = 'rgb(' + med.map(Math.round).join(',') + ')';
  }
  const strokes = [];
  if (oc) {
    let start = -1;
    for (let i = 0; i <= 2 * N; i++) {          // วนสองรอบเพื่อต่อช่วงที่คร่อมจุดเริ่ม
      const g = good[i % N];
      if (g && start < 0) start = i;
      if ((!g || i === 2 * N) && start >= 0) {
        if (i - start >= 6 && start < N) { const run = []; for (let k = start; k < Math.min(i, start + N); k++) run.push(PR(k % N, ra[k % N] + lw * 0.45)); strokes.push(run); }
        start = -1;
      }
    }
  }
  // โพลีกอนระบายสีพื้น: ถ้าจะลากเส้นขอบใหม่ทับ ใช้ขอบจริงเฉลี่ย (ขอบหยักก็เรียบ) ไม่งั้นถอยเข้าในช่องเสมอ
  const pts = []; for (let i = 0; i < N; i++) pts.push(PR(i, (oc && good[i] ? ra[i] : rs[i]) + 0.3));
  let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9;
  for (const p of pts) { bx0 = Math.min(bx0, p[0]); bx1 = Math.max(bx1, p[0]); by0 = Math.min(by0, p[1]); by1 = Math.max(by1, p[1]); }
  return { pts, strokes, oc, holes, lw, bbox: { x: bx0, y: by0, w: bx1 - bx0, h: by1 - by0 }, cx: px0, cy: py0 };
}

function inPoly(pts, x, y) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
/** สี่เหลี่ยมใหญ่สุดที่อยู่ในโพลีกอนได้ (กึ่งกลางที่ศูนย์กลางช่อง สัดส่วนตามช่อง) ใช้เป็นพื้นที่วางข้อความ */
function inscribed(b) {
  const bb = b.bbox, ar = Math.max(0.5, Math.min(2.6, bb.w / bb.h));
  let cx = bb.x + bb.w / 2, cy = bb.y + bb.h / 2;
  if (!inPoly(b.pts, cx, cy)) { cx = b.cx; cy = b.cy; }
  const inside = (s) => {
    const hw = s * ar, hh = s;
    for (const [ox, oy] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]])
      if (!inPoly(b.pts, cx + ox * hw, cy + oy * hh)) return false;
    return true;
  };
  let lo = 0, hi = bb.h / 2;
  for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; if (inside(m)) lo = m; else hi = m; }
  return { x: cx - lo * ar, y: cy - lo, w: lo * ar * 2, h: lo * 2, cx, cy };
}

function roundRect(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}



/** ขอบช่องใหม่: round = วงรีกึ่งสี่เหลี่ยม (superellipse) · rect = สี่เหลี่ยมมุมมน */
function bubblePath(ctx, kind, x, y, w, h) {
  if (kind === 'rect') { roundRect(ctx, x, y, w, h, Math.min(w, h) * 0.2); return; }
  const n = 2.6, cx = x + w / 2, cy = y + h / 2, steps = 72;
  ctx.beginPath();
  for (let i = 0; i < steps; i++) {
    const a = i * 2 * Math.PI / steps, c = Math.cos(a), s = Math.sin(a);
    const px = cx + Math.sign(c) * Math.pow(Math.abs(c), 2 / n) * w / 2, py = cy + Math.sign(s) * Math.pow(Math.abs(s), 2 / n) * h / 2;
    if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
  }
  ctx.closePath();
}

function fitText(ctx, text, iw, ih, start, minSize, o) {
  let size = start, lns = [text];
  for (; size >= minSize; size -= Math.max(0.8, size * 0.05)) {
    ctx.font = fontCss(size, o);
    lns = wrap(ctx, text, iw);
    const widest = Math.max(...lns.map((s) => ctx.measureText(s).width));
    if (lns.length * size * LH <= ih && widest <= iw) return { size, lns, ok: true };
  }
  ctx.font = fontCss(minSize, o);
  return { size: minSize, lns: wrap(ctx, text, iw), ok: false };
}
function drawText(ctx, fit, cx, cy, fg, o, outlineCol) {
  ctx.font = fontCss(fit.size, o);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const lh = fit.size * LH, top = cy - (fit.lns.length - 1) * lh / 2;
  fit.lns.forEach((s, i) => {
    if (outlineCol) { ctx.lineWidth = Math.max(2, fit.size * 0.14); ctx.strokeStyle = outlineCol; ctx.strokeText(s, cx, top + i * lh); }
    ctx.fillStyle = fg;
    ctx.fillText(s, cx, top + i * lh);
  });
}
const interOf = (a, b) => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? { w, h } : null;
};


// ---------------------------------------------------------------- ตัวเลือกการวาด (ตั้งได้ในหน้าตั้งค่า > แสดงผล)
function paintOpts() {
  const f = FONTS.find((x) => x[0] === ls.get('font', 'itim')) || FONTS[1];
  return { font: f, scale: Number(ls.get('fsize', 1)) || 1, stroke: !!ls.get('stroke', false) };
}
function fontCss(size, o) { return o.font[3] + ' ' + Math.round(size * 10) / 10 + 'px ' + o.font[2] + FONT_FALLBACK; }

/**
 * วาดคำแปลลงภาพ แล้วเก็บผลที่ p.out / p.outBlob (ส่ง bitmap ต้นฉบับเข้ามา) กล่องที่วาดจริงเก็บที่ l.hit (พิกเซลภาพต้นฉบับ)
 * ต่อช่อง: (1) ช่องคำพูดพื้นเรียบและหาขอบเจอ → ระบายตามรูปทรงจริง (2) ไม่งั้น/ข้อความอยู่บนภาพ → วาดช่องใหม่สีขาวขอบดำทับ
 * (3) ถ้าช่องใหม่ใหญ่เกินกินภาพ → ตัวอักษรขอบหนาอย่างเดียว · ช่องที่ซ้อนกันจะถูกรวม/ดันออกจากกัน
 */
async function render(p, lines, bmp) {
  const o = paintOpts();
  try { await document.fonts.load(fontCss(24, o), 'ภาษาไทย'); } catch (e) { /* ใช้ฟอนต์เครื่อง */ }
  const W = bmp.width, H = bmp.height;
  const sc = Math.min(1, Math.sqrt(16e6 / (W * H)));
  const cw = Math.round(W * sc), chh = Math.round(H * sc);
  const cv = document.createElement('canvas');
  cv.width = cw; cv.height = chh;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0, cw, chh);
  // ตัวอักษรต่ำสุดที่ยังอ่านง่าย (คิดจากความกว้างภาพ) · เส้นขอบกล่องดำหนาพอเห็นชัดเมื่อภาพถูกย่อลงจอ
  const minSize = Math.max(12, cw * 0.03), lw = Math.max(2.5, cw * 0.0045);

  // ---- รอบ 1: ดูสี/รูปทรงของทุกช่องก่อนระบาย (กันช่องติดกันอ่านสีที่เพิ่งระบายไป)
  let items = [];
  for (const l of lines) {
    const th = String(l.th || '').trim();
    if (!th) continue;
    // AI เติม "…" ลงในช่องที่ไม่มีข้อความจริง → ไม่ต้องวาดกล่องเปล่าๆ ทับ
    const srcT = String(l.src || '').trim();
    if (PUNCT.test(th) && (!srcT || PUNCT.test(srcT))) { l.hit = null; continue; }
    const x = l.x0 * sc, y = l.y0 * sc, w = (l.x1 - l.x0) * sc, h = (l.y1 - l.y0) * sc;
    const col = sampleColors(ctx, x, y, w, h, cw, chh);
    let bub = col.u >= 0.6 ? findBubble(ctx, x, y, w, h, col, cw, chh) : null;
    let colUse = col;
    if (!bub) {                                       // ตัวสำรอง: กรอบสี่เหลี่ยมที่มีเส้นขอบจริง
      const fr = mtFindFrame(ctx, cw, chh, x, y, x + w, y + h);
      if (fr) {
        const rw = fr.x1 - fr.x0, rh = fr.y1 - fr.y0;
        bub = { pts: [[fr.x0, fr.y0], [fr.x1, fr.y0], [fr.x1, fr.y1], [fr.x0, fr.y1]], strokes: [], oc: null, holes: [], lw: 0, rect: true,
          bbox: { x: fr.x0, y: fr.y0, w: rw, h: rh }, cx: fr.x0 + rw / 2, cy: fr.y0 + rh / 2 };
        const bgl = (fr.bg[0] * 0.299 + fr.bg[1] * 0.587 + fr.bg[2] * 0.114) / 255;
        colUse = { bg: 'rgb(' + fr.bg.join(',') + ')', fg: bgl > 0.5 ? '#111111' : '#f5f5f5', u: 0.95 };
      }
    }
    items.push({ l, text: th, x, y, w, h, col: colUse, bub });
  }
  items.sort((a, b) => a.y - b.y || a.x - b.x);
  // สองบรรทัดที่อยู่ในช่องเดียวกัน (รูปทรงซ้อนกันเกือบทั้งหมด) → รวมเป็นกล่องเดียว
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const a = items[i], b = items[j];
    if (!a.bub || !b.bub) continue;
    const t = interOf(a.bub.bbox, b.bub.bbox);
    if (t && t.w * t.h > 0.7 * Math.min(a.bub.bbox.w * a.bub.bbox.h, b.bub.bbox.w * b.bub.bbox.h)) {
      a.text += ' ' + b.text; a.merged = (a.merged || []).concat([b.l], b.merged || []); items.splice(j, 1); j--;
    }
  }

  // ---- รอบ 2: ตัดสินว่าแต่ละช่องจะวาดแบบไหน และวัดขนาดตัวอักษร
  const plans = [];
  for (const it of items) {
    const { l, col } = it, text = it.text;
    const start = (ih) => Math.min(ih * 0.6 * o.scale, ih * 0.85, cw * 0.06 * o.scale);
    if (it.bub) {
      const ir = inscribed(it.bub), fit = fitText(ctx, text, ir.w * 0.94, ir.h * 0.94, start(ir.h), minSize, o);
      // ช่องเดิมแคบจนตัวอักษรต้องเล็กกว่าที่อ่านสบาย → วางกล่องใหม่ที่ใหญ่พอทับแทน (คลุมช่องเดิมมิด)
      if (fit.ok && fit.size >= cw * 0.034) { plans.push({ it, kind: 'mask', rect: it.bub.bbox, ir, fit }); continue; }
    }
    // ช่องใหม่: พื้นขาว ขอบดำ (ถ้าช่องเดิมพื้นเรียบแต่หาขอบไม่เจอ ใช้สีพื้นเดิมของช่อง)
    const plain = col.u >= 0.6;
    const bgc = plain ? col.bg : '#ffffff', fgc = plain ? col.fg : '#111111';
    const kind = l.shape === 'rect' || (l.shape == null && it.w / it.h > 3.2) ? 'rect' : 'round';
    const f = kind === 'rect' ? 0.94 : 0.76;
    const cf = kind === 'rect' ? 1.08 : 1.3;       // ทรงมนเผื่อมากกว่า เพื่อให้คลุมมุมกรอบข้อความเดิมด้วย
    const cx = it.x + it.w / 2, cy = it.y + it.h / 2;
    let bw = Math.max(it.w * cf + 8, cw * 0.12), bh = Math.max(it.h * cf + 8, cw * 0.05), fit = null;
    // 1) ขยายกล่อง (กว้างก่อน แล้วสูง) จนตัวอักษรขนาดอ่านง่ายใส่ได้ครบ 2) ไม่ถึงก็ยืดความสูงตามบรรทัดที่ต้องใช้
    const pref = Math.max(minSize, cw * 0.042 * Math.min(1, o.scale));      // ขนาดที่อ่านสบาย: กล่องเล็กไปก็ขยายให้ถึง (แต่ไม่กินภาพเกิน ~30%)
    for (let k = 0; k < 10; k++) {
      fit = fitText(ctx, text, bw * f * 0.94, bh * f * 0.94, start(bh * f), minSize, o);
      if (fit.ok && fit.size >= pref) break;
      if (bw * 1.12 > cw * 0.92 || bw * bh * 1.25 > 0.3 * cw * chh) break;
      bw *= 1.12; bh *= 1.08;
    }
    for (let k = 0; k < 12 && !fit.ok && bh < chh * 0.7; k++) {
      bh *= 1.15;
      fit = fitText(ctx, text, bw * f * 0.94, bh * f * 0.94, start(bh * f), minSize, o);
    }
    bw = Math.min(bw, cw); bh = Math.min(bh, chh);
    plans.push({ it, kind: 'new', shape: kind, rect: { x: Math.max(0, Math.min(cw - bw, cx - bw / 2)), y: Math.max(0, Math.min(chh - bh, cy - bh / 2)), w: bw, h: bh },
      fit, f, bgc: '#ffffff', fgc: '#111111', orig: { w: it.w, h: it.h } });
  }

  // ---- ช่องใหม่ที่ซ้อนกับช่องอื่น: ดันออกตามแกนที่ซ้อนน้อยกว่า แล้ววัดตัวอักษรใหม่
  for (const p of plans) {
    if (p.kind !== 'new') continue;
    for (const q of plans) {
      if (q === p) continue;
      const t = interOf(p.rect, q.rect);
      if (!t || t.w * t.h < 0.06 * Math.min(p.rect.w * p.rect.h, q.rect.w * q.rect.h)) continue;
      const r = p.rect, s = q.rect, gap = 2;
      if (t.h <= t.w) {
        if (r.y + r.h / 2 >= s.y + s.h / 2) { const ny = s.y + s.h + gap; r.h -= ny - r.y; r.y = ny; } else r.h = s.y - gap - r.y;
      } else if (r.x + r.w / 2 >= s.x + s.w / 2) { const nx = s.x + s.w + gap; r.w -= nx - r.x; r.x = nx; } else r.w = s.x - gap - r.x;
      if (r.w < 20 || r.h < 14 || r.w < p.orig.w * 0.4 || r.h < p.orig.h * 0.4) break;   // เล็กเกินไป: ยอมให้ซ้อนกันบ้าง ดีกว่ากล่องเล็กจนอ่านไม่ออก
      p.fit = fitText(ctx, p.it.text, r.w * p.f * 0.94, r.h * p.f * 0.94, Math.min(r.h * p.f * 0.6, cw * 0.06), minSize, o);
    }
  }

  // ---- รอบ 3: วาดจริง
  for (const p of plans) {
    const { it, fit } = p, { l, col } = it;
    ctx.save();
    if (p.kind === 'mask') {
      const b = it.bub;
      ctx.fillStyle = col.bg;
      // ระบายสีพื้นตามรูปทรงจริงของช่อง (รวมกรอบสี่เหลี่ยม) แล้วลากเส้นขอบ "ดำ" รอบรูปทรงนั้น (ไม่ใช้สีเส้นเดิมของภาพ)
      ctx.beginPath(); b.pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); ctx.fill();
      for (const hcell of b.holes) ctx.fillRect(hcell[0], hcell[1], hcell[2], hcell[2]);
      ctx.strokeStyle = '#111'; ctx.lineWidth = lw; ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
      drawText(ctx, fit, p.ir.cx, p.ir.cy, col.fg, o, o.stroke ? col.bg : null);
    } else if (p.kind === 'new') {
      const r = p.rect;
      ctx.fillStyle = p.bgc; ctx.strokeStyle = '#111'; ctx.lineWidth = lw; ctx.lineJoin = 'round';
      bubblePath(ctx, p.shape, r.x, r.y, r.w, r.h);
      ctx.fill(); ctx.stroke();
      ctx.restore();
      drawText(ctx, fit, r.x + r.w / 2, r.y + r.h / 2, p.fgc, o, o.stroke ? p.bgc : null);
    } else {
      ctx.restore();
      // ช่องใหม่ใหญ่เกิน/เสียงประกอบบนภาพ: ตัวอักษรขอบหนา มีแผ่นรองโปร่งแสงบางๆ ให้อ่านได้ (ตัวเดิมใต้แผ่นจางลง)
      const bgl = (hx3(col.bg)[0] * 0.299 + hx3(col.bg)[1] * 0.587 + hx3(col.bg)[2] * 0.114) / 255;
      const light = bgl > 0.5, fg = light ? '#111111' : '#ffffff', oc = light ? '#ffffff' : '#111111';
      const iw = Math.max(it.w * 1.1, cw * 0.14), ih = Math.max(it.h * 1.15, cw * 0.04);
      const ft = fitText(ctx, it.text, iw * 0.94, ih * 0.9, Math.min(ih * 0.6 * o.scale, cw * 0.06 * o.scale), minSize, o);
      const rx = Math.max(0, Math.min(cw - iw, it.x + it.w / 2 - iw / 2)), ry = Math.max(0, Math.min(chh - ih, it.y + it.h / 2 - ih / 2));
      ctx.save();
      ctx.globalAlpha = 0.88; ctx.fillStyle = light ? '#ffffff' : '#111111';
      roundRect(ctx, rx, ry, iw, ih, Math.min(iw, ih) * 0.25); ctx.fill();
      ctx.restore();
      drawText(ctx, ft, rx + iw / 2, ry + ih / 2, fg, o, null);
      p.rect = { x: rx, y: ry, w: iw, h: ih };
    }
    const hit = { x: p.rect.x / sc, y: p.rect.y / sc, w: p.rect.w / sc, h: p.rect.h / sc };
    l.hit = hit;
    (it.merged || []).forEach((m) => { m.hit = hit; });
  }

  const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.92));
  if (p.out) URL.revokeObjectURL(p.out);
  p.outBlob = blob;
  p.out = URL.createObjectURL(blob);
}
