// สคริปต์นี้ถูกใส่เข้าไปในทุกหน้าเว็บที่เปิดในแอป
// หน้าที่: หาภาพการ์ตูน ส่งให้แอปอ่าน+แปล แล้ววางคำแปลทับตัวอักษรเดิม (กลืนกับสีช่องคำพูด)
// และมี "โหมดอ่าน" ที่ดึงภาพทั้งตอนมาเรียงให้เลื่อนอ่านยาวๆ หรือปัดทีละหน้า
(function () {
  'use strict';
  if (window.__mtt) { window.__mtt.scan(); return; }
  var A = window.MTTAndroid;
  if (!A) return;

  var cfg = { lang: 'ja', auto: true, tap: false, tag: '', reader: '' };
  try { cfg = JSON.parse(A.getConfig()); } catch (e) {}

  var MIN_NATURAL = 250, MIN_SHOWN = 150, MAX_PARALLEL = 2;
  var S = {
    visible: true,
    entries: new Map(),   // img -> overlay
    pending: new Map(),   // id -> job
    queue: [],
    outstanding: 0,
    seq: 0,
    all: false,           // กำลัง "แปลทั้งตอน"
    allSet: null,
    speaking: false,      // กำลังอ่านออกเสียง
    speakEls: null
  };
  var R = { root: null, mode: '', prevHtml: '', prevBody: '', counter: null, prog: null, next: '' };
  // แปลตอนถัดไปเตรียมไว้ (ผลเก็บในแอป เปิดตอนถัดไปแล้วได้ภาษาไทยทันที)
  var PF = { url: '', started: false, queue: [], out: 0, total: 0 };
  // น้องมาสคอตในโหมดอ่าน เปลี่ยนท่าตามสถานะการแปล
  var MA = { wrap: null, img: null, bub: null, cache: {}, hideT: null };
  var MA_SET = { idle: [11, 16, 19], translating: [10, 11, 24], success: [7, 16, 25], error: [4, 8, 18] };

  var css = document.createElement('style');
  css.textContent =
    '.mtt-layer{position:absolute;pointer-events:none;z-index:2147483000;margin:0;padding:0}' +
    '.mtt-box{position:absolute;pointer-events:auto;box-sizing:border-box;overflow:hidden;' +
    'display:flex;flex-direction:column;align-items:stretch;justify-content:center;text-align:center;' +
    'padding:2px 4px;line-height:1.42;font-weight:700;letter-spacing:0;' +
    "font-family:'Noto Sans Thai','Sarabun','Leelawadee UI',sans-serif;word-break:break-word;overflow-wrap:anywhere;" +
    '-webkit-tap-highlight-color:transparent}' +
    '.mtt-box.mtt-orig{background:rgba(255,246,190,.97)!important;color:#111!important;box-shadow:0 0 0 1px rgba(0,0,0,.25)!important}' +
    '.mtt-in{display:block;width:100%;margin:0;padding:0}' +
    '.mtt-who{display:block;font-size:.72em;font-weight:500;color:#7a4b00;margin-bottom:2px}' +
    '.mtt-working{outline:3px dashed #f5a623!important;outline-offset:-3px}' +
    // โหมดอ่าน
    '.mtt-reader{position:fixed;top:0;left:0;right:0;bottom:0;z-index:2147483200;background:#111;margin:0;padding:0;' +
    'overscroll-behavior:contain;-webkit-overflow-scrolling:touch}' +
    '.mtt-reader.mtt-v{overflow-y:auto;overflow-x:hidden}' +
    '.mtt-reader.mtt-v .mtt-page{position:relative;margin:0 auto;max-width:1000px}' +
    '.mtt-reader.mtt-v .mtt-rimg{display:block;width:100%;height:auto;min-height:120px;margin:0;border:0}' +
    '.mtt-reader.mtt-h,.mtt-reader.mtt-hr{display:flex;overflow-x:auto;overflow-y:hidden;scroll-snap-type:x mandatory}' +
    '.mtt-reader.mtt-hr{direction:rtl}' +
    '.mtt-reader.mtt-h .mtt-page,.mtt-reader.mtt-hr .mtt-page{position:relative;flex:0 0 100%;height:100%;' +
    'display:flex;align-items:center;justify-content:center;scroll-snap-align:start;direction:ltr}' +
    '.mtt-reader.mtt-h .mtt-rimg,.mtt-reader.mtt-hr .mtt-rimg{display:block;max-width:100%;max-height:100%;width:auto;height:auto}' +
    '.mtt-end{color:#ddd;font:16px sans-serif;text-align:center;padding:40px 16px 80px;box-sizing:border-box}' +
    '.mtt-reader.mtt-h .mtt-end,.mtt-reader.mtt-hr .mtt-end{flex:0 0 100%;display:flex;flex-direction:column;' +
    'justify-content:center;scroll-snap-align:start;direction:ltr}' +
    '.mtt-rbtn{display:inline-block;background:#3b5bdb;color:#fff;border-radius:22px;padding:12px 22px;margin:8px;' +
    'font:600 16px sans-serif;border:0}' +
    '.mtt-rbtn.mtt-grey{background:#555}' +
    '.mtt-fab{position:fixed;z-index:2147483600;background:rgba(0,0,0,.55);color:#fff;border-radius:16px;' +
    'font:13px sans-serif;padding:6px 10px;pointer-events:auto}' +
    '.mtt-close{top:8px;right:8px;font-size:16px;padding:6px 12px}' +
    '.mtt-count{bottom:8px;left:50%;transform:translateX(-50%);pointer-events:none}' +
    '.mtt-prog{top:8px;left:8px;pointer-events:none;display:none}' +
    '.mtt-save{top:8px;right:56px;font-size:16px;padding:6px 10px}' +
    '.mtt-speak{top:8px;right:102px;font-size:16px;padding:6px 10px}' +
    '.mtt-ma{position:absolute;left:6px;bottom:54px;width:56px;z-index:2147483300;pointer-events:none;text-align:center;display:none;opacity:.92}' +
    '.mtt-maimg{width:100%;filter:drop-shadow(0 4px 8px #000a);animation:mtt-br 3s ease-in-out infinite}' +
    '@keyframes mtt-br{50%{transform:translateY(-4px)}}' +
    '.mtt-mabub{background:rgba(22,13,18,.92);border:2px solid rgba(255,255,255,.92);color:#fff;border-radius:13px;padding:5px 9px;font:12px sans-serif;margin-bottom:5px;display:none;box-shadow:0 0 10px rgba(255,255,255,.5),0 0 3px #fff}' +
    '.mtt-box.mtt-reading{outline:3px solid #f5a623!important;outline-offset:2px;box-shadow:0 0 0 2px #f5a623,0 0 10px 3px rgba(245,166,35,.6)!important}' +
    '.mtt-auto{bottom:8px;right:8px;padding:0;display:flex;gap:2px}' +
    '.mtt-ab{display:inline-block;min-width:40px;text-align:center;font-size:18px;padding:8px 6px}';
  (document.head || document.documentElement).appendChild(css);

  // ---------- ฟอนต์คำแปล (เลือกได้ โหลดจาก Google Fonts ตอนเปิด ถ้าออฟไลน์จะใช้ฟอนต์ระบบแทน) ----------
  var FONTS = {
    'default': { fam: "'Noto Sans Thai','Sarabun','Leelawadee UI',sans-serif", g: '' },
    'itim':    { fam: "'Itim',sans-serif", g: 'Itim' },
    'mali':    { fam: "'Mali',cursive", g: 'Mali:wght@400;500;700' },
    'sarabun': { fam: "'Sarabun',sans-serif", g: 'Sarabun:wght@400;700' },
    'kanit':   { fam: "'Kanit',sans-serif", g: 'Kanit:wght@400;600;700' },
    'mitr':    { fam: "'Mitr',sans-serif", g: 'Mitr:wght@400;500;700' },
    'charm':   { fam: "'Charmonman',cursive", g: 'Charmonman:wght@400;700' }
  };
  var fontStyle = null, loadedFonts = {};
  function applyFont(name) {
    var f = FONTS[name] || FONTS['default'];
    if (f.g && !loadedFonts[f.g]) {
      loadedFonts[f.g] = 1;
      try {
        var lk = document.createElement('link');
        lk.rel = 'stylesheet';
        lk.href = 'https://fonts.googleapis.com/css2?family=' + f.g + '&display=swap';
        (document.head || document.documentElement).appendChild(lk);
      } catch (e) {}
    }
    if (!fontStyle) {
      fontStyle = document.createElement('style');
      (document.head || document.documentElement).appendChild(fontStyle);
    }
    fontStyle.textContent = '.mtt-box,.mtt-box .mtt-in{font-family:' + f.fam + '!important}';
  }
  applyFont(cfg.font);

  function src(img) { return img.currentSrc || img.src || ''; }
  function inReader(img) { return !!(R.root && R.root.contains(img)); }
  function eligible(img) {
    return img.isConnected && img.complete && src(img) &&
      img.naturalWidth >= MIN_NATURAL && img.naturalHeight >= MIN_NATURAL &&
      (img.offsetWidth >= MIN_SHOWN || inReader(img));
  }
  function inView(img) {
    var r = img.getBoundingClientRect();
    return r.bottom > -window.innerHeight && r.top < window.innerHeight * 2 &&
      r.right > -window.innerWidth && r.left < window.innerWidth * 2 && r.width > 0;
  }

  // ---------- คิว ----------
  function request(img, force) {
    if (R.root && !inReader(img)) return;          // เปิดโหมดอ่านอยู่ ไม่ต้องแปลภาพของหน้าเว็บที่อยู่ข้างหลัง
    if (!force && !eligible(img)) return;
    if (!img.complete || !src(img)) return;
    var s = src(img);
    var en = S.entries.get(img);
    if (en && en.src === s && en.lang === cfg.lang && en.tag === cfg.tag) return;
    var key = s + '|' + cfg.lang + '|' + cfg.tag;
    if (img.__mttKey === key) return;      // อยู่ในคิวแล้ว
    img.__mttKey = key;
    S.queue.push(img);
    pump();
  }

  function dist(img) {
    var r = img.getBoundingClientRect();
    return Math.abs(r.top) + Math.abs(r.left);
  }

  function pump() {
    while (S.outstanding < MAX_PARALLEL && S.queue.length) {
      S.queue.sort(function (a, b) { return dist(a) - dist(b); });   // ภาพที่ใกล้จอที่สุดก่อน
      var img = S.queue.shift();
      if (!img.isConnected) { img.__mttKey = null; continue; }
      send(img);
    }
  }

  function send(img) {
    var s = src(img);
    var id = 'm' + (++S.seq);
    S.pending.set(id, { img: img, src: s, lang: cfg.lang, tag: cfg.tag });
    S.outstanding++;
    img.classList.add('mtt-working');
    mascot('translating', 'กำลังแปล…');
    if (/^(blob:|data:)/.test(s)) {
      try {
        var c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        c.getContext('2d').drawImage(img, 0, 0);
        A.translateData(id, c.toDataURL('image/jpeg', 0.92), location.href, cfg.lang);
      } catch (e) {
        api.onError(id, 'ภาพนี้ถูกป้องกัน อ่านไม่ได้');
      }
    } else {
      A.translateUrl(id, s, location.href, cfg.lang);
    }
  }

  function finish(id) {
    var job = S.pending.get(id);
    if (!job) return null;
    S.pending.delete(id);
    S.outstanding = Math.max(0, S.outstanding - 1);
    job.img.classList.remove('mtt-working');
    job.img.__mttKey = null;
    if (S.allSet && S.allSet.has(job.img)) { S.allSet.delete(job.img); progress(); }
    setTimeout(function () { pump(); pumpPrefetch(); }, 0);
    return job;
  }

  // ---------- วางคำแปล ----------
  function removeEntry(img) {
    var en = S.entries.get(img);
    if (!en) return;
    if (en.layer) en.layer.remove();
    S.entries.delete(img);
  }

  function hexLum(h) {
    if (!h || h.length < 7) return 1;
    var r = parseInt(h.substr(1, 2), 16), g = parseInt(h.substr(3, 2), 16), b = parseInt(h.substr(5, 2), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }

  // ทรงช่องใหม่แบบมน: มุมโค้งน้อยกว่าวงรีเต็ม + ขยายกรอบ 1.26 เท่า มุมกรอบข้อความเดิมจึงอยู่ในช่องทั้งหมด (วงรีเต็มทำให้ตัวอักษรเดิมโผล่ตรงมุม)
  var ROUND_R = '30% / 34%';
  var PUNCT = /^[\s.\u2026\u00b7\u30fb\u3002\u3001,!?\uff01\uff1f~\uff5e\-\u2014\u2013_*]+$/;

  // กล่องคำแปลมี 3 แบบ: poly = ระบายตามรูปทรงช่องจริง (SVG) · rect = กล่องสี่เหลี่ยมทึบ (ช่องบรรยาย)
  // new = ไม่เจอขอบช่อง/ข้อความอยู่บนภาพ → วาดช่องใหม่สีขาวขอบดำทับ (เสียงประกอบบนภาพใช้แผ่นโปร่งแสง)
  function paint(box, it) {
    var bg = it.bg || '#ffffff', fg = it.fg || '#111111';
    var u = it.u || 0;
    if (u < 0.6) { bg = '#ffffff'; fg = '#111111'; }          // พื้นไม่เรียบ: ช่องใหม่สีขาวเสมอ
    var lb = hexLum(bg), lf = hexLum(fg);
    if (Math.abs(lb - lf) < 0.35) fg = lb > 0.5 ? '#111111' : '#f5f5f5';
    box.style.color = fg;
    box.style.fontWeight = cfg.fontBold === false ? '500' : '700';
    box.style.overflow = 'hidden';
    box.style.border = '';
    box.style.opacity = '';
    box.__noGrow = false;
    if (u >= 0.6 && it.shape === 'poly' && it.poly && it.poly.length >= 12) {
      box.style.background = 'transparent';
      box.style.borderRadius = '0';
      box.style.boxShadow = 'none';
      box.style.textShadow = '';
      box.style.overflow = 'visible';
      box.__mode = 'poly'; box.__round = false; box.__noGrow = true;
    } else if (u >= 0.6 && it.shape === 'rect') {
      box.style.background = bg;
      box.style.border = '2px solid #111';                       // ขอบดำเสมอ
      box.style.borderRadius = '4px';
      box.style.boxShadow = 'none';
      box.style.textShadow = '';
      box.__mode = 'rect'; box.__round = false;
    } else {
      var wide = (it.x1 - it.x0) / Math.max(1, it.y1 - it.y0) > 3.2;
      box.style.background = bg;
      box.style.border = '2px solid #111';
      box.style.borderRadius = wide ? '14px' : ROUND_R;
      box.style.boxShadow = 'none';
      box.style.textShadow = '';
      box.__mode = 'new'; box.__round = !wide;
    }
  }

  // ข้อความอยู่ในกล่องชั้นใน เพื่อวัดขนาดได้ถูก (ไม่ให้ข้อความล้นแล้วโดนตัดขอบ)
  function setText(box, it, orig) {
    box.textContent = '';
    var inner = document.createElement('div');
    inner.className = 'mtt-in';
    if (orig) {
      if (it.who) {
        var w = document.createElement('span');
        w.className = 'mtt-who';
        w.textContent = it.who;
        inner.appendChild(w);
      }
      inner.appendChild(document.createTextNode(it.s));
    } else {
      inner.appendChild(document.createTextNode(it.t || it.s));
    }
    if (box.__svg) box.insertBefore(box.__svg, box.firstChild);
    box.appendChild(inner);
  }

  function build(job, res) {
    var img = job.img;
    removeEntry(img);
    var entry = { img: img, src: job.src, lang: job.lang, tag: job.tag, W: res.W, H: res.H, items: [], layer: null, last: '' };
    S.entries.set(img, entry);
    if (!res.items || !res.items.length) return;

    var anchor = (img.parentElement && img.parentElement.tagName === 'PICTURE') ? img.parentElement : img;
    var parent = anchor.parentElement || document.body;
    var layer = document.createElement('div');
    layer.className = 'mtt-layer';
    layer.style.display = S.visible ? '' : 'none';
    parent.insertBefore(layer, anchor.nextSibling);
    entry.layer = layer;

    res.items.forEach(function (it) {
      // OCR/AI เติม "…" ลงช่องที่ไม่มีข้อความจริง → ไม่ต้องวางกล่องเปล่าทับ
      var tt = String(it.t || it.s || '').trim(), ss = String(it.s || '').trim();
      if (!tt || (PUNCT.test(tt) && (!ss || PUNCT.test(ss)))) return;
      var box = document.createElement('div');
      box.className = 'mtt-box';
      box.__who = it.who || '';
      paint(box, it);
      setText(box, it, false);
      var holdT = null, held = false;
      var idx = entry.items.length;
      function startHold() {
        held = false;
        clearTimeout(holdT);
        holdT = setTimeout(function () {
          held = true;
          A.editLine(job.src, idx, it.s || '', it.t || '', it.who || '');
        }, 550);
      }
      function stopHold() { clearTimeout(holdT); }
      box.addEventListener('touchstart', startHold, { passive: true });
      box.addEventListener('touchmove', stopHold, { passive: true });
      box.addEventListener('touchend', stopHold, { passive: true });
      box.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      box.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        if (held) { held = false; return; }      // เพิ่งกดค้างเพื่อแก้คำแปล ไม่ต้องสลับต้นฉบับ
        var orig = box.classList.toggle('mtt-orig');
        setText(box, it, orig);
        fit(box);
      }, true);
      layer.appendChild(box);
      entry.items.push({ d: it, el: box });
    });
    position(entry);
  }

  function pip(pts, x, y) {
    var c = false;
    for (var i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
      var ax = pts[i], ay = pts[i + 1], bx = pts[j], by = pts[j + 1];
      if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) c = !c;
    }
    return c;
  }
  // สี่เหลี่ยมใหญ่สุดที่อยู่ในโพลีกอนได้ (กึ่งกลางช่อง) ใช้เป็นพื้นที่วางข้อความ
  function inscribed(pts, bx0, by0, bw, bh) {
    var ar = Math.max(0.5, Math.min(2.6, bw / bh)), cx = bx0 + bw / 2, cy = by0 + bh / 2;
    var offs = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]];
    function inside(s) {
      for (var i = 0; i < offs.length; i++) if (!pip(pts, cx + offs[i][0] * s * ar, cy + offs[i][1] * s)) return false;
      return true;
    }
    var lo = 0, hi = bh / 2;
    for (var k = 0; k < 14; k++) { var m = (lo + hi) / 2; if (inside(m)) lo = m; else hi = m; }
    return { x: cx - lo * ar, y: cy - lo, w: lo * ar * 2, h: lo * 2 };
  }
  var NS = 'http://www.w3.org/2000/svg';
  function polySvg(d, bx0, by0, bw, bh) {
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + bw + ' ' + bh);
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;pointer-events:none;z-index:-1';
    var pts = [];
    for (var i = 0; i < d.poly.length; i += 2) pts.push((d.poly[i] - bx0).toFixed(1) + ',' + (d.poly[i + 1] - by0).toFixed(1));
    var pg = document.createElementNS(NS, 'polygon');
    pg.setAttribute('points', pts.join(' '));
    pg.setAttribute('fill', d.bg || '#ffffff');
    pg.setAttribute('stroke', '#111');                               // ขอบดำรอบรูปทรงจริง
    pg.setAttribute('stroke-width', '2.2');
    pg.setAttribute('stroke-linejoin', 'round');
    pg.setAttribute('vector-effect', 'non-scaling-stroke');
    svg.appendChild(pg);
    return svg;
  }
  function overflowed(el) {
    var inner = el.querySelector('.mtt-in');
    if (!inner) return false;
    var cs = getComputedStyle(el);
    var avail = el.clientHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0);
    return inner.offsetHeight > avail + 1;
  }

  function position(entry) {
    if (!entry.layer) return;
    var img = entry.img;
    var w = img.offsetWidth, h = img.offsetHeight;
    var sig = img.offsetLeft + ',' + img.offsetTop + ',' + w + ',' + h;
    if (sig === entry.last) return;
    entry.last = sig;
    var L = entry.layer;
    if (!w || !h) { L.style.visibility = 'hidden'; return; }
    L.style.visibility = '';
    L.style.left = img.offsetLeft + 'px';
    L.style.top = img.offsetTop + 'px';
    L.style.width = w + 'px';
    L.style.height = h + 'px';
    var sx = w / entry.W, sy = h / entry.H;
    entry.items.forEach(function (o) {
      var d = o.d, el = o.el;
      if (el.__mode === 'poly' && d.poly) {
        var xs = [], ys = [];
        for (var i = 0; i < d.poly.length; i += 2) { xs.push(d.poly[i]); ys.push(d.poly[i + 1]); }
        var bx0 = Math.min.apply(null, xs), bx1 = Math.max.apply(null, xs), by0 = Math.min.apply(null, ys), by1 = Math.max.apply(null, ys);
        var pw = bx1 - bx0, ph = by1 - by0;
        if (!d.__ir) d.__ir = inscribed(d.poly, bx0, by0, pw, ph);
        var ir = d.__ir;
        if (!el.__svg) { el.__svg = polySvg(d, bx0, by0, pw, ph); el.insertBefore(el.__svg, el.firstChild); }
        el.style.left = bx0 * sx + 'px'; el.style.top = by0 * sy + 'px';
        el.style.width = pw * sx + 'px'; el.style.height = ph * sy + 'px';
        el.style.padding = Math.max(0, (ir.y - by0) * sy) + 'px ' + Math.max(0, (bx1 - ir.x - ir.w) * sx) + 'px ' +
          Math.max(0, (by1 - ir.y - ir.h) * sy) + 'px ' + Math.max(0, (ir.x - bx0) * sx) + 'px';
        el.__baseH = ph * sy + 'px';
        fit(el);
        if (overflowed(el)) {
          // ข้อความไม่พอดีในช่องเดิม: เปลี่ยนเป็นวาดช่องใหม่ที่ใหญ่พอ
          if (el.__svg) { el.__svg.remove(); el.__svg = null; }
          d.shape = 'new';
          paint(el, d);
          el.__mode = 'new'; el.__round = true; el.__noGrow = false;
          el.style.background = '#ffffff'; el.style.color = '#111111'; el.style.border = '2px solid #111';
          el.style.borderRadius = ROUND_R; el.style.overflow = 'hidden';
          layoutBox(el, d, sx, sy, w, h);
        }
        return;
      }
      layoutBox(el, d, sx, sy, w, h);
    });
    separate(entry);
  }

  // กล่องสี่เหลี่ยม/ช่องใหม่: จัดตำแหน่งตามกรอบข้อความ (ช่องสี่เหลี่ยมใช้ขอบช่องจริง)
  function layoutBox(el, d, sx, sy, w, h) {
    var pad = 5, X0 = d.x0, X1 = d.x1, Y0 = d.y0, Y1 = d.y1;
    if (el.__mode === 'rect' && d.ex0 != null && d.ex1 > d.ex0 && d.ey1 > d.ey0) {
      X0 = Math.min(X0, d.ex0); X1 = Math.max(X1, d.ex1); Y0 = Math.min(Y0, d.ey0); Y1 = Math.max(Y1, d.ey1);
      pad = 3;                                   // เลยออกไปคลุมเส้นขอบเดิมของช่อง ไม่ให้เศษเส้นโผล่
    }
    var bw = (X1 - X0) * sx + pad * 2;
    var bh = (Y1 - Y0) * sy + pad * 2;
    var cx = (X0 + X1) / 2 * sx, cy = (Y0 + Y1) / 2 * sy;
    if (el.__mode === 'new') { if (el.__round) { bw *= 1.26; bh *= 1.24; } else { bw *= 1.12; bh *= 1.1; } }   // ช่องใหม่คลุมข้อความเดิมให้พ้น (ทรงมน: เผื่อมุมโค้งให้คลุมมุมกรอบข้อความเดิมด้วย)
    // ช่องคำพูดแนวตั้ง (ญี่ปุ่น/จีน) แคบเกินสำหรับภาษาไทย → ขยายออกด้านข้าง
    bw = Math.max(bw, Math.min(bh * 0.8, w * 0.45), 72);
    bh = Math.max(bh, 32);
    bw = Math.min(bw, w); bh = Math.min(bh, h);
    el.style.left = Math.max(0, Math.min(w - bw, cx - bw / 2)) + 'px';
    el.style.top = Math.max(0, Math.min(h - bh, cy - bh / 2)) + 'px';
    el.style.width = bw + 'px';
    el.style.height = bh + 'px';
    // ช่องทรงกลม/วงรี: เว้นขอบในให้ข้อความอยู่ในวงจริง ไม่หลุดไปตรงมุม
    el.style.padding = padFor(el, bw, bh);
    el.__baseH = bh + 'px';
    fit(el);
  }

  // ช่องใหม่ที่ซ้อนทับกล่องอื่น: ดันออกตามแกนที่ซ้อนน้อยกว่า แล้วจัดตัวอักษรใหม่
  function rectOf(el) { return { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }; }
  function separate(entry) {
    entry.items.forEach(function (o) {
      var p = o.el;
      if (p.__mode !== 'new') return;
      entry.items.forEach(function (q) {
        if (q === o) return;
        var r = rectOf(p), s = rectOf(q.el);
        var iw = Math.min(r.x + r.w, s.x + s.w) - Math.max(r.x, s.x), ih = Math.min(r.y + r.h, s.y + s.h) - Math.max(r.y, s.y);
        if (iw <= 0 || ih <= 0 || iw * ih < 0.06 * Math.min(r.w * r.h, s.w * s.h)) return;
        var nx = r.x, ny = r.y, nw = r.w, nh = r.h, gap = 2;
        if (ih <= iw) {
          if (r.y + r.h / 2 >= s.y + s.h / 2) { ny = s.y + s.h + gap; nh = r.y + r.h - ny; } else nh = s.y - gap - r.y;
        } else if (r.x + r.w / 2 >= s.x + s.w / 2) { nx = s.x + s.w + gap; nw = r.x + r.w - nx; } else nw = s.x - gap - r.x;
        if (nw < 30 || nh < 18 || nw < r.w * 0.4 || nh < r.h * 0.4) return;
        p.style.left = nx + 'px'; p.style.top = ny + 'px'; p.style.width = nw + 'px'; p.style.height = nh + 'px';
        p.__baseH = nh + 'px';
        fit(p);
      });
    });
  }

  // ช่วงขนาดตัวอักษรที่อ่านง่าย คิดจากความกว้างภาพที่แสดงจริง (px หน้าจอ): ต่ำสุดไม่เล็กกว่า ~13px
  function fontRange(el) {
    var L = el.parentElement, lw = (L && L.offsetWidth) || 400, sc = cfg.fontScale || 1;
    var pref = Math.max(15, Math.min(28, Math.round(lw * 0.042))) * sc;
    var min = Math.max(10, Math.round(Math.max(13, Math.min(20, Math.round(lw * 0.034)), Math.round(pref * 0.9)) * Math.min(1, sc)));
    return { pref: pref, max: pref * 1.3, min: min, lw: lw, lh: (L && L.offsetHeight) || 600 };
  }
  // ช่องทรงมนเว้นขอบในให้ข้อความอยู่ในวงจริง ไม่หลุดไปตรงมุม
  function padFor(el, bw, bh) {
    return el.__round ? Math.max(2, Math.round(bh * 0.12)) + 'px ' + Math.max(3, Math.round(bw * 0.12)) + 'px' : '';
  }
  // หาขนาดตัวอักษรใหญ่สุด (ไม่เกินขนาดที่อ่านสบาย) ที่ใส่ลงกล่องได้ ถ้าลงไปถึงขนาดต่ำสุดที่อ่านง่ายแล้วยังไม่พอ
  // ให้ "ขยายกล่อง" (กว้างก่อน แล้วค่อยสูง) แทนการย่อตัวอักษรจนเล็ก กล่องช่องเดิม (poly) ไม่ขยาย ผู้เรียกจะเปลี่ยนเป็นช่องใหม่เอง
  function fit(el) {
    var inner = el.querySelector('.mtt-in');
    if (!inner) return;
    if (el.__baseH) el.style.height = el.__baseH;          // คืนความสูงเดิมก่อนวัดใหม่
    el.__baseH = el.style.height;
    var z = fontRange(el);
    function room() {
      var cs = getComputedStyle(el);
      var padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      var padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      return { padY: padY, avail: el.clientHeight - padY, w: el.clientWidth - padX };
    }
    function over() { var r = room(); return inner.offsetHeight > r.avail || inner.scrollWidth > r.w + 1; }
    var r0 = room();
    var size = Math.round(Math.max(z.pref, Math.min(z.max, r0.avail * 0.5)));
    el.style.fontSize = size + 'px';
    while (size > z.min && over()) { size -= 1; el.style.fontSize = size + 'px'; }
    if (el.__noGrow || !over()) return;
    // ยังล้นที่ขนาดต่ำสุด → ขยายกล่อง (คงจุดกึ่งกลาง ไม่ล้นขอบภาพ)
    for (var g = 0; g < 18 && over(); g++) {
      var r = room(), bw = el.offsetWidth, bh = el.offsetHeight, nw = bw, nh = bh;
      if (inner.scrollWidth > r.w + 1) nw = Math.min(z.lw, bw * 1.18);
      else if (bw < z.lw * 0.88 && bw / bh < 3) nw = Math.min(z.lw * 0.9, bw * 1.14);
      else nh = Math.min(z.lh, Math.max(bh + 4, inner.offsetHeight + r.padY + 8));
      if (nw === bw && nh === bh) break;
      var nx = Math.max(0, Math.min(z.lw - nw, el.offsetLeft - (nw - bw) / 2));
      var ny = Math.max(0, Math.min(z.lh - nh, el.offsetTop - (nh - bh) / 2));
      el.style.left = nx + 'px'; el.style.top = ny + 'px';
      el.style.width = nw + 'px'; el.style.height = nh + 'px';
      el.style.padding = padFor(el, nw, nh);
      el.__baseH = nh + 'px';
    }
  }

  // ---------- หาภาพ ----------
  var io = new IntersectionObserver(function (list) {
    list.forEach(function (en) {
      en.target.__mttIn = en.isIntersecting;
      if (en.isIntersecting && cfg.auto) request(en.target);
    });
  }, { rootMargin: '600px 600px' });

  function scan() {
    var imgs = document.getElementsByTagName('img');
    for (var i = 0; i < imgs.length; i++) {
      var img = imgs[i];
      if (img.__mttSeen) continue;
      img.__mttSeen = true;
      io.observe(img);
      img.addEventListener('load', onImgLoad);
    }
  }
  function onImgLoad(e) {
    var img = e.target;
    var en = S.entries.get(img);
    if (en && en.src !== src(img)) removeEntry(img);
    if ((cfg.auto && img.__mttIn) || (S.all && (!R.root || inReader(img)))) request(img);
  }

  var scanTimer = null;
  new MutationObserver(function () {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(scan, 300);
  }).observe(document.documentElement, { childList: true, subtree: true });
  scan();

  // แตะที่ภาพเพื่อแปล (โหมดแตะ)
  document.addEventListener('click', function (e) {
    if (!cfg.tap) return;
    if (e.target.closest && (e.target.closest('.mtt-box') || e.target.closest('.mtt-rbtn') || e.target.closest('.mtt-fab'))) return;
    var els = document.elementsFromPoint(e.clientX, e.clientY);
    for (var i = 0; i < els.length; i++) {
      if (els[i].tagName === 'IMG' && els[i].naturalWidth >= 100 && (!R.root || inReader(els[i]))) {
        e.preventDefault(); e.stopPropagation();
        request(els[i], true);
        A.setStatus('กำลังแปลภาพที่แตะ…');
        return;
      }
    }
  }, true);

  setInterval(function () {
    S.entries.forEach(function (en, img) {
      if (!img.isConnected) { removeEntry(img); return; }
      if (en.src !== src(img)) { removeEntry(img); if (cfg.auto) request(img); return; }
      position(en);
    });
  }, 700);

  // =====================================================================
  // โหมดอ่าน
  function lazySrc(img) {
    var names = ['data-src', 'data-original', 'data-lazy-src', 'data-lazy', 'data-url', 'data-echo', 'data-cfsrc'];
    for (var i = 0; i < names.length; i++) {
      var v = img.getAttribute(names[i]);
      if (v && !/^data:/.test(v.trim())) return v.trim();
    }
    var ss = img.getAttribute('data-srcset') || img.getAttribute('data-lazy-srcset');
    if (ss) return ss.trim().split(/\s+/)[0];
    return '';
  }

  function absUrl(u) {
    try { return new URL(u, location.href).href; } catch (e) { return u; }
  }

  function collectPages() {
    var out = [], seen = {};
    var vw = document.documentElement.clientWidth || window.innerWidth;
    var imgs = document.getElementsByTagName('img');
    for (var i = 0; i < imgs.length; i++) {
      var img = imgs[i];
      if (inReader(img)) continue;
      var lz = lazySrc(img);
      var loaded = img.complete && img.naturalWidth >= MIN_NATURAL && img.naturalHeight >= 200;
      var shown = img.offsetWidth;
      var u = '';
      if (loaded && (shown >= vw * 0.45 || img.naturalWidth >= 600) && !/^data:/.test(src(img))) u = src(img);
      else if (lz && (shown >= vw * 0.4 || shown === 0 && img.closest && img.closest('[class*=chapter],[class*=reader],[id*=chapter],[id*=reader],[class*=content]'))) u = absUrl(lz);
      if (!u || /\.(svg|gif)(\?|$)/i.test(u)) continue;
      if (seen[u]) continue;
      seen[u] = 1;
      out.push(u);
    }
    return out;
  }

  function findNext() {
    var rel = document.querySelector('a[rel~="next"][href]');
    if (rel && /^https?:/.test(rel.href)) return rel.href;
    var re = /(next|ถัดไป|ต่อไป|ตอนต่อ|下一|下一章|下一话|下一話|다음|次へ|次の話)/i;
    var bad = /(prev|ก่อน|ย้อน|上一|이전|前の)/i;
    var here = location.href.split('#')[0];
    var as = document.querySelectorAll('a[href]');
    for (var i = 0; i < as.length; i++) {
      var a = as[i];
      if (inReader(a)) continue;
      var t = (a.textContent || '') + ' ' + (a.getAttribute('title') || '') + ' ' +
        (a.getAttribute('class') || '') + ' ' + (a.id || '') + ' ' + (a.getAttribute('aria-label') || '');
      if (!re.test(t) || bad.test(t)) continue;
      var h = a.href.split('#')[0];
      if (/^https?:/.test(h) && h !== here) return a.href;
    }
    return '';
  }

  function updateCounter() {
    if (!R.root || !R.counter) return;
    var pages = R.root.querySelectorAll('.mtt-page'), n = pages.length, cur = 0;
    for (var i = 0; i < n; i++) {
      var r = pages[i].getBoundingClientRect();
      if (R.mode === 'v' ? r.top < window.innerHeight / 2 : Math.abs(r.left) < window.innerWidth / 2) cur = i;
    }
    R.counter.textContent = (cur + 1) + ' / ' + n;
  }

  function progress() {
    if (!R.prog) return;
    if (!S.all || !S.allSet) { R.prog.style.display = 'none'; return; }
    var left = S.allSet.size;
    R.prog.style.display = left ? '' : 'none';
    R.prog.textContent = 'กำลังแปลทั้งตอน… เหลือ ' + left + ' ภาพ';
    if (!left) { S.all = false; A.setStatus('แปลครบทั้งตอนแล้ว'); }
  }

  function fab(cls, text, onTap) {
    var b = document.createElement('div');
    b.className = 'mtt-fab ' + cls;
    b.textContent = text;
    if (onTap) b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); onTap(); }, true);
    return b;
  }

  function button(text, grey, onTap) {
    var b = document.createElement('button');
    b.className = 'mtt-rbtn' + (grey ? ' mtt-grey' : '');
    b.textContent = text;
    b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); onTap(); }, true);
    return b;
  }

  function pagesFromHtml(html, base) {
    var out = [], seen = {};
    var junk = /(logo|avatar|icon|banner|sprite|emoji|favicon|loading|spinner|placeholder|\/ads?\/|button)/i;
    function add(u) {
      if (!u) return;
      u = u.trim();
      if (!u || /^data:/i.test(u) || /\.(svg|gif)(\?|$)/i.test(u) || junk.test(u)) return;
      try { u = new URL(u, base).href; } catch (e) { return; }
      if (!/^https?:/.test(u) || seen[u]) return;
      seen[u] = 1;
      out.push(u);
    }
    var doc = new DOMParser().parseFromString(html, 'text/html');
    var imgs = doc.querySelectorAll('img');
    for (var i = 0; i < imgs.length; i++) {
      var img = imgs[i];
      var w = parseInt(img.getAttribute('width') || '0', 10), h = parseInt(img.getAttribute('height') || '0', 10);
      if ((w && w < 200) || (h && h < 150)) continue;
      add(lazySrc(img) || img.getAttribute('src'));
    }
    return out;
  }

  function maybePrefetch() {
    if (!cfg.prefetch || PF.started || !R.root || !R.next) return;
    var r = R.root, frac = R.mode === 'v'
      ? (r.scrollTop + r.clientHeight) / Math.max(1, r.scrollHeight)
      : (Math.abs(r.scrollLeft) + r.clientWidth) / Math.max(1, r.scrollWidth);
    if (frac < 0.5) return;
    PF.started = true;
    PF.url = R.next;
    fetch(R.next, { credentials: 'include' }).then(function (res) { return res.text(); }).then(function (html) {
      PF.queue = pagesFromHtml(html, PF.url);
      PF.total = PF.queue.length;
      if (PF.total) A.setStatus('กำลังแปลตอนถัดไปเตรียมไว้ ' + PF.total + ' ภาพ');
      pumpPrefetch();
    }).catch(function () { /* โหลดไม่ได้ก็ไม่เป็นไร */ });
  }

  // ส่งงานล่วงหน้าทีละภาพ เฉพาะตอนที่ภาพบนจอแปลเสร็จหมดแล้ว (ไม่แย่งคิวภาพที่กำลังอ่าน)
  function pumpPrefetch() {
    while (PF.out < 1 && PF.queue.length && S.outstanding === 0 && S.queue.length === 0) {
      var u = PF.queue.shift();
      PF.out++;
      A.translateUrl('p' + (++S.seq), u, PF.url, cfg.lang);
    }
  }

  function openReader(mode, quiet) {
    mode = mode || 'v';
    var pages = collectPages();
    if (!pages.length) {
      if (!quiet) A.setStatus('ไม่เจอภาพการ์ตูนในหน้านี้ (ลองเลื่อนลงให้ภาพโหลดก่อน แล้วกดอีกครั้ง)');
      return false;
    }
    closeReader(true);
    var root = document.createElement('div');
    root.className = 'mtt-reader mtt-' + mode;
    pages.forEach(function (u, i) {
      var pg = document.createElement('div');
      pg.className = 'mtt-page';
      var img = document.createElement('img');
      img.className = 'mtt-rimg';
      img.decoding = 'async';
      img.loading = (i < 4 || S.all) ? 'eager' : 'lazy';
      img.addEventListener('error', function () {
        if (S.allSet && S.allSet.delete(img)) progress();
      });
      img.src = u;
      pg.appendChild(img);
      root.appendChild(pg);
    });

    var end = document.createElement('div');
    end.className = 'mtt-end';
    var next = findNext();
    R.next = next;
    var msg = document.createElement('div');
    msg.textContent = 'จบตอนนี้แล้ว';
    msg.style.marginBottom = '12px';
    end.appendChild(msg);
    if (next) end.appendChild(button('ตอนถัดไป ›', false, function () { A.keepReader(R.mode); location.href = next; }));
    end.appendChild(button('ปิดโหมดอ่าน', true, function () { closeReader(); }));
    root.appendChild(end);

    // แตะกลางจอ = ซ่อน/แสดงแถบเมนู, แนวนอนแตะซ้าย/ขวา = เปลี่ยนหน้า
    root.addEventListener('click', function (e) {
      if (cfg.tap) return;
      if (e.target.closest('.mtt-box') || e.target.closest('.mtt-rbtn')) return;
      var x = e.clientX / window.innerWidth;
      if (R.mode !== 'v' && (x < 0.3 || x > 0.7)) {
        // แนวนอน: แตะขวาเลื่อนไปทางขวา แตะซ้ายเลื่อนไปทางซ้าย (โหมดญี่ปุ่นขวาไปซ้าย = แตะซ้ายคือหน้าถัดไป)
        root.scrollBy({ left: (x > 0.7 ? 1 : -1) * root.clientWidth, behavior: 'smooth' });
        return;
      }
      A.toggleBars();
    });
    root.addEventListener('scroll', function () {
      clearTimeout(R.st);
      R.st = setTimeout(function () { updateCounter(); maybePrefetch(); saveReaderProg(); }, 150);
    }, { passive: true });

    // เลื่อนอัตโนมัติ (เฉพาะแนวตั้ง)
    if (mode === 'v') {
      var speedBox = document.createElement('div');
      speedBox.className = 'mtt-fab mtt-auto';
      var bMinus = document.createElement('span'), bPlay = document.createElement('span'), bPlus = document.createElement('span');
      bMinus.textContent = '−'; bPlay.textContent = '▶'; bPlus.textContent = '+';
      [bMinus, bPlay, bPlus].forEach(function (b) { b.className = 'mtt-ab'; speedBox.appendChild(b); });
      bMinus.style.display = bPlus.style.display = 'none';
      function setSpeed(n) {
        R.speed = Math.max(1, Math.min(10, n));
        A.setAutoSpeed(R.speed);
        A.setStatus('ความเร็วเลื่อน ' + R.speed + '/10');
      }
      function stopAuto() {
        R.autoOn = false;
        bPlay.textContent = '▶';
        bMinus.style.display = bPlus.style.display = 'none';
      }
      function tick(t) {
        if (!R.autoOn || !R.root) return;
        var dt = R.lastT ? Math.min(64, t - R.lastT) : 16;
        R.lastT = t;
        R.acc = (R.acc || 0) + R.speed * 0.05 * dt;     // ความเร็ว 1 ≈ 50 px/วินาที
        var px = Math.floor(R.acc);
        if (px) { R.acc -= px; root.scrollTop += px; }
        if (root.scrollTop + root.clientHeight >= root.scrollHeight - 2) { stopAuto(); return; }
        requestAnimationFrame(tick);
      }
      bPlay.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        if (R.autoOn) { stopAuto(); return; }
        R.autoOn = true; R.lastT = 0;
        bPlay.textContent = '⏸';
        bMinus.style.display = bPlus.style.display = '';
        requestAnimationFrame(tick);
      }, true);
      bMinus.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); setSpeed(R.speed - 1); }, true);
      bPlus.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); setSpeed(R.speed + 1); }, true);
      root.addEventListener('touchstart', function (e) {
        if (R.autoOn && !e.target.closest('.mtt-auto')) stopAuto();     // แตะจอ = หยุดเลื่อน
      }, { passive: true });
      R.speed = cfg.autoSpeed || 3;
      R.autoOn = false;
      root.appendChild(speedBox);
    }
    root.appendChild(fab('mtt-save', '💾', function () {
      var list = [];
      root.querySelectorAll('.mtt-rimg').forEach(function (im) { var u = im.currentSrc || im.src; if (/^https?:/.test(u)) list.push(u); });
      if (!list.length) { A.setStatus('ภาพในตอนนี้เก็บไว้ไม่ได้'); return; }
      A.saveOffline(JSON.stringify({ url: location.href, title: document.title || location.hostname, pages: list }));
    }));
    if (A.speak) root.appendChild(fab('mtt-speak', '🔊', toggleSpeak));

    R.counter = fab('mtt-count', '1 / ' + pages.length);
    R.prog = fab('mtt-prog', '');
    root.appendChild(fab('mtt-close', '✕', function () { closeReader(); }));
    root.appendChild(R.counter);
    root.appendChild(R.prog);

    R.prevHtml = document.documentElement.style.overflow;
    R.prevBody = document.body ? document.body.style.overflow : '';
    document.documentElement.style.overflow = 'hidden';
    if (document.body) document.body.style.overflow = 'hidden';
    document.documentElement.appendChild(root);
    R.root = root;
    R.mode = mode;
    S.queue = S.queue.filter(function (img) { if (!inReader(img)) { img.__mttKey = null; return false; } return true; });
    scan();
    A.onReader(mode);
    if (S.all) api.translateAll(true);
    progress();
    restoreReaderProg();
    return true;
  }

  function maSticker(n) {
    if (MA.cache[n]) return MA.cache[n];
    var d = A.getSticker ? A.getSticker(n) : '';
    if (d) MA.cache[n] = d;
    return d;
  }
  // แสดง/เปลี่ยนท่ามาสคอตในโหมดอ่าน (translating / success / error / idle)
  function mascot(state, text) {
    if (!cfg.mascot || !A.getSticker || !R.root) return;
    if (!MA.wrap || !R.root.contains(MA.wrap)) {
      var w = document.createElement('div');
      w.className = 'mtt-ma';
      var b = document.createElement('div');
      b.className = 'mtt-mabub';
      var im = document.createElement('img');
      im.className = 'mtt-maimg';
      im.alt = '';
      w.appendChild(b);
      w.appendChild(im);
      R.root.appendChild(w);
      MA.wrap = w; MA.bub = b; MA.img = im;
    }
    var arr = MA_SET[state] || MA_SET.idle;
    var d = maSticker(arr[Math.floor(Math.random() * arr.length)]);
    if (d) MA.img.src = d;
    MA.wrap.style.display = '';
    if (text) { MA.bub.textContent = text; MA.bub.style.display = 'block'; } else MA.bub.style.display = 'none';
    clearTimeout(MA.hideT);
    var wait = (state === 'success' || state === 'error') ? 2500 : 5000;
    MA.hideT = setTimeout(function () {
      if (S.outstanding || S.queue.length) mascot('translating', 'กำลังแปล…');
      else if (MA.wrap) MA.wrap.style.display = 'none';     // ไม่ค้างบังเนื้อหา
    }, wait);
  }

  // เดาเพศผู้พูด (m=ชาย f=หญิง n=บรรยาย/เสียงประกอบ) จากโน้ต "ใครพูด" ของ AI + คำลงท้ายในประโยค
  function speakerGender(who, text) {
    who = (who || '').split('→')[0];     // เอาเฉพาะผู้พูด ไม่เอาผู้ฟัง
    // 1) ป้ายเพศที่ AI ใส่ในวงเล็บ ชัดเจนสุด เช่น ศิษย์พี่(ชาย)
    var tag = who.match(/\(([^)]*)\)/);
    if (tag) {
      if (/หญิง|ญ|ผู้หญิง/.test(tag[1])) return 'f';
      if (/ชาย|ช|ผู้ชาย/.test(tag[1])) return 'm';
      if (/บรรยาย|เสียง|บ/.test(tag[1])) return 'n';
    }
    // 2) บรรยาย/เสียงประกอบ
    if (/บรรยาย|เสียงประกอบ|ป้าย|ข้อความ|ความคิด|narration|sfx/i.test(who)) return 'n';
    // 3) คีย์เวิร์ดในชื่อผู้พูด
    if (/หญิง|ผู้หญิง|สาว|นาง|แม่|เธอ|ยัย|ป้า|ย่า|ยาย|มารดา|ฮูหยิน|องค์หญิง|ท่านหญิง|คุณหนู|เด็กหญิง|น้องสาว|พี่สาว|ราชินี|นางสนม/.test(who)) return 'f';
    if (/ชาย|ผู้ชาย|หนุ่ม|นาย|พ่อ|บิดา|ปู่|ตา|ท่าน|ศิษย์พี่|ศิษย์น้อง|องค์ชาย|ไท่จื่อ|อ๋อง|ฮ่องเต้|เฮีย|ลุง|เด็กชาย|น้องชาย|พี่ชาย|ราชา|นายท่าน/.test(who)) return 'm';
    // 4) คำลงท้าย/สรรพนามในประโยค (สัญญาณเพศที่แรง)
    text = text || '';
    if (/ขอรับ|กระผม|ข้าน้อยขอ|ครับ/.test(text)) return 'm';
    if (/เจ้าค่ะ|เจ้าคะ|เพคะ|ดิฉัน|หนูขอ|ค่ะ|คะ/.test(text)) return 'f';
    return 'f';
  }

  // อ่านออกเสียง: รวบรวมกล่องคำแปลเรียงตามลำดับการอ่าน แล้วส่งให้แอปอ่าน
  function toggleSpeak() {
    if (S.speaking) { A.stopSpeak(); return; }     // ปุ่มกดซ้ำ = หยุด (speakEnded จะเคลียร์สถานะ)
    var box = R.root || document;
    var els = [].slice.call(box.querySelectorAll('.mtt-box')).filter(function (e) {
      return !e.classList.contains('mtt-orig') && (e.textContent || '').trim();
    });
    els.forEach(function (e) { e.__top = e.getBoundingClientRect().top; });
    els.sort(function (a, b) {
      if (Math.abs(a.__top - b.__top) > 24) return a.__top - b.__top;   // บนลงล่าง
      return a.getBoundingClientRect().left - b.getBoundingClientRect().left;
    });
    if (!els.length) { A.setStatus('ยังไม่มีคำแปลให้อ่าน ลองแปลก่อน'); return; }
    S.speakEls = els;
    S.speaking = true;
    var sp = box.querySelector('.mtt-speak');
    if (sp) sp.textContent = '⏹';
    A.speak(JSON.stringify(els.map(function (e) {
      var tx = (e.firstChild && e.firstChild.textContent) || e.textContent;
      return { t: tx, g: speakerGender(e.__who, tx) };
    })));
    A.setStatus('กำลังอ่านออกเสียง แตะ ⏹ เพื่อหยุด');
  }
  function clearSpeakHi() {
    if (S.speakEls) S.speakEls.forEach(function (e) { e.classList.remove('mtt-reading'); });
  }
  function endSpeak() {
    clearSpeakHi();
    S.speaking = false;
    var sp = (R.root || document).querySelector('.mtt-speak');
    if (sp) sp.textContent = '🔊';
  }

  function readerFrac() {
    var r = R.root;
    if (!r) return 0;
    if (R.mode === 'v') return r.scrollHeight <= r.clientHeight ? 0 : r.scrollTop / (r.scrollHeight - r.clientHeight);
    return r.scrollWidth <= r.clientWidth ? 0 : Math.abs(r.scrollLeft) / (r.scrollWidth - r.clientWidth);
  }
  function saveReaderProg() {
    if (!R.root) return;
    var f = readerFrac();
    if (Math.abs(f - (R.lastSaved || 0)) > 0.01) { R.lastSaved = f; A.saveProgress(location.href, f); }
  }
  // เลื่อนกลับไปจุดที่อ่านค้างไว้ หลังภาพโหลดจนความสูงนิ่งแล้ว ถ้าผู้ใช้เลื่อนเองก่อน ให้ยกเลิก
  function restoreReaderProg() {
    var f = parseFloat(A.getProgress(location.href) || '0');
    if (!(f > 0.03 && f < 0.98) || !R.root) return;
    var r = R.root, tries = 0, userMoved = false;
    function onMove() { userMoved = true; }
    r.addEventListener('touchstart', onMove, { passive: true, once: true });
    (function go() {
      if (!R.root || userMoved) { r.removeEventListener('touchstart', onMove); return; }
      if (R.mode === 'v') r.scrollTop = f * (r.scrollHeight - r.clientHeight);
      else r.scrollLeft = (R.mode === 'hr' ? -1 : 1) * f * (r.scrollWidth - r.clientWidth);
      if (++tries < 12) setTimeout(go, 400);
      else { r.removeEventListener('touchstart', onMove); A.setStatus('อ่านต่อจากที่ค้างไว้ ' + Math.round(f * 100) + '%'); }
    })();
  }

  function closeReader(silent) {
    if (!R.root) return;
    if (S.speaking) { A.stopSpeak && A.stopSpeak(); endSpeak(); }
    R.root.remove();
    R.root = null;
    R.counter = R.prog = null;
    document.documentElement.style.overflow = R.prevHtml || '';
    if (document.body) document.body.style.overflow = R.prevBody || '';
    S.queue = [];
    if (!silent) {
      S.all = false;
      A.onReader('');
    }
  }

  // ---------- คำสั่งจากแอป ----------
  var api = {
    scan: scan,
    onResult: function (id, res) {
      if (id.charAt(0) === 'p') { PF.out = Math.max(0, PF.out - 1); pumpPrefetch(); return; }
      var job = finish(id);
      if (!job) return;
      if (job.lang !== cfg.lang || job.tag !== cfg.tag || src(job.img) !== job.src) return;
      build(job, res);
      if (S.outstanding || S.queue.length) mascot('translating', 'กำลังแปล…');
      else mascot('success', 'แปลเสร็จแล้ว ♡');
    },
    onError: function (id, msg) {
      if (id.charAt(0) === 'p') { PF.out = Math.max(0, PF.out - 1); pumpPrefetch(); return; }
      var job = finish(id);
      if (job && msg) A.setStatus(msg);
      if (job) mascot('error', 'มีบางภาพแปลไม่ได้');
    },
    config: function (c) {
      var langChanged = c.lang !== cfg.lang || c.tag !== cfg.tag;
      var fontChanged = c.font !== cfg.font;
      cfg = c;
      if (fontChanged) applyFont(cfg.font);
      if (langChanged) api.clear();
      if (cfg.auto || S.all) api.translateVisible(true);
      if (S.all) api.translateAll(true);
    },
    clear: function () {
      S.entries.forEach(function (en, img) { removeEntry(img); });
      S.queue.forEach(function (img) { img.__mttKey = null; });
      S.queue = [];
    },
    toggle: function () {
      S.visible = !S.visible;
      S.entries.forEach(function (en) { if (en.layer) en.layer.style.display = S.visible ? '' : 'none'; });
      return S.visible;
    },
    translateVisible: function (quiet) {
      scan();
      var imgs = R.root ? R.root.getElementsByTagName('img') : document.getElementsByTagName('img'), n = 0;
      for (var i = 0; i < imgs.length; i++) {
        if (eligible(imgs[i]) && inView(imgs[i])) { request(imgs[i], true); n++; }
      }
      if (!quiet && !n) A.setStatus('ไม่เจอภาพการ์ตูนบนจอ (ภาพอาจยังโหลดไม่เสร็จ)');
    },
    // กดทีเดียว แปลทุกภาพในตอนนี้ (เปิดโหมดอ่านให้ด้วย เพื่อให้ภาพที่ยังไม่โหลดถูกโหลดมาแปล)
    translateAll: function (quiet) {
      S.all = true;
      if (!R.root) openReader(R.mode || cfg.reader || 'v', true);
      scan();
      var imgs = R.root ? R.root.getElementsByTagName('img') : document.getElementsByTagName('img');
      S.allSet = new Set();
      for (var i = 0; i < imgs.length; i++) {
        var img = imgs[i];
        if (R.root) img.loading = 'eager';
        var en = S.entries.get(img);
        if (en && en.src === src(img) && en.lang === cfg.lang && en.tag === cfg.tag) continue;   // แปลแล้ว
        if (!R.root && !(img.naturalWidth >= MIN_NATURAL && img.offsetWidth >= MIN_SHOWN)) continue;
        S.allSet.add(img);
        if (img.complete && img.naturalWidth) request(img, !!R.root);
      }
      progress();
      if (S.allSet.size) mascot('translating', 'กำลังแปลทั้งตอน…');
      if (!quiet) A.setStatus(S.allSet.size ? 'กำลังแปลทั้งตอน ' + S.allSet.size + ' ภาพ…' : 'ภาพในตอนนี้แปลครบแล้ว');
    },
    reader: function (mode) {
      if (R.root && (!mode || mode === R.mode)) { closeReader(); return false; }
      return openReader(mode || 'v');
    },
    closeReader: function () { closeReader(); },
    // แอปบันทึกคำแปลที่ผู้ใช้แก้แล้ว: เปลี่ยนในกล่องด้วย
    setLine: function (srcUrl, idx, text) {
      S.entries.forEach(function (en) {
        if (en.src !== srcUrl || !en.items[idx]) return;
        var o = en.items[idx];
        o.d.t = text;
        o.el.classList.remove('mtt-orig');
        setText(o.el, o.d, false);
        fit(o.el);
      });
    },
    // แอปกำลังอ่านช่องที่ i: ไฮไลต์และเลื่อนจอไปหา
    hi: function (i) {
      if (!S.speakEls) return;
      clearSpeakHi();
      var el = S.speakEls[i];
      if (!el) return;
      el.classList.add('mtt-reading');
      try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { }
    },
    speakEnded: endSpeak,
    // ปุ่มเสียง: เลื่อนไปหน้าถัดไป/ก่อนหน้า
    page: function (dir) {
      var r = R.root;
      if (!r) { window.scrollBy({ top: dir * window.innerHeight * 0.85, behavior: 'smooth' }); return; }
      if (R.mode === 'v') r.scrollBy({ top: dir * r.clientHeight * 0.85, behavior: 'smooth' });
      else r.scrollBy({ left: (R.mode === 'hr' ? -dir : dir) * r.clientWidth, behavior: 'smooth' });
    },
    isReading: function () { return !!R.root; }
  };
  window.__mtt = api;

  // อ่านข้อความไทยที่มีอยู่แล้วในหน้า (นิยาย/การ์ตูนไทย) โดยไม่ต้องแปล — ใช้ช่องทางเสียงเดิม
  window.__mttReadThai = function () {
    if (!A || !A.speak) return;
    var root = R.root || document.querySelector('article,main,.entry-content,.article-content,.chapter-content,.reading-content,.post-content,#content,.content') || document.body;
    var txt = (root.innerText || '').replace(/ /g, ' ');
    var paras = txt.split(/\n+/).map(function (s) { return s.trim(); })
      .filter(function (s) { return s.length > 1 && (s.match(/[฀-๿]/g) || []).length >= 2; });
    if (!paras.length) { if (A.setStatus) A.setStatus('ไม่พบข้อความไทยในหน้านี้'); return; }
    var arr = paras.slice(0, 500).map(function (s) { return { t: s, g: 'n' }; });
    A.speak(JSON.stringify(arr));
  };
  window.__mttStopThai = function () { if (A && A.stopSpeak) A.stopSpeak(); };

  if (cfg.auto) setTimeout(function () { api.translateVisible(true); }, 500);

  // มาจากปุ่ม "ตอนถัดไป" ในโหมดอ่าน → เปิดโหมดอ่านต่อให้เอง (รอภาพโหลดสักครู่)
  if (cfg.reader) {
    var tries = 0;
    (function again() {
      if (R.root) return;
      tries++;
      if (collectPages().length >= 2 || tries >= 8) {
        if (!openReader(cfg.reader, tries < 8)) A.onReader('');
        else if (cfg.auto) setTimeout(function () { api.translateVisible(true); }, 400);
        return;
      }
      setTimeout(again, 1000);
    })();
  }
})();
