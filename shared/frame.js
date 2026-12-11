/* MangaThai: หา "กรอบสี่เหลี่ยมที่มีเส้นขอบจริง" รอบข้อความ (ตัวสำรองเมื่อ flood fill หารูปทรงช่องไม่เจอ)
 * แหล่งเดียวใช้ร่วมกันทั้งเว็บแอปและส่วนขยาย ห้ามแก้สำเนาใน docs/ หรือ extension/ โดยตรง
 * แก้ที่ shared/frame.js แล้วรัน `node tools/sync-shared.js` (CI ตรวจว่าตรงกัน)
 * ตรรกะเดียวกับ Engine.frameBubble() ฝั่ง Android (Java) */
'use strict';

/**
 * ไล่ออกจากกรอบข้อความทั้ง 4 ด้านจนเจอเส้นขอบเข้มต่อเนื่อง ต้องเจอครบ 4 ด้าน เส้นตรงยาวเต็มด้าน
 * และในกรอบเป็นสีพื้นเป็นส่วนใหญ่ ไม่งั้นคืน null (วงคำพูดโค้ง/ข้อความบนภาพ ไม่ถูกจับเป็นกรอบ)
 * ctx = canvas 2D ของภาพเต็ม, พิกัด L,T,R,B = กรอบข้อความเป็นพิกเซลของ canvas
 * คืน { x0, y0, x1, y1, bg:[r,g,b] } = พื้นที่ "ในกรอบ" (ไม่รวมเส้นขอบ) หรือ null
 */
function mtFindFrame(ctx, W, H, L, T, R, B) {
  try {
    L = Math.max(0, Math.round(L)); T = Math.max(0, Math.round(T));
    R = Math.min(W - 1, Math.round(R)); B = Math.min(H - 1, Math.round(B));
    const w = R - L, h = B - T;
    if (w < 8 || h < 8) return null;
    const maxD = Math.max(w, h) + 24;
    const wx0 = Math.max(0, L - maxD - 4), wy0 = Math.max(0, T - maxD - 4);
    const wx1 = Math.min(W - 1, R + maxD + 4), wy1 = Math.min(H - 1, B + maxD + 4);
    const ww = wx1 - wx0 + 1, wh = wy1 - wy0 + 1;
    const data = ctx.getImageData(wx0, wy0, ww, wh).data;
    const inWin = (x, y) => x >= wx0 && y >= wy0 && x <= wx1 && y <= wy1;
    let bg = [255, 255, 255];
    const dist = (x, y) => {
      const o = ((y - wy0) * ww + (x - wx0)) * 4;
      return Math.abs(data[o] - bg[0]) + Math.abs(data[o + 1] - bg[1]) + Math.abs(data[o + 2] - bg[2]);
    };

    // สีพื้นกรอบ = สีที่พบมากสุดในกรอบข้อความ (ตัวอักษรเป็นส่วนน้อย)
    const hist = new Map();
    let n = 0;
    const sx = Math.max(1, Math.floor(w / 50)), sy = Math.max(1, Math.floor(h / 25));
    for (let y = T; y <= B; y += sy) for (let x = L; x <= R; x += sx) {
      const o = ((y - wy0) * ww + (x - wx0)) * 4;
      const q = ((data[o] >> 4) << 8) | ((data[o + 1] >> 4) << 4) | (data[o + 2] >> 4);
      const e = hist.get(q) || [0, 0, 0, 0];
      e[0]++; e[1] += data[o]; e[2] += data[o + 1]; e[3] += data[o + 2];
      hist.set(q, e); n++;
    }
    let best = null;
    for (const e of hist.values()) if (!best || e[0] > best[0]) best = e;
    if (!best || best[0] < 0.4 * n) return null;
    bg = [Math.round(best[1] / best[0]), Math.round(best[2] / best[0]), Math.round(best[3] / best[0])];

    // ไล่ออกไปทิศหนึ่ง (0=ซ้าย 1=ขวา 2=บน 3=ล่าง) จนเจอเส้นขอบเข้มต่อเนื่อง · -1 = ไม่เจอ/ทะลุไปในภาพวาด
    const scan = (dir) => {
      let bad = 0;
      for (let off = 2; off <= maxD; off++) {
        let x1, y1, x2, y2;
        if (dir === 0) { x1 = x2 = L - off; y1 = T; y2 = B; }
        else if (dir === 1) { x1 = x2 = R + off; y1 = T; y2 = B; }
        else if (dir === 2) { y1 = y2 = T - off; x1 = L; x2 = R; }
        else { y1 = y2 = B + off; x1 = L; x2 = R; }
        if (!inWin(x1, y1) || !inWin(x2, y2)) return -1;
        const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)), st = Math.max(1, Math.floor(steps / 40));
        let cnt = 0, edge = 0, near = 0;
        for (let s = 0; s <= steps; s += st) {
          const x = x1 + (steps === 0 ? 0 : Math.trunc((x2 - x1) * s / steps));
          const y = y1 + (steps === 0 ? 0 : Math.trunc((y2 - y1) * s / steps));
          const d = dist(x, y);
          cnt++;
          if (d >= 150) edge++; else if (d < 60) near++;
        }
        if (cnt > 0 && edge >= 0.8 * cnt) return off;
        if (cnt > 0 && near < 0.35 * cnt) { if (++bad > 4) return -1; } else bad = 0;
      }
      return -1;
    };
    // เส้นขอบตรงยาวเต็มด้าน และด้านในของเส้น (ห่าง 4px) เป็นสีพื้นกรอบ ไม่ใช่แค่ส่วนมืดของภาพนอกวงโค้ง
    const borderFrac = (x1, y1, x2, y2, ix, iy) => {
      const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));
      if (steps < 1) return 0;
      const st = Math.max(1, Math.floor(steps / 80)), horiz = y1 === y2;
      let cnt = 0, hit = 0;
      for (let s = 0; s <= steps; s += st) {
        const x = x1 + Math.trunc((x2 - x1) * s / steps), y = y1 + Math.trunc((y2 - y1) * s / steps);
        cnt++;
        let any = false;
        for (let d = -1; d <= 1 && !any; d++) {
          const xx = horiz ? x : x + d, yy = horiz ? y + d : y;
          if (inWin(xx, yy) && dist(xx, yy) >= 150) any = true;
        }
        const px = x + 4 * ix, py = y + 4 * iy;
        if (any && inWin(px, py) && dist(px, py) < 60) hit++;
      }
      return hit / cnt;
    };

    const dl = scan(0), dr = scan(1), dt = scan(2), db = scan(3);
    if (dl < 0 || dr < 0 || dt < 0 || db < 0) return null;
    const bx0 = L - dl, bx1 = R + dr, by0 = T - dt, by1 = B + db;
    if (bx0 < 0 || by0 < 0 || bx1 >= W || by1 >= H) return null;
    if ((bx1 - bx0) * (by1 - by0) > 0.6 * W * H) return null;
    const ex = Math.max(2, Math.floor((bx1 - bx0) / 20)), ey = Math.max(2, Math.floor((by1 - by0) / 20));
    if (borderFrac(bx0 + ex, by0, bx1 - ex, by0, 0, 1) < 0.85) return null;
    if (borderFrac(bx0 + ex, by1, bx1 - ex, by1, 0, -1) < 0.85) return null;
    if (borderFrac(bx0, by0 + ey, bx0, by1 - ey, 1, 0) < 0.85) return null;
    if (borderFrac(bx1, by0 + ey, bx1, by1 - ey, -1, 0) < 0.85) return null;
    // ในกรอบต้องเป็นสีพื้นเป็นส่วนใหญ่ (ที่เหลือคือตัวอักษร)
    let near = 0, tot = 0;
    const ix = Math.max(1, Math.floor((bx1 - bx0) / 50)), iy = Math.max(1, Math.floor((by1 - by0) / 25));
    for (let y = by0 + 4; y < by1 - 3; y += iy) for (let x = bx0 + 4; x < bx1 - 3; x += ix) { tot++; if (dist(x, y) < 60) near++; }
    if (tot < 12 || near < 0.6 * tot) return null;
    const m = 3;
    return { x0: Math.min(bx0 + m, L), y0: Math.min(by0 + m, T), x1: Math.max(bx1 - m, R), y1: Math.max(by1 - m, B), bg };
  } catch (e) { return null; }
}
