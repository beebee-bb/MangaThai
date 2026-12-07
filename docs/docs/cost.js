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
(function initCost() {
  try { for (const k of ['fx', 'imgs', 'boxes']) { const v = Number(ls.get('cost_' + k, 0)); if (v > 0 || (k === 'boxes' && v === 0 && ls.get('cost_boxes', null) !== null)) COST[k] = v || COST[k]; } } catch (e) { /* ใช้ค่าเริ่มต้น */ }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', renderCost); else renderCost();
})();
