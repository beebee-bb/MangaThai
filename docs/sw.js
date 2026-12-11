// ตัวช่วยให้เว็บแอปติดตั้งได้ เปิดได้แม้เน็ตช้า และรับภาพ/ลิงก์ที่แชร์มาจากแอปอื่น
const CACHE = 'mtt-shell-v13';
const SHELL = ['./', './index.html', './style.css', './catalog.js', './data.js', './aicall.js', './zip.js', './core.js', './pricing.js', './cost.js', './frame.js', './paint.js', './engine.js', './ui.js', './reader.js', './app.js',
  './mascot-engine.js', './hero.webp', './manifest.webmanifest', './icon-192.png', './icon-512.png',
  './mascot/sticker_06.png', './mascot/sticker_07.png', './mascot/sticker_08.png', './mascot/sticker_10.png',
  './mascot/sticker_11.png', './mascot/sticker_22.png', './mascot/sticker_24.png', './mascot/sticker_25.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== 'mtt-share').map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method === 'POST' && url.pathname.endsWith('/share-target')) {
    e.respondWith(receiveShare(e.request));
    return;
  }
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;   // เรียก AI / ตัวกลาง ไม่ต้องยุ่ง
  // ไฟล์ของแอป: ใช้ของใหม่จากเน็ตก่อน ถ้าไม่มีเน็ตค่อยใช้ที่เก็บไว้
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('./index.html'))));
});

async function receiveShare(request) {
  const fd = await request.formData();
  const c = await caches.open('mtt-share');
  for (const k of await c.keys()) await c.delete(k);
  let n = 0;
  for (const f of fd.getAll('images')) {
    if (f && f.size) {
      await c.put('./share/' + n, new Response(f, { headers: { 'Content-Type': f.type || 'image/jpeg', 'X-Name': encodeURIComponent(f.name || ('ภาพ ' + (n + 1))) } }));
      n++;
    }
  }
  const meta = { n, url: fd.get('url') || '', text: fd.get('text') || '', title: fd.get('title') || '' };
  await c.put('./share/meta', new Response(JSON.stringify(meta), { headers: { 'Content-Type': 'application/json' } }));
  return Response.redirect('./?shared=1', 303);
}
