// MangaThai: ตารางประมาณค่าใช้จ่าย AI ต่อภาพ/ต่อกล่องข้อความ/ต่อตอน (เป็นบาท)
// แก้ราคาได้ที่ตาราง PRICES ด้านล่างที่เดียว (ราคาตรวจล่าสุด ธ.ค. 2026 ต่อ 1 ล้านโทเคน หน่วย USD)
'use strict';
const COST = {
  fx: 33,            // บาทต่อ 1 ดอลลาร์ (ประมาณ แก้ในหน้าได้)
  imgW: 800, imgH: 1280,   // ขนาดภาพต่อ 1 รูปที่ส่งให้ AI (แอปย่อให้ด้านยาวไม่เกิน 1600px)
  promptTok: 900,    // ข้อความคำสั่งคงที่ต่อรูป (system + แนวเรื่อง + สไตล์ + โน้ตเรื่อง)
  boxOut: 100,       // โทเคนขาออกต่อ 1 กล่องข้อความ (JSON: พิกัด + ต้นฉบับ + ผู้พูด + คำแปลไทย)
  wrapOut: 30,       // โทเคนขาออกคงที่ต่อรูป (โครง JSON + โน้ตเรื่อง)
  imgs: 150, boxes: 100   // ตอนขนาดกลาง: 150 รูป มีกล่องข้อความราว 100 กล่อง
};
const PRICES = [
  { name: 'Claude Sonnet 5.5', tag: 'แนะนำ', kind: 'claude', inP: 2, outP: 10 },
  { name: 'DeepSeek V4.1 Flash', tag: 'ถูกมาก', kind: 'deepseek', inP: 0.30, outP: 1.20, est: true },   // ราคาช่วงเร่งด่วน (นอกช่วงถูกลงครึ่งหนึ่ง)
  { name: 'Claude Haiku 5.5', tag: 'ถูก', kind: 'claude', inP: 0.10, outP: 0.50 },
  { name: 'Grok 4.1 Fast', kind: 'grok', inP: 0.20, outP: 0.50, est: true },
  { name: 'Gemini 3.5 Flash', kind: 'gemini', inP: 1.5, outP: 9 },
  { name: 'Gemini 3.5 Flash-Lite', kind: 'gemini', inP: 0.30, outP: 2.5 },
  { name: 'GPT-5.4 mini', kind: 'gpt', inP: 0.75, outP: 4.5 }
];

/** โทเคนของภาพ 1 รูปตามสูตรของแต่ละค่าย */
function imageTokens(kind, w, h) {
  if (kind === 'claude') return Math.min(1568, Math.ceil(w / 28) * Math.ceil(h / 28));              // แพตช์ 28px เพดาน ~1,568
  if (kind === 'gemini') return 1120;                                                                // Gemini 3 ค่าเริ่มต้น (low = 280)
  if (kind === 'deepseek') return 384;                                                               // DeepSeek รุ่นดูภาพก่อนหน้า ย่อภาพให้ไม่เกิน ~384 โทเคน (V4.1 ยังไม่ยืนยัน)
  if (kind === 'grok') return 1500;                                                                  // xAI ยังไม่ได้ตรวจสูตร ใช้ค่าประมาณ
  if (kind === 'gpt') return Math.round(Math.min(1536, Math.ceil(w / 32) * Math.ceil(h / 32)) * 1.62);  // แพตช์ 32px × ตัวคูณ (เพดาน 1,536 แพตช์)
  return 1000;
}
function costRow(m) {
  const img = imageTokens(m.kind, COST.imgW, COST.imgH), tin = img + COST.promptTok;
  const perImg = (tin * m.inP + COST.wrapOut * m.outP) / 1e6, perBox = COST.boxOut * m.outP / 1e6;
  const chap = COST.imgs * tin * m.inP / 1e6 + (COST.imgs * COST.wrapOut + COST.boxes * COST.boxOut) * m.outP / 1e6;
  return { img, tin, perImg, perBox, chap };
}
function fmtBaht(usd) {
  const b = usd * COST.fx;
  if (b >= 10) return '฿' + Math.round(b);
  if (b >= 1) return '฿' + b.toFixed(1);
  if (b >= 0.1) return '฿' + b.toFixed(2);
  return (b * 100).toFixed(b * 100 >= 10 ? 0 : 1) + ' สตางค์';
}
function fmtUsd(v) {
  if (v >= 0.1) return '$' + v.toFixed(2);
  if (v >= 0.001) return '$' + v.toFixed(3);
  return '$' + v.toFixed(4);
}
const money = (usd) => '~' + fmtUsd(usd) + ' (' + fmtBaht(usd) + ')';
const tagHtml = (t) => (t ? ' <span class="ctag">' + t + '</span>' : '');


// ---- โควตาฟรี (ตรวจ ธ.ค. 2026) ----
// Gemini: Google เลิกประกาศตารางฟรีแล้ว ตัวเลขมาจากคนที่วัดจากโปรเจกต์จริง · Groq: ตัวอย่างในเอกสาร (ของจริงดูที่หน้า limits ในคอนโซล) · OpenRouter: ตัวเลขทางการ
const FREE = [
  { name: 'Google Gemini', model: 'Flash-Lite', tag: 'แนะนำ', imgTok: 1120, rpm: 15, rpd: 500, tpm: 250000, sum: true,
    quota: '500 ครั้ง/วัน · 15 ครั้ง/นาที', url: 'https://aistudio.google.com/apikey', link: 'aistudio.google.com/apikey',
    note: 'ไม่ผูกบัตร · รีเซ็ตเที่ยงคืนเวลาแปซิฟิก (~15:00 น. เวลาไทย)' },
  { name: 'Google Gemini', model: 'Flash (รุ่นใหญ่)', imgTok: 1120, rpm: 5, rpd: 20, tpm: 250000,
    quota: '20 ครั้ง/วัน · 5 ครั้ง/นาที', url: 'https://aistudio.google.com/apikey', link: 'aistudio.google.com/apikey',
    note: 'ฉลาดกว่า แต่โควตาน้อย แอปจะสลับไป Flash-Lite เองเมื่อเต็ม' },
  { name: 'Groq', model: 'Qwen3.8 27B', imgTok: 2048, rpm: 30, rpd: 1000, tpm: 8000, tpd: 200000, sum: true,
    quota: '1,000 ครั้ง/วัน · 8K โทเคน/นาที · 200K โทเคน/วัน', url: 'https://console.groq.com/keys', link: 'console.groq.com/keys',
    note: 'ไม่ผูกบัตร · เร็วมาก แต่เพดานโทเคนต่อวันเล็ก ภาพละ 2,048 โทเคน' },
  { name: 'OpenRouter', model: 'openrouter/free', tag: 'ต้องตั้งรุ่น', rpm: 20, rpd: 50, sum: true,
    quota: '50 ครั้ง/วัน · 20 ครั้ง/นาที', url: 'https://openrouter.ai/keys', link: 'openrouter.ai/keys',
    note: 'ใส่รุ่น openrouter/free หรือรุ่นที่ลงท้าย :free (ค่าเริ่มต้น openrouter/auto คิดเงิน) · ครั้งที่ error ก็นับโควตา' },
  { name: 'OpenRouter', model: 'เติมเครดิต $10 ครั้งเดียว', rpm: 20, rpd: 1000,
    quota: '1,000 ครั้ง/วัน · 20 ครั้ง/นาที', url: 'https://openrouter.ai/keys', link: 'openrouter.ai/keys',
    note: 'เติมครั้งเดียวได้เพดานนี้ถาวร (ใช้รุ่น :free ยังไม่เสียเงิน)' }
];
function freeRow(f) {
  const out = COST.wrapOut + COST.boxOut * (COST.boxes / COST.imgs);          // โทเคนขาออกเฉลี่ยต่อ 1 รูป
  const tok = (f.imgTok || 0) + COST.promptTok + out;                          // โทเคนทั้งหมดต่อ 1 ครั้ง (รูปละ 1 ครั้ง)
  const perDay = Math.min(f.rpd, f.tpd && f.imgTok ? Math.floor(f.tpd / tok) : Infinity);
  const perMin = Math.min(f.rpm, f.tpm && f.imgTok ? Math.floor(f.tpm / tok) : Infinity);
  const boxes = perDay * (COST.boxes / COST.imgs);
  return { tok, perDay, perMin, boxes, chap: perDay / COST.imgs };
}
const fmtChap = (c) => (c >= 10 ? Math.round(c) : c >= 1 ? c.toFixed(1) : c.toFixed(2)) + ' ตอน';

function renderFree() {
  const box = document.getElementById('costFreeBody');
  if (!box) return;
  const rows = FREE.map((f) => ({ f, r: freeRow(f) }));
  let h = '<div class="ctwrap"><table class="costtbl freetbl"><thead><tr><th>ค่าย / สมัครที่ไหน</th><th>โควตาฟรี</th>' +
    '<th>อ่านได้ต่อวัน<br><small>รูป · กล่อง · ตอน</small></th><th>เร็วสุด<br><small>รูปต่อนาที</small></th></tr></thead><tbody>';
  for (const { f, r } of rows) {
    h += '<tr><td><b>' + f.name + '</b>' + tagHtml(f.tag) + '<br><small>' + f.model + '</small><br>' +
      '<a class="clink" href="' + f.url + '" target="_blank" rel="noopener">↗ ' + f.link + '</a></td>' +
      '<td data-l="โควตาฟรี"><div>' + f.quota + '<br><small>' + f.note + '</small></div></td>' +
      '<td data-l="อ่านได้ต่อวัน"><div><b>~' + r.perDay.toLocaleString() + ' รูป</b><br><small>~' + Math.round(r.boxes).toLocaleString() + ' กล่อง · ~' + fmtChap(r.chap) + '</small></div></td>' +
      '<td data-l="เร็วสุด (รูป/นาที)">~' + r.perMin + '</td></tr>';
  }
  const tot = rows.filter((x) => x.f.sum).reduce((a, x) => ({ d: a.d + x.r.perDay, b: a.b + x.r.boxes }), { d: 0, b: 0 });
  h += '<tr class="ctotal"><td><b>ใช้ 3 ค่ายพร้อมกัน</b>' + tagHtml('รวม') + '<br><small>Gemini Flash-Lite + Groq + OpenRouter (ไม่เติมเงิน)</small></td>' +
    '<td data-l="วิธีใช้">ใส่คีย์ครบ 3 ค่ายในหน้าตั้งค่า AI</td><td data-l="อ่านได้ต่อวัน"><div><b>~' + tot.d.toLocaleString() + ' รูป</b><br><small>~' + Math.round(tot.b).toLocaleString() + ' กล่อง · ~' + fmtChap(tot.d / COST.imgs) + '</small></div></td><td>—</td></tr>';
  h += '</tbody></table></div>' +
    '<p class="hint"><b>วิธีคิด:</b> แอปส่ง 1 รูปต่อ 1 ครั้ง ตอนละ ' + COST.imgs + ' รูป มีกล่องข้อความราว ' + COST.boxes + ' กล่อง (เฉลี่ย ' +
    (COST.boxes / COST.imgs).toFixed(2) + ' กล่องต่อรูป) · ถ้าเต็มจะขึ้น 429 รอรีเซ็ตหรือสลับคีย์ · ' +
    'โควตา Gemini นับต่อ "โปรเจกต์" ไม่ใช่ต่อคีย์ สร้างคีย์เพิ่มในโปรเจกต์เดิมไม่ได้โควตาเพิ่ม · ' +
    'Groq คิดโทเคนรวมภาพ+คำสั่ง+คำตอบ (~' + Math.round(freeRow(FREE[2]).tok).toLocaleString() + ' โทเคนต่อรูป) ถ้ารุ่นเปิดโหมดคิด จะหมดเร็วกว่านี้ · ' +
    'ค่ายฟรีอาจเอาภาพไปปรับปรุงโมเดลได้ ไม่ควรใช้กับงานลับ · ตัวเลขเปลี่ยนได้ ดูของจริงที่หน้าบัญชีของแต่ละค่าย</p>';
  box.innerHTML = h;
}

function renderCost() {
  renderFree();
  renderGuideSave(); renderGuideTts();
  const box = document.getElementById('costBody');
  if (!box) return;
  const rows = PRICES.map((m) => ({ m, c: costRow(m) }));
  let h = '<div class="ctwrap"><table class="costtbl"><thead><tr>' +
    '<th>ตัวแปล</th><th>โทเคนต่อ 1 รูป<br><small>เข้า (ภาพ+คำสั่ง)</small></th><th>ต่อ 1 รูป</th><th>ต่อ 1 กล่อง<br><small>~' + COST.boxOut + ' โทเคนออก</small></th>' +
    '<th>ต่อ 1 ตอน</th><th>เติม $5 (฿' + Math.round(5 * COST.fx) + ') อ่านได้</th></tr></thead><tbody>';
  for (const { m, c } of rows) {
    h += '<tr><td>' + m.name + tagHtml(m.tag) + (m.est ? ' <small>(ประมาณ)</small>' : '') + '</td><td>' + c.tin.toLocaleString() + ' <small>(ภาพ ' + c.img.toLocaleString() + ')</small></td>' +
      '<td data-l="ต่อ 1 รูป">' + money(c.perImg) + '</td><td data-l="ต่อ 1 กล่อง">' + money(c.perBox) + '</td><td data-l="ต่อ 1 ตอน">' + money(c.chap) + '</td><td data-l="เติม $5 อ่านได้">~' + Math.floor(5 / c.chap) + ' ตอน</td></tr>';
  }
  h += '</tbody></table></div>';
  h += '<div class="cassume"><label>อัตราแลกเปลี่ยน ฿/$ <input id="costFx" type="number" min="20" max="60" step="0.1" value="' + COST.fx + '"></label>' +
    '<label>รูป/ตอน <input id="costImgs" type="number" min="10" max="800" step="10" value="' + COST.imgs + '"></label>' +
    '<label>กล่อง/ตอน <input id="costBoxes" type="number" min="0" max="2000" step="10" value="' + COST.boxes + '"></label></div>';
  h += '<p class="hint"><b>1 ตอนมีกี่รูป?</b> ส่วนใหญ่ 50–200 รูป ตารางนี้คิดจากตอนขนาดกลาง ' + COST.imgs + ' รูป มีกล่องข้อความราว ' + COST.boxes +
    ' กล่อง ภาพ ' + COST.imgW + '×' + COST.imgH + ' px ต่อรูป ค่าคำสั่งคงที่ ~' + COST.promptTok + ' โทเคนต่อรูป ' +
    'ราคาต่อ 1 ล้านโทเคน (เข้า/ออก): ' + PRICES.map((m) => m.name + ' $' + m.inP + '/$' + m.outP).join(' · ') + '</p>' +
    '<p class="hint">ตัวเลขเป็นค่าประมาณ ค่าจริงขึ้นกับจำนวนกล่องมากกว่าจำนวนรูป · เปิดตอนเดิมซ้ำไม่เสียเงินเพิ่ม (มีแคช) · ' +
    'ค่ายที่มี "โหมดคิด" (Gemini Flash, GPT) ถ้าไม่ปิดโหมดคิด โทเคนที่ใช้คิดจะคิดเงินเป็นโทเคนขาออกด้วย ค่าจริงอาจสูงกว่านี้ · ' +
    'DeepSeek V4.1 Flash คิดราคาช่วงเร่งด่วน (นอกช่วงถูกลงครึ่งหนึ่ง) และขนาดภาพ ~384 โทเคนเป็นค่าของรุ่นก่อนหน้า · Grok 4.1 Fast ขนาดภาพเป็นค่าประมาณ · Ollama รันในเครื่อง ฟรี (ต้องมีการ์ดจอแรงๆ) · อัตราแลกเปลี่ยนเป็นค่าประมาณ แก้ได้ด้านบน</p>';
  box.innerHTML = h;
  const bind = (id, key) => {
    const el = document.getElementById(id);
    el.addEventListener('change', () => {
      const v = Number(el.value);
      if (v > 0 || (key === 'boxes' && v >= 0)) { COST[key] = v; try { ls.set('cost_' + key, v); } catch (e) { /* ไม่เก็บก็ไม่เป็นไร */ } }
      renderCost();
    });
  };
  bind('costFx', 'fx'); bind('costImgs', 'imgs'); bind('costBoxes', 'boxes');
}

// ---------------------------------------------------------------------- คู่มือ: แท็บสมัครคีย์
// ลิงก์สมัครดึงจาก PROVIDERS ใน data.js เพื่อให้ตรงกับหน้าตั้งค่าเสมอ ส่วนคำอธิบายเขียนไว้ที่นี่
const GUIDE = [
  { id: 'gemini', tag: 'แนะนำ', use: 'ตัวหลัก ดูภาพแล้วแปลเป็นไทย · ฟรี มีโควตารายวัน ไม่ต้องผูกบัตร', fmt: 'AIza…' },
  { id: 'groq', tag: 'ฟรี', use: 'เร็วมาก ดูภาพได้ · ฟรี ไม่ต้องผูกบัตร แต่เพดานโทเคนต่อวันเล็ก', fmt: 'gsk_…' },
  { id: 'openrouter', use: 'ตัวสำรองตอนค่ายอื่นเต็ม · มีรุ่นฟรี (ลงท้าย :free) ต้องตั้งรุ่นเอง', fmt: 'sk-or-…' },
  { id: 'deepseek', tag: 'ใหม่', use: 'แปลราคาถูกมาก ดูภาพได้ · ไม่ฟรี จ่ายตามที่ใช้', fmt: 'sk- ตามด้วยตัวอักษร/เลข 32 ตัว' },
  { id: 'claude', use: 'สำนวนไทยลื่น Haiku ถูก Sonnet แม่น · ไม่ฟรี จ่ายตามที่ใช้', fmt: 'sk-ant-…' },
  { id: 'openai', use: 'ChatGPT (GPT) · ไม่ฟรี จ่ายตามที่ใช้', fmt: 'sk-…' },
  { id: 'xai', use: 'Grok · ไม่ฟรี รุ่นเริ่มต้นราคาสูง ควรตั้งรุ่นที่ถูกกว่าเอง', fmt: 'xai-…' },
  { id: 'custom', use: 'ค่ายอื่นที่ใช้รูปแบบ OpenAI · เลือกค่ายเป็น "ค่ายอื่น" แล้วใส่ลิงก์ฐานกับชื่อรุ่นเอง', fmt: '(แล้วแต่ค่าย)' }
];
// ---------------------------------------------------------------------- คู่มือ: แท็บประหยัดสุด + เสียงอ่าน
const byName = (arr, re) => arr.find((x) => re.test(x.name + ' ' + (x.model || '')));
function renderGuideSave() {
  const box = document.getElementById('guideSave');
  if (!box) return;
  const fr = (re) => { const f = byName(FREE, re); return f ? freeRow(f) : null; };
  const pr = (re) => { const m = byName(PRICES, re); return m ? costRow(m).chap : 0; };
  const hi = [pr(/^Gemini 3\.5 Flash\s*$/), pr(/GPT/), pr(/Sonnet/)].filter((x) => x > 0);
  const gem = fr(/Gemini.*Flash-Lite/), groq = fr(/Groq/), orf = fr(/OpenRouter.*free/);
  const day = (r) => (r ? '~' + r.perDay.toLocaleString() + ' รูป/วัน (~' + fmtChap(r.chap) + ')' : '—');
  const order = [
    ['Google Gemini', 'ตั้งรุ่นของคีย์เป็น gemini-flash-lite-latest (Android: AIza…|gemini-flash-lite-latest)', 'ฟรี · ' + day(gem)],
    ['Groq', 'ฟรี เร็วมาก ไม่ผูกบัตร', 'ฟรี · ' + day(groq)],
    ['OpenRouter', 'ตั้งรุ่น openrouter/free หรือรุ่นที่ลงท้าย :free', 'ฟรี · ' + day(orf)],
    ['Claude Haiku', 'ตั้งรุ่น claude-haiku-5-5 ถูกและแปลสำนวนดี', money(pr(/Haiku/)) + ' ต่อตอน'],
    ['DeepSeek', 'ถูกมาก ดูภาพได้ นอกช่วงเร่งด่วนถูกลงอีกครึ่งหนึ่ง', money(pr(/DeepSeek/)) + ' ต่อตอน (ช่วงเร่งด่วน)'],
    ['ตัวคุณภาพสูง (เอาไว้ท้ายสุด)', 'Gemini Flash · GPT mini · Claude Sonnet ใช้เมื่อต้องการงานละเอียดจริงๆ',
      fmtBaht(Math.min(...hi)) + ' – ' + fmtBaht(Math.max(...hi)) + ' ต่อตอน']
  ];
  let h = '<h3 class="gh">ลำดับคีย์ที่แนะนำ (ใส่จากบนลงล่าง)</h3>' +
    '<p class="hint">แอปใช้คีย์ตามลำดับ เต็มหรือใช้ไม่ได้ก็ไปตัวถัดไปเอง จึงเอาตัวฟรีไว้บนสุด แล้วค่อยตามด้วยตัวถูก และตัวแพงไว้ท้ายสุด</p>' +
    '<div class="ctwrap"><table class="costtbl guidetbl"><thead><tr><th>#</th><th>ค่าย</th><th>วิธีตั้ง</th><th>อ่านได้ / ค่าใช้จ่าย</th></tr></thead><tbody>';
  order.forEach((o, i) => { h += '<tr><td data-l="ลำดับ"><b>' + (i + 1) + '</b></td><td data-l="ค่าย"><b>' + o[0] + '</b></td><td data-l="วิธีตั้ง"><div>' + o[1] + '</div></td><td data-l="อ่านได้ / ค่าใช้จ่าย"><div>' + o[2] + '</div></td></tr>'; });
  h += '</tbody></table></div>';

  const freeRank = FREE.map((f) => ({ f, r: freeRow(f) })).sort((a, b) => b.r.perDay - a.r.perDay);
  const payRank = PRICES.map((m) => ({ m, c: costRow(m) })).sort((a, b) => a.c.chap - b.c.chap);
  h += '<div class="rankgrid"><div><h3 class="gh">ฟรีมาก → ฟรีน้อย <small>(อ่านได้ต่อวัน)</small></h3><ol class="ranklist">' +
    freeRank.map((x) => '<li><b>' + x.f.name + '</b> ' + x.f.model + '<span>~' + x.r.perDay.toLocaleString() + ' รูป</span></li>').join('') + '</ol></div>' +
    '<div><h3 class="gh">ถูก → แพง <small>(บาทต่อ 1 ตอน)</small></h3><ol class="ranklist">' +
    payRank.map((x) => '<li><b>' + x.m.name + '</b><span>' + money(x.c.chap) + '</span></li>').join('') + '</ol></div></div>';

  h += '<h3 class="gh">ทำยังไงให้เสียเงินน้อยที่สุด</h3><ul class="tips">' +
    '<li><b>เอาตัวฟรีขึ้นก่อนเสมอ</b> ใส่ Gemini + Groq + OpenRouter ก่อน ค่ายเสียเงินไว้ท้ายเป็นตัวสำรอง จะเสียเงินก็ต่อเมื่อตัวฟรีเต็มหมด</li>' +
    '<li><b>Gemini: ตั้งรุ่นเป็น Flash-Lite</b> รุ่น Flash ฟรีแค่ราว 20 ครั้ง/วัน ส่วน Flash-Lite ราว 500 ครั้ง/วัน ใส่ gemini-flash-lite-latest ในช่อง "รุ่นของคีย์นี้" (Android ใช้ <code>คีย์|รุ่น</code> ในช่องคีย์เสริม) จะไม่เปลืองโควตาไปกับรุ่น Flash (ถ้าเว้นว่างแอปจะลอง Flash ก่อนแล้วค่อยตกมา Flash-Lite เอง ฉลาดกว่าแต่โควตาน้อย)</li>' +
    '<li><b>คีย์ Gemini หลายตัวในโปรเจกต์ Google เดียวกันใช้โควตาร่วมกัน</b> สร้างเพิ่มในโปรเจกต์เดิมไม่ได้ช่วยให้อ่านได้มากขึ้น</li>' +
    '<li><b>ตอนที่แปลแล้ว เปิดซ้ำไม่เสียเงินอีก</b> แอปจำคำแปลของภาพเดิมไว้ในเครื่อง</li>' +
    '<li><b>DeepSeek ถูกลงครึ่งหนึ่งนอกช่วงเร่งด่วน</b> ช่วงเร่งด่วนราคาเป็นสองเท่า ตารางด้านบนคิดราคาช่วงเร่งด่วนไว้ให้แล้ว</li>' +
    '<li><b>ระวังโหมดคิด</b> ค่ายที่คิดก่อนตอบ (Gemini Flash, GPT, DeepSeek) จะคิดเงินโทเคนที่ใช้คิดด้วย ถ้าค่าใช้จ่ายจริงสูงกว่าตาราง ให้ลองรุ่น Lite หรือ mini</li>' +
    '<li><b>โน้ตเรื่องและสไตล์ให้สั้น</b> ข้อความคำสั่งถูกส่งไปทุกรูป ยิ่งยาวยิ่งเสียโทเคนซ้ำทุกรูป</li>' +
    '<li><b>OpenRouter</b> ใช้รุ่น openrouter/free หรือรุ่นที่ลงท้าย :free เท่านั้น ค่าเริ่มต้น openrouter/auto คิดเงิน และถ้าเติมเครดิต $10 ครั้งเดียวจะได้ 1,000 ครั้ง/วันถาวร (ใช้รุ่นฟรียังไม่เสียเงิน)</li>' +
    '<li><b>ค่ายฟรีอาจเอาภาพไปปรับปรุงโมเดล</b> ไม่ควรใช้กับงานลับ ถ้ากังวลให้ใช้ค่ายเสียเงินแทน</li>' +
    '<li><b>เสียงอ่าน:</b> ใช้เสียงในเครื่องไม่เสียเงินเลย ดูแท็บ 🔊 เสียงอ่าน</li></ul>' +
    '<p class="hint">ตัวเลขทั้งหมดคิดจากตอนละ ' + COST.imgs + ' รูป ' + COST.boxes + ' กล่อง แก้จำนวนและอัตราแลกเปลี่ยนได้ในแท็บ 💰 ค่าใช้จ่าย</p>';
  box.innerHTML = h;
}

// เสียงอ่าน (เฉพาะแอป Android) ราคาตรวจ ธ.ค. 2026 · 1 ตอน ≈ 4,000 ตัวอักษร ≈ 5 นาที
const TTS_CHARS = 4000, TTS_MIN = 5;
function renderGuideTts() {
  const box = document.getElementById('guideTts');
  if (!box) return;
  const baht = (usd) => (usd === 0 ? 'ฟรี' : fmtBaht(usd));
  const rows = [
    ['เสียงในเครื่อง', 'ฟรี ไม่ใช้เน็ต', baht(0), 'ต้องมีเสียงภาษาไทยในเครื่อง (ตั้งค่า → ภาษาและการป้อนข้อมูล → เสียงพูด) เสียงเป็นแบบพื้นฐาน',
      'ตัวสุดท้ายที่แอปใช้ให้เองเมื่อเสียงคลาวด์ใช้ไม่ได้'],
    ['Gemini TTS', 'มีชั้นฟรี · เกินแล้วคิดตามเสียงที่สร้าง', baht(TTS_MIN * 60 * 25 * 10 / 1e6) + ' – ' + baht(TTS_MIN * 60 * 25 * 20 / 1e6),
      'ใช้คีย์ Gemini (AIza…) ตัวเดียวกับตอนแปลได้ มีอารมณ์และแยกเสียงตามตัวละคร (ชาย/หญิง/กลาง) แอปลองรุ่น 3.1 Flash TTS (พรีวิว) ก่อน แล้วถอยไป 2.5 Flash TTS เมื่อเต็ม',
      'ช่วงราคา = รุ่น 2.5 ถึง 3.1 · เสียง 1 วินาที ≈ 25 โทเคน'],
    ['OpenAI TTS', 'เสียเงินตามเวลาเสียง ~$0.015/นาที', baht(TTS_MIN * 0.015),
      'ใช้คีย์ OpenAI (sk-…) เสียงเสถียร แต่ไม่ฟรี', 'รุ่น gpt-4o-mini-tts'],
    ['Google Cloud TTS', 'ฟรี 1 ล้านตัวอักษร/เดือน (Neural2, Chirp 3 HD) · Standard/WaveNet ฟรี 4 ล้าน/เดือน', baht(TTS_CHARS * 16 / 1e6) + ' – ' + baht(TTS_CHARS * 30 / 1e6),
      'ต้องเปิด Cloud Text-to-Speech API และผูกบัตร/เปิดบิลในโปรเจกต์ Google Cloud (ใช้คีย์ AIza… ของโปรเจกต์นั้น) ฟรี 1 ล้านตัวอักษร ≈ ' + Math.floor(1e6 / TTS_CHARS) + ' ตอนต่อเดือน',
      'ช่วงราคา = Neural2 $16 ถึง Chirp 3 HD $30 ต่อล้านตัวอักษร · แอปยังไม่ระบุชื่อเสียง Google เลือกเสียงไทยให้เอง จึงยังยืนยันไม่ได้ว่าได้ระดับไหน']
  ];
  let h = '<p class="hint">เสียงอ่านมีเฉพาะแอป Android (AI ⚙ → แหล่งเสียงอ่าน) ตัวเลขคิดต่อ 1 ตอน ≈ ' + TTS_CHARS.toLocaleString() + ' ตัวอักษร ≈ ' + TTS_MIN + ' นาที</p>' +
    '<div class="ctwrap"><table class="costtbl guidetbl ttstbl"><thead><tr><th>แหล่งเสียง</th><th>ราคา</th><th>ต่อ 1 ตอน</th><th>ต้องใช้อะไร</th></tr></thead><tbody>';
  for (const r of rows) {
    h += '<tr><td><b>' + r[0] + '</b></td><td data-l="ราคา"><div>' + r[1] + '</div></td><td data-l="ต่อ 1 ตอน"><div><b>' + r[2] + '</b><br><small>' + r[4] + '</small></div></td>' +
      '<td data-l="ต้องใช้อะไร"><div>' + r[3] + '</div></td></tr>';
  }
  h += '</tbody></table></div>' +
    '<h3 class="gh">ลำดับเสียงที่แนะนำ (ประหยัดสุด)</h3><ol class="tips">' +
    '<li><b>แหล่งเสียงหลัก: Gemini</b> ใช้ชั้นฟรีก่อน</li>' +
    '<li><b>เสียงสำรอง:</b> Gemini อีกคีย์ (จากคนละโปรเจกต์ เพราะโควตาแชร์ในโปรเจกต์เดียวกัน) แล้วตามด้วย Google Cloud ที่ฟรี 1 ล้านตัวอักษร/เดือน</li>' +
    '<li><b>OpenAI</b> ไว้ท้ายสุด เพราะไม่มีชั้นฟรี</li>' +
    '<li><b>ถ้าหมดทุกตัว แอปอ่านที่เหลือด้วยเสียงในเครื่องให้เอง</b> ไม่ต้องตั้งอะไร</li></ol>' +
    '<p class="hint">วิธีใส่: ที่ช่อง "คีย์เสียง" ใส่คีย์ตัวหลัก แล้วใส่ตัวสำรองในช่อง "เสียงสำรอง" บรรทัดละ 1 อัน รูปแบบ <code>ค่าย:คีย์</code> เช่น <code>gemini:AIza…</code> · <code>gcloud:AIza…</code> · <code>openai:sk-…</code> ค่ายเดียวกันใส่หลายคีย์ได้ ' +
    'ถ้าคีย์ผิดหรือโควตาเต็มจะข้ามไปตัวถัดไป (เว้นว่างช่องคีย์เสียงก็ได้ ถ้าใส่สำรองไว้) · ราคาตรวจเมื่อ ธ.ค. 2026 Gemini TTS 3.1 ยังเป็นรุ่นพรีวิว ราคาและโควตาอาจเปลี่ยน</p>';
  box.innerHTML = h;
}

const shortName = (n) => n.replace(/\s*\(.*\)\s*$/, '');
function renderGuideKeys() {
  const box = document.getElementById('guideKeys');
  if (!box) return;
  let h = '<div class="ctwrap"><table class="costtbl guidetbl"><thead><tr><th>ค่าย</th><th>สมัครคีย์</th><th>ใช้ทำอะไร</th><th>หน้าตาคีย์</th></tr></thead><tbody>';
  for (const g of GUIDE) {
    const p = (typeof PROVIDERS !== 'undefined' ? PROVIDERS : []).find((x) => x.id === g.id);
    if (!p) continue;
    const link = p.keyUrl ? '<a class="clink" href="' + p.keyUrl + '" target="_blank" rel="noopener">↗ ' + p.keyUrl.replace(/^https?:\/\//, '') + '</a>' : '<small>—</small>';
    h += '<tr><td><b>' + shortName(p.name) + '</b>' + tagHtml(g.tag) + '</td><td data-l="สมัครคีย์"><div>' + link + '</div></td>' +
      '<td data-l="ใช้ทำอะไร"><div>' + g.use + '</div></td><td data-l="หน้าตาคีย์"><code>' + g.fmt + '</code></td></tr>';
  }
  h += '</tbody></table></div>' +
    '<p class="hint">ใส่คีย์แค่ครั้งเดียวหลังติดตั้ง ใส่กี่ตัวก็ได้ ไม่ต้องเลือกค่าย แอปดูจากหน้าตาคีย์ให้เอง คีย์ที่อยู่บนสุดใช้ก่อน ถ้าเต็มหรือใช้ไม่ได้จะสลับไปตัวถัดไปเอง · ' +
    'แนะนำเริ่มจากฟรีก่อน (Gemini + Groq + OpenRouter) แล้วค่อยเพิ่มค่ายเสียเงินตัวถูกไว้เป็นตัวสำรอง · ' +
    'ค่ายเดียวกันใส่หลายคีย์ได้ และกำหนดรุ่นต่อคีย์ได้ เช่น Haiku คู่กับ Sonnet</p>' +
    '<p class="hint"><b>ค่ายที่ดูแล้วแต่ยังไม่ใส่ในแอป:</b> Typhoon (ฟรี ใช้รูปแบบ OpenAI แต่ให้ใช้โมเดลข้อความกับ OCR เอกสาร ไม่ใช่ตัวอ่านภาพการ์ตูนแล้วแปลในครั้งเดียว) · ' +
    'Cloudflare Workers AI (ฟรี 10,000 neurons/วัน มีรุ่นดูภาพ แต่ต้องใส่ Account ID ในลิงก์ และยังไม่ได้ทดสอบกับแอป ลองเองได้ผ่าน "ค่ายอื่น")</p>' +
    '<button class="primary small" id="guideOpenKeys">ใส่คีย์เลย</button>';
  box.innerHTML = h;
  const b = document.getElementById('guideOpenKeys');
  if (b) b.addEventListener('click', () => { const k = document.getElementById('keyShortcut'); if (k) k.click(); });
}
function initGuideTabs() {
  const tabs = document.getElementById('guideTabs');
  if (!tabs) return;
  tabs.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-g]');
    if (!btn) return;
    for (const x of tabs.querySelectorAll('button')) { x.classList.toggle('active', x === btn); x.setAttribute('aria-selected', x === btn ? 'true' : 'false'); }
    for (const p of document.querySelectorAll('#guidePanel .gpane')) p.hidden = p.dataset.g !== btn.dataset.g;
  });
}
(function initCost() {
  try { for (const k of ['fx', 'imgs', 'boxes']) { const v = Number(ls.get('cost_' + k, 0)); if (v > 0 || (k === 'boxes' && v === 0 && ls.get('cost_boxes', null) !== null)) COST[k] = v || COST[k]; } } catch (e) { /* ใช้ค่าเริ่มต้น */ }
  const startGuide = () => { renderCost(); renderGuideKeys(); initGuideTabs(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startGuide); else startGuide();
})();
