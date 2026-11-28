// สคริปต์นี้ถูกใส่เข้าไปในทุกหน้าเว็บที่เปิดในแอป
// หน้าที่: หาภาพการ์ตูน ส่งให้แอปอ่าน+แปล แล้ววางกล่องคำแปลทับภาพ
(function () {
  'use strict';
  if (window.__mtt) { window.__mtt.scan(); return; }
  var A = window.MTTAndroid;
  if (!A) return;

  var cfg = { lang: 'ja', auto: true, tap: false, tag: '' };
  try { cfg = JSON.parse(A.getConfig()); } catch (e) {}

  var MIN_NATURAL = 250, MIN_SHOWN = 150, MAX_PARALLEL = 2;
  var S = {
    visible: true,
    entries: new Map(),   // img -> overlay
    pending: new Map(),   // id -> job
    queue: [],
    outstanding: 0,
    seq: 0
  };

  var css = document.createElement('style');
  css.textContent =
    '.mtt-layer{position:absolute;pointer-events:none;z-index:2147483000;margin:0;padding:0}' +
    '.mtt-box{position:absolute;pointer-events:auto;box-sizing:border-box;overflow:hidden;' +
    'display:flex;align-items:center;justify-content:center;text-align:center;' +
    'background:rgba(255,255,255,.97);color:#111;border-radius:8px;padding:2px 3px;' +
    'box-shadow:0 0 0 1px rgba(0,0,0,.2);line-height:1.22;font-weight:600;' +
    "font-family:'Noto Sans Thai','Sarabun',sans-serif;word-break:break-word;overflow-wrap:anywhere;" +
    '-webkit-tap-highlight-color:transparent}' +
    '.mtt-box.mtt-orig{background:rgba(255,246,190,.97)}' +
    '.mtt-working{outline:3px dashed #f5a623!important;outline-offset:-3px}';
  (document.head || document.documentElement).appendChild(css);

  function src(img) { return img.currentSrc || img.src || ''; }
  function eligible(img) {
    return img.isConnected && img.complete && src(img) &&
      img.naturalWidth >= MIN_NATURAL && img.naturalHeight >= MIN_NATURAL &&
      img.offsetWidth >= MIN_SHOWN;
  }
  function inView(img) {
    var r = img.getBoundingClientRect();
    return r.bottom > -window.innerHeight && r.top < window.innerHeight * 2 && r.width > 0;
  }

  // ---------- คิว ----------
  function request(img, force) {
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

  function pump() {
    while (S.outstanding < MAX_PARALLEL && S.queue.length) {
      // ภาพที่ใกล้จอที่สุดก่อน
      S.queue.sort(function (a, b) {
        return Math.abs(a.getBoundingClientRect().top) - Math.abs(b.getBoundingClientRect().top);
      });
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
    setTimeout(pump, 0);
    return job;
  }

  // ---------- วางคำแปล ----------
  function removeEntry(img) {
    var en = S.entries.get(img);
    if (!en) return;
    if (en.layer) en.layer.remove();
    S.entries.delete(img);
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
      var box = document.createElement('div');
      box.className = 'mtt-box';
      box.textContent = it.t || it.s;
      box.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        var orig = box.classList.toggle('mtt-orig');
        box.textContent = orig ? it.s : (it.t || it.s);
        fit(box);
      }, true);
      layer.appendChild(box);
      entry.items.push({ d: it, el: box });
    });
    position(entry);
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
      var d = o.d, el = o.el, pad = 3;
      var bw = (d.x1 - d.x0) * sx + pad * 2;
      var bh = (d.y1 - d.y0) * sy + pad * 2;
      var cx = (d.x0 + d.x1) / 2 * sx, cy = (d.y0 + d.y1) / 2 * sy;
      // ช่องคำพูดแนวตั้ง (ญี่ปุ่น) แคบเกินสำหรับภาษาไทย → ขยายออก
      bw = Math.max(bw, Math.min(bh * 0.8, w * 0.45), 56);
      bh = Math.max(bh, 22);
      bw = Math.min(bw, w); bh = Math.min(bh, h);
      el.style.left = Math.max(0, Math.min(w - bw, cx - bw / 2)) + 'px';
      el.style.top = Math.max(0, Math.min(h - bh, cy - bh / 2)) + 'px';
      el.style.width = bw + 'px';
      el.style.height = bh + 'px';
      fit(el);
    });
  }

  function fit(el) {
    var h = el.clientHeight, w = el.clientWidth;
    var size = Math.max(9, Math.min(22, Math.round(h * 0.42)));
    el.style.fontSize = size + 'px';
    while (size > 7 && (el.scrollHeight > h + 1 || el.scrollWidth > w + 1)) {
      size -= 1;
      el.style.fontSize = size + 'px';
    }
  }

  // ---------- หาภาพ ----------
  var io = new IntersectionObserver(function (list) {
    list.forEach(function (en) {
      en.target.__mttIn = en.isIntersecting;
      if (en.isIntersecting && cfg.auto) request(en.target);
    });
  }, { rootMargin: '600px 0px' });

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
    if (cfg.auto && img.__mttIn) request(img);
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
    if (e.target.closest && e.target.closest('.mtt-box')) return;
    var els = document.elementsFromPoint(e.clientX, e.clientY);
    for (var i = 0; i < els.length; i++) {
      if (els[i].tagName === 'IMG' && els[i].naturalWidth >= 100) {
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

  // ---------- คำสั่งจากแอป ----------
  var api = {
    scan: scan,
    onResult: function (id, res) {
      var job = finish(id);
      if (!job) return;
      if (job.lang !== cfg.lang || job.tag !== cfg.tag || src(job.img) !== job.src) return;
      build(job, res);
    },
    onError: function (id, msg) {
      var job = finish(id);
      if (job) A.setStatus(msg);
    },
    config: function (c) {
      var langChanged = c.lang !== cfg.lang || c.tag !== cfg.tag;
      cfg = c;
      if (langChanged) api.clear();
      if (cfg.auto) api.translateVisible(true);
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
      var imgs = document.getElementsByTagName('img'), n = 0;
      for (var i = 0; i < imgs.length; i++) {
        if (eligible(imgs[i]) && inView(imgs[i])) { request(imgs[i], true); n++; }
      }
      if (!quiet && !n) A.setStatus('ไม่เจอภาพการ์ตูนบนจอ (ภาพอาจยังโหลดไม่เสร็จ)');
    }
  };
  window.__mtt = api;
  if (cfg.auto) setTimeout(function () { api.translateVisible(true); }, 500);
})();
