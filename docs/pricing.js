/* MangaThai: ตารางราคา AI (แหล่งเดียว) ใช้ร่วมกันทั้งเว็บแอปและส่วนขยาย
 * ห้ามแก้สำเนาใน docs/ หรือ extension/ โดยตรง ให้แก้ที่ shared/ แล้วรัน `node tools/sync-shared.js` (CI จะตรวจว่าตรงกัน)
 * ราคาต่อ 1 ล้านโทเคน (ดอลลาร์) ตรวจ ธ.ค. 2026 ตัวที่ est = ค่าประมาณ */
'use strict';

const MT_PRICES = [
  { name: 'Claude Sonnet 5.5', tag: 'แนะนำ', kind: 'claude', inP: 2, outP: 10, match: /sonnet/i },
  { name: 'DeepSeek V4.1 Flash', tag: 'ถูกมาก', kind: 'deepseek', inP: 0.30, outP: 1.20, est: true, match: /deepseek/i },   // ราคาช่วงเร่งด่วน (นอกช่วงถูกลงครึ่งหนึ่ง)
  { name: 'Claude Haiku 5.5', tag: 'ถูก', kind: 'claude', inP: 0.10, outP: 0.50, match: /haiku/i },
  { name: 'Grok 4.1 Fast', kind: 'grok', inP: 0.20, outP: 0.50, est: true, match: /grok.*fast/i },
  { name: 'Gemini 3.5 Flash', kind: 'gemini', inP: 1.5, outP: 9, match: /gemini(?!.*lite).*flash|flash(?!.*lite)/i },
  { name: 'Gemini 3.5 Flash-Lite', kind: 'gemini', inP: 0.30, outP: 2.5, match: /flash.*lite/i },
  { name: 'GPT-5.4 mini', kind: 'gpt', inP: 0.75, outP: 4.5, match: /gpt.*mini/i }
];

/** หาราคาจากค่าย+ชื่อรุ่น คืน {free:true} (ค่ายที่ฟรี) | {inP,outP,name,est} | null (ไม่รู้ราคา) */
function mtPriceFor(provider, model) {
  const m = String(model || '');
  if (provider === 'groq') return { free: true, name: 'Groq (ชั้นฟรี)' };
  if (provider === 'openrouter' && /(:free$|\/free$)/i.test(m)) return { free: true, name: 'OpenRouter รุ่นฟรี' };
  for (const p of MT_PRICES) if (p.match.test(m)) return p;
  return null;
}

/** คำนวณค่าใช้จ่ายเป็นดอลลาร์จากโทเคนเข้า/ออก คืน {usd, free, known} */
function mtCostUsd(provider, model, tokIn, tokOut) {
  const p = mtPriceFor(provider, model);
  if (!p) return { usd: 0, free: false, known: false };
  if (p.free) return { usd: 0, free: true, known: true };
  return { usd: (tokIn * p.inP + tokOut * p.outP) / 1e6, free: false, known: true };
}
