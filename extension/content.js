/* MangaThai — content script: หาภาพการ์ตูนในหน้าเว็บ แปลด้วย AI แล้ววางคำแปลไทยทับช่องคำพูด */
(function () {
  'use strict';
  if (window.__mttExt) return;
  window.__mttExt = true;

  var cfg = { font: 'itim', auto: false };
  var entries = [];          // {img, layer, lines}
  var busy = new WeakSet();
  var transDone = new WeakSet();   // ภาพที่แปลแล้ว (กันแปลซ้ำ)
  var autoOn = false;              // โหมดแปลทั้งหน้า: แปลตามที่เลื่อนอ่าน
  var fabLabel = null, fabWrap = null;
  var visible = true;

  // ---------- สไตล์ ----------
  var FONTS = {
    'default': { fam: "'Noto Sans Thai','Sarabun',sans-serif", g: '' },
    'itim': { fam: "'Itim',sans-serif", g: 'Itim' },
    'mali': { fam: "'Mali',cursive", g: 'Mali:wght@400;500;700' },
    'sarabun': { fam: "'Sarabun',sans-serif", g: 'Sarabun:wght@400;700' },
    'kanit': { fam: "'Kanit',sans-serif", g: 'Kanit:wght@400;600;700' },
    'mitr': { fam: "'Mitr',sans-serif", g: 'Mitr:wght@400;500;700' },
    'charm': { fam: "'Charmonman',cursive", g: 'Charmonman:wght@400;700' }
  };
  var fontStyle;
  function applyFont(name) {
    var f = FONTS[name] || FONTS['itim'];
    if (f.g && !applyFont['l_' + f.g]) {
      applyFont['l_' + f.g] = 1;
      var lk = document.createElement('link');
      lk.rel = 'stylesheet';
      lk.href = 'https://fonts.googleapis.com/css2?family=' + f.g + '&display=swap';
      (document.head || document.documentElement).appendChild(lk);
    }
    if (!fontStyle) { fontStyle = document.createElement('style'); (document.head || document.documentElement).appendChild(fontStyle); }
    fontStyle.textContent = '.mttx-box,.mttx-in{font-family:' + f.fam + '!important}';
  }

  var css = document.createElement('style');
  css.textContent =
    '.mttx-layer{position:absolute;pointer-events:none;z-index:2147482000;margin:0;padding:0}' +
    '.mttx-cv{position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none}' +
    '.mttx-box{position:absolute;box-sizing:border-box;overflow:hidden;display:flex;flex-direction:column;' +
    'align-items:stretch;justify-content:center;text-align:center;line-height:1.42;font-weight:700;color:#111;' +
    "font-family:'Itim',sans-serif;word-break:break-word;overflow-wrap:anywhere;pointer-events:auto}" +
    '.mttx-in{display:block;width:100%}' +
    '.mttx-fab{position:fixed;right:14px;bottom:16px;z-index:2147483600;display:flex;gap:8px;align-items:center}' +
    '.mttx-btn{background:#16090f;color:#fff;border:2px solid #b3233b;border-radius:24px;padding:10px 16px;' +
    'font:600 15px sans-serif;cursor:pointer;box-shadow:0 3px 10px #0007;pointer-events:auto}' +
    '.mttx-btn.sm{padding:10px 12px;border-radius:50%}' +
    '.mttx-toast{position:fixed;left:50%;bottom:70px;transform:translateX(-50%);background:rgba(0,0,0,.8);color:#fff;' +
    'padding:8px 14px;border-radius:14px;font:14px sans-serif;z-index:2147483646;pointer-events:none;max-width:80vw;text-align:center}';
  (document.head || document.documentElement).appendChild(css);

  function toast(m, ms) {
    var t = document.createElement('div');
    t.className = 'mttx-toast'; t.textContent = m;
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, ms || 2600);
  }

  // ---------- หาภาพ ----------
  function eligible(img) {
    if (!img.isConnected || !img.complete) return false;
    var w = img.naturalWidth, h = img.naturalHeight;
    // รับพาเนลเตี้ยๆ ด้วย (เช่นช่องบรรยายแถวเดียว) แต่ยังกันไอคอน/โฆษณาเล็กๆ
    if (w < 240 || h < 70 || w * h < 60000) return false;
    var r = img.getBoundingClientRect();
    return r.width > 100 && r.height > 32;
  }
  function inView(img) {
    var r = img.getBoundingClientRect();
    return r.bottom > -200 && r.top < innerHeight + 200 && r.right > 0 && r.left < innerWidth;
  }

  // ---------- ขอ base64 ของรูป ----------
  function toB64(img) {
    return new Promise(function (resolve, reject) {
      try {
        var cv = document.createElement('canvas');
        cv.width = img.naturalWidth; cv.height = img.naturalHeight;
        cv.getContext('2d').drawImage(img, 0, 0);
        var url = cv.toDataURL('image/jpeg', 0.9);       // อาจ throw ถ้า cross-origin
        resolve({ b64: url.split(',')[1], canvas: cv });
      } catch (e) {
        // ภาพข้ามโดเมน -> ให้ background ดึงให้ (เลี่ยง CORS)
        chrome.runtime.sendMessage({ type: 'fetchImg', url: img.currentSrc || img.src }, function (res) {
          if (!res || !res.ok) { reject(new Error((res && res.err) || 'โหลดรูปไม่ได้')); return; }
          var im = new Image();
          im.onload = function () {
            var cv = document.createElement('canvas');
            cv.width = im.naturalWidth; cv.height = im.naturalHeight;
            cv.getContext('2d').drawImage(im, 0, 0);
            resolve({ b64: res.b64, canvas: cv });
          };
          im.onerror = function () { resolve({ b64: res.b64, canvas: null }); };
          im.src = 'data:image/jpeg;base64,' + res.b64;
        });
      }
    });
  }

  // ---------- ดูสีพื้น/สีตัวอักษรของช่อง (จาก canvas) ----------
  function sampleColors(ctx, W, H, box) {
    try {
      var L = Math.max(0, Math.round(box.x0 * W)), T = Math.max(0, Math.round(box.y0 * H));
      var R = Math.min(W, Math.round(box.x1 * W)), B = Math.min(H, Math.round(box.y1 * H));
      var ww = R - L, hh = B - T;
      if (ww < 4 || hh < 4) return null;
      // ดูดสีจาก "ข้างในกรอบทั้งหมด" (ไม่ใช่ขอบนอก) → สีพื้นช่อง = สีที่พบมากสุด
      var data = ctx.getImageData(L, T, ww, hh).data;
      var sx = Math.max(1, Math.floor(ww / 48)), sy = Math.max(1, Math.floor(hh / 48));
      var cnt = {}, tot = 0, x, y;
      for (y = 0; y < hh; y += sy) for (x = 0; x < ww; x += sx) {
        var i = (y * ww + x) * 4;
        var q = (data[i] >> 4) + ',' + (data[i + 1] >> 4) + ',' + (data[i + 2] >> 4);
        var o = cnt[q] || (cnt[q] = { n: 0, r: 0, g: 0, b: 0 });
        o.n++; o.r += data[i]; o.g += data[i + 1]; o.b += data[i + 2]; tot++;
      }
      var best = null, bn = 0, k;
      for (k in cnt) if (cnt[k].n > bn) { bn = cnt[k].n; best = cnt[k]; }
      if (!best || !tot) return null;
      var bg = [Math.round(best.r / best.n), Math.round(best.g / best.n), Math.round(best.b / best.n)];
      var uniform = bn / tot;                       // สัดส่วนพื้นที่ที่เป็นสีพื้น (ช่องเรียบ=สูง)
      // สีตัวอักษร = กลุ่มที่ต่างจากพื้นมาก และมีพื้นที่เยอะ
      var fb = null, fscore = 0;
      for (k in cnt) {
        var c = cnt[k], r = c.r / c.n, g = c.g / c.n, b = c.b / c.n;
        var dist = Math.abs(r - bg[0]) + Math.abs(g - bg[1]) + Math.abs(b - bg[2]);
        if (dist < 70) continue;
        var sc = c.n * dist;
        if (sc > fscore) { fscore = sc; fb = [Math.round(r), Math.round(g), Math.round(b)]; }
      }
      var fg = fb || (lum(bg) > 0.5 ? [17, 17, 17] : [245, 245, 245]);
      return { bg: bg, fg: fg, uniform: uniform };
    } catch (e) { return null; }
  }
  function hx(c) { return '#' + c.map(function (v) { return ('0' + v.toString(16)).slice(-2); }).join(''); }
  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function lum(c) { return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255; }

  // ---------- วาด/จัดกล่อง ----------
  // สร้างกล่องใหม่ทึบคลุมข้อความเดิมให้หมด (ไม่มีโหมดพื้นจางอีก)
  function paint(box, col, shape) {
    var bg = hx(col.bg), fg = hx(col.fg);
    if (Math.abs(lum(col.bg) - lum(col.fg)) < 0.35) fg = lum(col.bg) > 0.5 ? '#111111' : '#f5f5f5';
    box.style.color = fg;
    box.style.background = bg;
    box.style.textShadow = '0 0 2px ' + bg + ',0 0 3px ' + bg;
    box.style.border = '2px solid #141414';    // ขอบดำเหมือนกรอบต้นฉบับ
    if (shape === 'round') {
      box.style.borderRadius = '48%';
      box.style.boxShadow = '0 0 3px 2px ' + bg;
      box.__round = true;                      // เว้นขอบในให้ข้อความอยู่ในวง
    } else {
      box.style.borderRadius = '6px';
      box.style.boxShadow = '0 0 2px 1px ' + bg;
      box.__round = false;
    }
  }
  // ย่อฟอนต์ให้พอดีในกรอบเสมอ ไม่ล้น และไม่ขยายกรอบ (กรอบมีเท่าไหนใช้เท่านั้น)
  function fit(el) {
    var inner = el.firstChild;
    if (!inner || inner.nodeType !== 1) return;
    var cs = getComputedStyle(el);
    var padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    var padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    var avail = el.clientHeight - padY, w = el.clientWidth - padX;
    var size = Math.max(7, Math.min(24, Math.round((el.clientHeight - padY) * 0.5)));
    el.style.fontSize = size + 'px';
    while (size > 6 && (inner.offsetHeight > avail || inner.scrollWidth > w + 1)) { size--; el.style.fontSize = size + 'px'; }
  }

  // ---------- วางคำแปลทับรูป ----------
  // flood fill หา "ขอบช่องจริง" จากพื้นสีรอบตัวอักษร เพื่อให้ลงสีคลุมข้อความเดิมหมด (เหมือนแอปหลัก)
  function bubbleBox(ctx, W, H, frac, bg) {
    try {
      var L = Math.round(frac.x0 * W), T = Math.round(frac.y0 * H), R = Math.round(frac.x1 * W), B = Math.round(frac.y1 * H);
      var w = R - L, h = B - T; if (w < 6 || h < 6) return null;
      var mx = Math.round(w * 1.1 + h * 0.7), my = Math.round(h * 1.5 + w * 0.2);
      var minX = Math.max(0, L - mx), minY = Math.max(0, T - my), maxX = Math.min(W - 1, R + mx), maxY = Math.min(H - 1, B + my);
      var ww = maxX - minX + 1, hh = maxY - minY + 1; if (ww < 8 || hh < 8) return null;
      var data = ctx.getImageData(minX, minY, ww, hh).data;
      var step = Math.max(1, Math.round(Math.sqrt(ww * hh / 24000)));
      var gw = Math.ceil(ww / step), gh = Math.ceil(hh / step);
      var seen = new Uint8Array(gw * gh), qx = new Int32Array(gw * gh), qy = new Int32Array(gw * gh), head = 0, tail = 0, tol = 60;
      function near(gx, gy, t) {
        var px = gx * step, py = gy * step; if (px >= ww || py >= hh) return false;
        var i = (py * ww + px) * 4;
        return Math.abs(data[i] - bg[0]) + Math.abs(data[i + 1] - bg[1]) + Math.abs(data[i + 2] - bg[2]) < t;
      }
      for (var gy = 0; gy < gh; gy++) { var py = minY + gy * step; if (py < T || py > B) continue;
        for (var gx = 0; gx < gw; gx++) { var px = minX + gx * step; if (px < L || px > R) continue;
          if (near(gx, gy, 50)) { var id = gy * gw + gx; if (!seen[id]) { seen[id] = 1; qx[tail] = gx; qy[tail] = gy; tail++; } } } }
      if (tail === 0) return null;
      var fx0 = gw, fx1 = -1, fy0 = gh, fy1 = -1, nb = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      while (head < tail) {
        var cx = qx[head], cy = qy[head]; head++;
        if (cx < fx0) fx0 = cx; if (cx > fx1) fx1 = cx; if (cy < fy0) fy0 = cy; if (cy > fy1) fy1 = cy;
        for (var d = 0; d < 4; d++) {
          var nx = cx + nb[d][0], ny = cy + nb[d][1];
          if (nx < 0 || nx >= gw || ny < 0 || ny >= gh) continue;
          var nid = ny * gw + nx; if (seen[nid]) continue; seen[nid] = 1;
          if (near(nx, ny, tol)) { qx[tail] = nx; qy[tail] = ny; tail++; }
        }
      }
      if (fx1 < 0) return null;
      var leak = (fx0 === 0 && minX > 0) || (fy0 === 0 && minY > 0) || (fx1 === gw - 1 && maxX < W - 1) || (fy1 === gh - 1 && maxY < H - 1);
      var rx0 = minX + fx0 * step, rx1 = minX + fx1 * step, ry0 = minY + fy0 * step, ry1 = minY + fy1 * step;
      var covers = rx0 <= L + 2 * step && rx1 >= R - 2 * step && ry0 <= T + 2 * step && ry1 >= B - 2 * step;
      if (leak || !covers) return null;
      return { x0: Math.min(rx0, L) / W, y0: Math.min(ry0, T) / H, x1: Math.max(rx1, R) / W, y1: Math.max(ry1, B) / H };
    } catch (e) { return null; }
  }

  // หุ้ม <img> ด้วยกล่อง relative เพื่อฝังเลเยอร์คำแปลไว้ "ในภาพ" (เลื่อน/ซูมติดภาพเสมอ)
  function ensureWrap(img) {
    var w = img.__mttWrap;
    if (w && w.parentNode && img.parentNode === w) return w;
    var cs = getComputedStyle(img);
    w = document.createElement('span');
    w.className = 'mttx-wrap';
    w.style.position = 'relative';
    w.style.display = (cs.display === 'inline') ? 'inline-block' : (cs.display || 'block');
    w.style.padding = '0'; w.style.margin = '0'; w.style.border = '0';
    img.parentNode.insertBefore(w, img);
    w.appendChild(img);
    img.__mttWrap = w;
    return w;
  }
  // วางเลเยอร์ให้ทับภาพพอดี (อ้างอิงตำแหน่งจริงของ img ในกล่องหุ้ม → รองรับภาพจัดกึ่งกลาง/มีขอบ)
  function positionLayer(en) {
    var img = en.img, layer = en.layer;
    layer.style.display = visible ? '' : 'none';
    layer.style.left = img.offsetLeft + 'px';
    layer.style.top = img.offsetTop + 'px';
    layer.style.width = img.offsetWidth + 'px';
    layer.style.height = img.offsetHeight + 'px';
  }

  // ตัวอักษรขอบหนา ไม่มีกล่อง (สำหรับข้อความบนลายภาพยุ่งๆ ที่ไม่มีกรอบ)
  function paintOutline(box, col) {
    var dark = lum(col.bg) < 0.5;
    var fill = dark ? '#ffffff' : '#141414';
    var st = dark ? '#000000' : '#ffffff';
    box.style.color = fill;
    box.style.background = 'transparent';
    box.style.boxShadow = 'none';
    box.style.webkitTextStroke = '0.7px ' + st;
    box.style.textShadow = '1px 1px 2px ' + st + ',-1px -1px 2px ' + st + ',1px -1px 2px ' + st + ',-1px 1px 2px ' + st + ',0 0 3px ' + st;
    box.__round = false;
  }
  // เขียน "เฉพาะตัวอักษร" (พื้นใส เพราะ canvas ลบ+ระบายช่องให้แล้ว)
  function paintText(box, col) {
    var bg = hx(col.bg), fg = hx(col.fg);
    if (Math.abs(lum(col.bg) - lum(col.fg)) < 0.35) fg = lum(col.bg) > 0.5 ? '#111111' : '#f5f5f5';
    box.style.color = fg;
    box.style.background = 'transparent';
    box.style.boxShadow = 'none';
    box.style.textShadow = '0 0 2px ' + bg + ',0 0 3px ' + bg;
  }
  // ลบข้อความเดิม + ระบายช่องใหม่ "ตามรูปทรงจริง" ลงบน canvas (ไม่มีทางเกินขอบ) คืนกรอบที่ครอบช่อง
  function inpaintBubble(sctx, octx, W, H, frac, bg) {
    try {
      var L = Math.round(frac.x0 * W), T = Math.round(frac.y0 * H), R = Math.round(frac.x1 * W), B = Math.round(frac.y1 * H);
      var w = R - L, h = B - T; if (w < 6 || h < 6) return null;
      var mx = Math.round(w * 0.6 + h * 0.4), my = Math.round(h * 0.8 + w * 0.2);
      var minX = Math.max(0, L - mx), minY = Math.max(0, T - my), maxX = Math.min(W - 1, R + mx), maxY = Math.min(H - 1, B + my);
      var ww = maxX - minX + 1, hh = maxY - minY + 1; if (ww < 8 || hh < 8) return null;
      var data = sctx.getImageData(minX, minY, ww, hh).data;
      var step = Math.max(1, Math.round(Math.sqrt(ww * hh / 30000)));
      var gw = Math.ceil(ww / step), gh = Math.ceil(hh / step);
      var bgm = new Uint8Array(gw * gh), seen = new Uint8Array(gw * gh);
      function isBg(gx, gy, t) { var px = gx * step, py = gy * step; if (px >= ww || py >= hh) return false; var i = (py * ww + px) * 4; return Math.abs(data[i] - bg[0]) + Math.abs(data[i + 1] - bg[1]) + Math.abs(data[i + 2] - bg[2]) < t; }
      var qx = [], qy = [], head = 0, gx, gy;
      for (gy = 0; gy < gh; gy++) { var py = minY + gy * step; if (py < T || py > B) continue; for (gx = 0; gx < gw; gx++) { var px = minX + gx * step; if (px < L || px > R) continue; if (isBg(gx, gy, 50)) { var id = gy * gw + gx; if (!seen[id]) { seen[id] = 1; bgm[id] = 1; qx.push(gx); qy.push(gy); } } } }
      if (!qx.length) return null;
      var fx0 = gw, fx1 = -1, fy0 = gh, fy1 = -1, nb = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      while (head < qx.length) {
        var cx = qx[head], cy = qy[head]; head++;
        if (cx < fx0) fx0 = cx; if (cx > fx1) fx1 = cx; if (cy < fy0) fy0 = cy; if (cy > fy1) fy1 = cy;
        for (var d = 0; d < 4; d++) { var nx = cx + nb[d][0], ny = cy + nb[d][1]; if (nx < 0 || nx >= gw || ny < 0 || ny >= gh) continue; var nid = ny * gw + nx; if (seen[nid]) continue; seen[nid] = 1; if (isBg(nx, ny, 60)) { bgm[nid] = 1; qx.push(nx); qy.push(ny); } }
      }
      var leak = (fx0 === 0 && minX > 0) || (fy0 === 0 && minY > 0) || (fx1 === gw - 1 && maxX < W - 1) || (fy1 === gh - 1 && maxY < H - 1);
      // กันกรณีสีช่อง≈สีพื้นรอบข้าง แล้วไหลท่วมเกือบทั้งภาพ (แม้หน้าต่างจะชนขอบภาพ) → ถือว่าไม่ใช่ช่อง
      if (qx.length > 0.5 * gw * gh) leak = true;
      var covers = (minX + fx0 * step) <= L + 2 * step && (minX + fx1 * step) >= R - 2 * step && (minY + fy0 * step) <= T + 2 * step && (minY + fy1 * step) >= B - 2 * step;
      if (leak || !covers) return null;
      // เติมเต็ม "ภายในช่อง" = ช่วงแนวนอน ∩ ช่วงแนวตั้งของพิกเซลพื้น (คลุมรูตัวอักษร ไม่ล้ำมุมออกนอกช่อง)
      var rowMin = new Int32Array(gh).fill(gw), rowMax = new Int32Array(gh).fill(-1);
      var colMin = new Int32Array(gw).fill(gh), colMax = new Int32Array(gw).fill(-1);
      for (gy = fy0; gy <= fy1; gy++) for (gx = fx0; gx <= fx1; gx++) if (bgm[gy * gw + gx]) {
        if (gx < rowMin[gy]) rowMin[gy] = gx; if (gx > rowMax[gy]) rowMax[gy] = gx;
        if (gy < colMin[gx]) colMin[gx] = gy; if (gy > colMax[gx]) colMax[gx] = gy;
      }
      octx.fillStyle = 'rgb(' + bg[0] + ',' + bg[1] + ',' + bg[2] + ')';
      for (gy = fy0; gy <= fy1; gy++) { if (rowMax[gy] < 0) continue; for (gx = rowMin[gy]; gx <= rowMax[gy]; gx++) if (gy >= colMin[gx] && gy <= colMax[gx]) octx.fillRect(minX + gx * step, minY + gy * step, step + 1, step + 1); }
      return { x0: (minX + fx0 * step) / W, y0: (minY + fy0 * step) / H, x1: (minX + fx1 * step) / W, y1: (minY + fy1 * step) / H, th: frac.th };
    } catch (e) { return null; }
  }

  // ระบายทึบตามรูปทรงของกรอบ (ใช้เมื่อ flood หาขอบช่องไม่ผ่าน แต่ยังดูเป็นช่อง)
  function eraseShape(octx, frac, W, H, bg, shape) {
    var x = frac.x0 * W, y = frac.y0 * H, w = (frac.x1 - frac.x0) * W, h = (frac.y1 - frac.y0) * H;
    octx.fillStyle = 'rgb(' + bg[0] + ',' + bg[1] + ',' + bg[2] + ')';
    if (shape === 'round' && octx.ellipse) {
      octx.save(); octx.beginPath(); octx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); octx.fill(); octx.restore();
    } else {
      octx.fillRect(x, y, w, h);
    }
  }

  function overlay(img, lines, canvas) {
    removeOverlay(img);
    var sctx = canvas ? canvas.getContext('2d') : null;
    var W = canvas ? canvas.width : img.naturalWidth, H = canvas ? canvas.height : img.naturalHeight;
    var wrap = ensureWrap(img);
    var layer = document.createElement('div');
    layer.className = 'mttx-layer';
    if (!visible) layer.style.display = 'none';
    wrap.appendChild(layer);
    // canvas สำหรับลบ+ระบายช่องตามรูปทรงจริง (ความละเอียดเท่าภาพ, CSS ย่อ 100% ตามภาพ)
    var out = null, octx = null;
    if (sctx) { out = document.createElement('canvas'); out.width = W; out.height = H; out.className = 'mttx-cv'; layer.appendChild(out); octx = out.getContext('2d'); }
    var boxes = [], placed = [];
    var PUNCT = /^[\s.\u2026\u00b7\u30fb\u3002\u3001,!?\uff01\uff1f~\uff5e\-\u2014\u2013_*]+$/;
    lines.forEach(function (ln) {
      // AI เติม "…" ลงในช่องที่ไม่มีข้อความจริง → ไม่ต้องวางกล่องเปล่าทับ
      var thT = String(ln.th || '').trim(), srcT = String(ln.src || '').trim();
      if (!thT || (PUNCT.test(thT) && (!srcT || PUNCT.test(srcT)))) return;
      var fr = { x0: ln.x0, y0: ln.y0, x1: ln.x1, y1: ln.y1, th: ln.th };
      var col = sctx ? sampleColors(sctx, W, H, fr) : null;
      if (!col) col = { bg: [245, 245, 245], fg: [17, 17, 17], uniform: 1 };
      // เลือกวิธีอัตโนมัติ 3 แบบ
      var painted = (octx && !ln.sfx) ? inpaintBubble(sctx, octx, W, H, fr, col.bg) : null;
      var mode = painted ? 'canvas' : (col.uniform >= 0.5 ? 'box' : (ln.sfx ? 'outline' : 'box'));
      var fresh = !painted && col.uniform < 0.5 && !ln.sfx;         // พื้นไม่เรียบ/ข้อความบนภาพ → วาดช่องใหม่สีขาวขอบดำทับ
      if (fresh) col = { bg: [255, 255, 255], fg: [17, 17, 17], uniform: 1 };
      var useFr;
      if (painted) useFr = painted;                                 // 1) ลบตามรูปทรงช่องจริง
      else if (mode === 'box') {                                    // 2) พื้นเรียบ → กล่องสีพื้นคลุม (เผื่อสูงให้ตัวอักษรอ่านง่าย)
        var ex = (fr.x1 - fr.x0) * 0.07, ey = (fr.y1 - fr.y0) * 0.18;
        useFr = { x0: Math.max(0, fr.x0 - ex), y0: Math.max(0, fr.y0 - ey), x1: Math.min(1, fr.x1 + ex), y1: Math.min(1, fr.y1 + ey) };
      } else useFr = fr;                                            // 3) ลายยุ่ง → ตัวอักษรขอบหนา วางบนตำแหน่งเดิม
      if (fresh) {                                                  // ช่องใหม่คลุมข้อความเดิมให้พ้น
        var fx = (fr.x1 - fr.x0) * 0.08 + 0.01, fy = (fr.y1 - fr.y0) * 0.2 + 0.005;
        useFr = { x0: Math.max(0, fr.x0 - fx), y0: Math.max(0, fr.y0 - fy), x1: Math.min(1, fr.x1 + fx), y1: Math.min(1, fr.y1 + fy) };
      }
      if (mode !== 'canvas') {                                      // กล่องที่ซ้อนทับกัน: ดันออกตามแกนที่ซ้อนน้อยกว่า
        placed.forEach(function (q) {
          var iw = Math.min(useFr.x1, q.x1) - Math.max(useFr.x0, q.x0), ih = Math.min(useFr.y1, q.y1) - Math.max(useFr.y0, q.y0);
          if (iw <= 0 || ih <= 0 || iw * ih < 0.06 * Math.min((useFr.x1 - useFr.x0) * (useFr.y1 - useFr.y0), (q.x1 - q.x0) * (q.y1 - q.y0))) return;
          var g = 0.002, cu = (useFr.y0 + useFr.y1) / 2, cq = (q.y0 + q.y1) / 2, cux = (useFr.x0 + useFr.x1) / 2, cqx = (q.x0 + q.x1) / 2;
          if (ih * H <= iw * W) { if (cu >= cq) useFr.y0 = q.y1 + g; else useFr.y1 = q.y0 - g; }
          else if (cux >= cqx) useFr.x0 = q.x1 + g; else useFr.x1 = q.x0 - g;
        });
      }
      placed.push({ x0: useFr.x0, y0: useFr.y0, x1: useFr.x1, y1: useFr.y1 });
      var box = document.createElement('div');
      box.className = 'mttx-box';
      box.style.left = (useFr.x0 * 100) + '%';
      box.style.top = (useFr.y0 * 100) + '%';
      box.style.width = ((useFr.x1 - useFr.x0) * 100) + '%';
      box.style.height = ((useFr.y1 - useFr.y0) * 100) + '%';
      var inner = document.createElement('div');
      inner.className = 'mttx-in';
      inner.textContent = ln.th;
      box.appendChild(inner);
      if (mode === 'canvas') { paintText(box, col); box.__round = (ln.shape === 'round'); }
      else if (mode === 'box') paint(box, col, ln.shape || 'round');
      else paintOutline(box, col);
      box.__mode = mode;
      layer.appendChild(box);
      boxes.push({ el: box, round: box.__round });
    });
    var en = { img: img, wrap: wrap, layer: layer, boxes: boxes };
    entries.push(en);
    positionLayer(en);
    fitAll(en);
    if (RO) try { RO.observe(img); } catch (e) {}
  }
  function removeOverlay(img) {
    for (var i = entries.length - 1; i >= 0; i--) if (entries[i].img === img) {
      if (entries[i].layer) entries[i].layer.remove();
      entries.splice(i, 1);
    }
  }
  // ฟอนต์อ่านง่าย เริ่ม ~19px ย่อเฉพาะถ้าล้นกรอบ · กล่องที่สร้างใหม่ย่อไม่ต่ำกว่า 15 และยืดกล่องลงถ้าจำเป็น
  function fitAll(en) {
    en.boxes.forEach(function (b) {
      var el = b.el, inner = el.firstChild;
      if (!inner) return;
      if (el.__baseH) el.style.height = el.__baseH; else el.__baseH = el.style.height;
      var bw = el.clientWidth, bh = el.clientHeight;
      if (b.round) el.style.padding = Math.max(2, Math.round(bh * 0.12)) + 'px ' + Math.max(3, Math.round(bw * 0.12)) + 'px';
      else el.style.padding = Math.max(1, Math.round(bh * 0.06)) + 'px ' + Math.max(2, Math.round(bw * 0.05)) + 'px';
      var cs = getComputedStyle(el);
      var padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      var padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      var availH = el.clientHeight - padY, availW = el.clientWidth - padX;
      var min = (el.__mode === 'box') ? 15 : 12;        // กล่องที่สร้างใหม่ให้ตัวอักษรใหญ่พออ่าน
      var size = 19;
      el.style.fontSize = size + 'px';
      while (size > min && (inner.offsetHeight > availH || inner.scrollWidth > availW + 1)) { size--; el.style.fontSize = size + 'px'; }
      // กล่องสร้างใหม่: ถ้ายังล้นที่ฟอนต์ขั้นต่ำ ยืดกล่องลงให้พอดี (ตัวอักษรไม่เล็กลงอีก)
      if (el.__mode === 'box' && inner.offsetHeight > availH) el.style.height = (inner.offsetHeight + padY + 4) + 'px';
    });
  }
  var RO = (typeof ResizeObserver !== 'undefined') ? new ResizeObserver(function (list) {
    list.forEach(function (e) { entries.forEach(function (en) { if (en.img === e.target) { positionLayer(en); fitAll(en); } }); });
  }) : null;
  function repositionAll() { entries.forEach(function (en) { positionLayer(en); fitAll(en); }); }

  // ---------- แปล ----------
  function translateImg(img) {
    if (busy.has(img) || transDone.has(img)) return Promise.resolve();
    busy.add(img);
    img.style.outline = '3px dashed #f5a623';
    return toB64(img).then(function (r) {
      return new Promise(function (resolve) {
        chrome.runtime.sendMessage({ type: 'translate', b64: r.b64 }, function (res) {
          img.style.outline = '';
          busy.delete(img);
          if (!res || !res.ok) { toast('แปลไม่ได้: ' + ((res && res.err) || '')); resolve(); return; }
          transDone.add(img);                          // แปลแล้ว ไม่แปลซ้ำ
          if (res.data.lines.length) overlay(img, res.data.lines, r.canvas);
          resolve();
        });
      });
    }).catch(function (e) {
      img.style.outline = ''; busy.delete(img);
      toast('แปลไม่ได้: ' + (e.message || e));
    });
  }
  // ภาพที่อยู่ใกล้ๆ จอ (เผื่อ 500px) และยังไม่แปล
  function nearView(im) { var r = im.getBoundingClientRect(); return r.width > 0 && r.bottom > -500 && r.top < innerHeight + 500; }
  function autoTick() {
    if (!autoOn) return;
    [].slice.call(document.images).filter(eligible).filter(nearView)
      .filter(function (im) { return !busy.has(im) && !transDone.has(im); })
      .slice(0, 4)                                    // ทีละไม่กี่ภาพ กันยิง API รัวเกิน
      .forEach(translateImg);
  }
  function setFab(on) { if (fabLabel) fabLabel.textContent = on ? ' ⏹ หยุดแปล' : ' แปลทั้งหน้า'; }
  // กดครั้งเดียว = เปิดโหมดแปลทั้งหน้า แล้วแปลตามที่เลื่อนอ่านเรื่อยๆ (รองรับภาพโหลดทีหลัง/lazy) · กดอีกครั้ง = หยุด
  function translatePage() {
    autoOn = !autoOn;
    setFab(autoOn);
    if (autoOn) { toast('เริ่มแปลทั้งหน้า — เลื่อนอ่านได้เลย เดี๋ยวแปลตามให้'); autoTick(); }
    else toast('หยุดแปลอัตโนมัติแล้ว');
  }

  // ---------- ปุ่มลอย ----------
  function makeFab() {
    var wrap = document.createElement('div');
    wrap.className = 'mttx-fab';
    // × ปิดปุ่มลอยในหน้านี้ทันที
    var close = document.createElement('button');
    close.className = 'mttx-btn sm'; close.textContent = '✕';
    close.title = 'ปิดปุ่มลอยในหน้านี้';
    close.onclick = function () { if (fabWrap) { fabWrap.remove(); fabWrap = null; } };
    var eye = document.createElement('button');
    eye.className = 'mttx-btn sm'; eye.textContent = '👁';
    eye.title = 'ซ่อน/แสดงคำแปล';
    eye.onclick = function () {
      visible = !visible;
      entries.forEach(function (en) { en.layer.style.display = visible ? '' : 'none'; });
    };
    var btn = document.createElement('button');
    btn.className = 'mttx-btn';
    var ic = document.createElement('img');
    try { ic.src = chrome.runtime.getURL('icons/icon-48.png'); } catch (e) {}
    ic.style.cssText = 'width:20px;height:20px;border-radius:50%;vertical-align:middle;margin-right:7px';
    btn.appendChild(ic);
    fabLabel = document.createTextNode(' แปลทั้งหน้า');
    btn.appendChild(fabLabel);
    btn.onclick = translatePage;
    wrap.appendChild(close); wrap.appendChild(eye); wrap.appendChild(btn);
    document.body.appendChild(wrap);
    fabWrap = wrap;
  }

  // กล่องฝังอยู่ในภาพแล้ว (ไม่ต้องจับ scroll) — อัปเดตแค่ตอนหน้าต่างปรับขนาด; การเปลี่ยนขนาดภาพมี ResizeObserver จัดการ
  var raf = 0;
  function schedule() { if (raf) return; raf = requestAnimationFrame(function () { raf = 0; repositionAll(); }); }
  addEventListener('resize', schedule, true);
  setInterval(autoTick, 1500);      // โหมดแปลทั้งหน้า: แปลภาพที่เลื่อนมาถึงเรื่อยๆ

  // แสดง/ซ่อนปุ่มลอยตามการตั้งค่า
  function showFab() {
    if (cfg.fab === false) { if (fabWrap) { fabWrap.remove(); fabWrap = null; } return; }
    if (fabWrap) return;
    if (document.body) makeFab();
    else addEventListener('DOMContentLoaded', makeFab, { once: true });
  }

  // ---------- เริ่ม ----------
  chrome.runtime.sendMessage({ type: 'getcfg' }, function (res) {
    if (res && res.ok) cfg = res.cfg;
    applyFont(cfg.font);
    showFab();
    if (cfg.auto) setTimeout(translatePage, 1200);
  });
  chrome.runtime.onMessage.addListener(function (msg) {
    if (msg.type === 'translatePage') translatePage();
    if (msg.type === 'cfg') { Object.assign(cfg, msg.cfg); applyFont(cfg.font); showFab(); }
  });
})();
