/* MangaThai engine (ใช้ร่วมกับส่วนขยาย Chrome) — เครื่องยนต์แปลเดียวกับเว็บแอป
   ทำงานใน service worker: ไม่มี DOM ใช้ fetch + ข้อมูลล้วน รับ config ส่งเข้ามา */
'use strict';
const sleep = (ms)=>new Promise(r=>setTimeout(r,ms));
// คำที่มีคำต้องห้ามซ่อนอยู่ แต่ไม่ใช่สรรพนาม ห้ามไปแตะ
const SYSTEM =
  'You are a professional Thai translator and letterer of manga, manhwa, manhua and comics, writing like the best Thai ' +
  'fan translators and licensed Thai publishers.\n' +
  'STEP 1 - Find only STORY CONTENT text: speech bubbles, thought bubbles, narration boxes, and signs/letters that matter to the ' +
  'story, plus clear sound effects. DO NOT output (skip completely): the series title or logo, author/artist/studio credit (e.g. ' +
  '"story/art", a creator name), chapter/episode numbers, page numbers, watermarks, website or app names/URLs, scanlation or ' +
  'translation-group credits, social-media handles, and donation/subscription notices (Patreon, "support us", "follow us", "join our ' +
  'Discord"), and menu/UI text. If text is decorative title art or a credit line rather than something a character says or the ' +
  'narration tells, leave it out entirely.\n' +
  'For each kept text give "box": [ymin, xmin, ymax, xmax] as integers 0-1000 relative to THIS image. IMPORTANT: box must cover the ' +
  'WHOLE bubble / caption / sign area that should be painted over to hide the original — the entire original text block and a little ' +
  'of its background around it (not a tight crop of the letters). One box per bubble (all its lines together). Also give "shape": ' +
  '"round" for oval / round / speech or thought bubbles, or "rect" for rectangular caption or narration boxes and signs. ' +
  'List texts in reading order. Copy the original text into "src".\n' +
  'STEP 2 - For EACH text decide who is speaking and to whom (bubble tails, position, faces, panel order), each speaker\'s ' +
  'gender, age, social rank and relationship. Write it in "who" as a very short Thai note like "ศิษย์พี่(ชาย)→ศิษย์น้อง(หญิง)", ' +
  '"บรรยาย" or "เสียงประกอบ".\n' +
  'STEP 3 - Translate every text into Thai that sounds 100% natural, as if originally written in Thai. NEVER word by word:\n' +
  '- Rewrite sentence structure freely; Thai word order and rhythm.\n' +
  '- Drop pronouns when Thai speakers would.\n' +
  '- Use sentence-ending particles and interjections that carry the emotion and fit the genre.\n' +
  '- Replace foreign idioms with Thai equivalents; jokes should be funny in Thai.\n' +
  '- Match each character\'s voice: rough people talk rough, nobles talk formally, kids talk like kids.\n' +
  '- Texts that continue across bubbles should read as one flowing sentence.\n' +
  'Examples: \'I will never forgive you!\' -> \'ข้าไม่มีวันให้อภัยเจ้าเด็ดขาด!\' (fantasy/wuxia) or \'ฉันไม่ยกโทษให้นายแน่!\' (modern); ' +
  '\'Senior brother, wait for me!\' (wuxia) -> \'ศิษย์พี่ รอข้าด้วย!\'; \'What the hell are you doing?\' (angry, modern) -> \'ทำบ้าอะไรของแกน่ะ!\'.\n' +
  'If the source is an English scanlation of a Chinese/Korean/Japanese comic, translate the way the original story would be told in Thai. ' +
  'Stay consistent with the story notes and glossary. Keep each line about as short as the original so it fits the bubble. ' +
  'Sound effects: short Thai (ตูม! ฟิ้ว แกรก) and set "sfx": true. Never add explanations.\n' +
  'STEP 4 - Polish like a Thai editor: rewrite any line that feels translated or stiff.\n' +
  'STEP 5 - Update the story notes: short Thai summary of genre/setting and main characters (Thai name, gender, role, how they ' +
  'address others). Merge with the previous notes, max 900 characters.\n' +
  'Reply with JSON only: {"notes": "...", "lines": [{"box": [0,0,0,0], "shape": "round", "src": "...", "who": "...", "th": "...", "sfx": false}]}';


function provider(id){ return PROVIDERS.find(p=>p.id===id)||PROVIDERS[0]; }
function genre(code){ return GENRES.find(g=>g.code===code)||GENRES[0]; }
async function post(url, headers, body){
  let r;
  try { r = await fetch(url, { method:'POST', headers:Object.assign({'Content-Type':'application/json'}, headers), body:JSON.stringify(body) }); }
  catch(e){ throw new AiErr('เชื่อมต่อไม่ได้ (เน็ตหลุด หรือค่ายนี้ไม่ให้เรียก)', 'net'); }
  return [r.status, await r.text()];
}

async function callGemini(ep, sys, user, b64, temp, meta) {
  const parts = [];
  if (b64) parts.push({ inlineData: { mimeType: 'image/jpeg', data: b64 } });
  parts.push({ text: user });
  const body = {
    systemInstruction: { parts: [{ text: sys }] },
    contents: [{ role: 'user', parts }],
    generationConfig: { temperature: temp, responseMimeType: 'application/json' }
  };
  const [code, txt] = await post('https://generativelanguage.googleapis.com/v1beta/models/' + ep.model + ':generateContent',
    { 'x-goog-api-key': ep.key }, body);
  check(ep, code, txt);
  const j = JSON.parse(txt);
  const um = j.usageMetadata;
  if (meta && um) meta.usage = { i: um.promptTokenCount || 0, o: (um.candidatesTokenCount || 0) + (um.thoughtsTokenCount || 0) };
  const c = j.candidates && j.candidates[0] && j.candidates[0].content;
  if (!c) throw new AiErr('Gemini ไม่ตอบ (อาจถูกกรองเนื้อหา)', 'other');
  return c.parts.filter((p) => !p.thought).map((p) => p.text || '').join('');
}

/** ตัวรับโทเคนที่ใช้จริง (bg.js ตั้งค่าไว้เพื่อบันทึกลง storage) */
function noteUsage(ep, meta) { if (meta && meta.usage && typeof self.mttUsageHook === 'function') { try { self.mttUsageHook(ep, meta.usage); } catch (e) { /* ไม่บันทึกก็ไม่เป็นไร */ } } }
async function callAi(ep, sys, user, b64, temp) {
  const meta = {};
  let r;
  if (ep.provider === 'gemini') r = await callGemini(ep, sys, user, b64, temp, meta);
  else if (ep.provider === 'claude') r = await callClaude(ep, sys, user, b64, temp, meta);
  else r = await callOpenAi(ep, sys, user, b64, temp, meta);
  noteUsage(ep, meta);
  return r;
}

const _paused = {};
/* ตรวจค่ายจากรูปแบบคีย์ (ใช้ในหน้าจัดการคีย์หลายอัน) */
/* รายการปลายทาง AI เรียงตามลำดับที่จะลอง: cfg.pool = [{k, p}] (คีย์หลายอัน เรียงลำดับได้) ถ้าไม่มีใช้รูปแบบเก่า (คีย์แยกตามค่าย) */
function endpoints(cfg){
  let pool = Array.isArray(cfg.pool) ? cfg.pool : null;
  if(!pool){
    const prim = cfg.provider || 'gemini';
    const order = [prim];
    PROVIDERS.forEach(p=>{ if(p.id!==prim) order.push(p.id); });
    pool = order.map(id=>({k:((cfg.keys||{})[id]||'').trim(), p:id}));
  }
  const out=[], seen={};
  for(const e of pool){
    const key=(e.k||'').trim();
    const id=e.p || detectProvider(key) || 'custom';
    if(!key && id!=='custom') continue;
    const pv=provider(id);
    const ep={ provider:id, key, model:(e.m||'').trim()||((cfg.models||{})[id]||'').trim()||pv.model, base:((cfg.bases||{})[id]||'').trim()||pv.base };
    if(id==='custom' && (!ep.base||!ep.model)) continue;
    const list=[ep];
    if(id==='gemini' && !e.m && ep.model!==GEMINI_LITE) list.push(Object.assign({},ep,{model:GEMINI_LITE}));
    for(const x of list){ const k=epKey(x); if(seen[k]||(_paused[k]||0)>Date.now()) continue; seen[k]=1; out.push(x); }
    if(cfg.failover===false && out.length) break;
  }
  return out;
}
function genreGuide(cfg){ return (genre(cfg.genre).guide)||GENRES[0].guide; }
function bannedFor(cfg){ return (cfg.banned!=null?cfg.banned:genre(cfg.genre).banned)||''; }
function replaceFor(cfg){ return (cfg.replace!=null?cfg.replace:genre(cfg.genre).replace)||''; }
function strictRule(cfg){
  const g=genre(cfg.genre), banned=bannedFor(cfg);
  let r='HARD RULE - follow the genre guide strictly for EVERY line and every character (narration and sound effects too). ';
  if(g.note) r+=g.note+' ';
  if(banned.trim()) r+='FORBIDDEN words (never output them as pronouns or particles): '+banned.trim()+'.';
  return r;
}
async function askAi(sys, user, b64, temp, cfg){
  const eps=endpoints(cfg);
  if(!eps.length) throw new AiErr('ยังไม่ได้ใส่คีย์ AI', 'key');
  let last=null;
  for(const ep of eps){
    for(let attempt=0; attempt<2; attempt++){
      try{ return { json:parseJson(await callAi(ep,sys,user,b64,temp)), ep }; }
      catch(e){
        last = e instanceof AiErr ? e : new AiErr(String(e.message||e),'other');
        const k=epKey(ep);
        if(last.kind==='busy'&&attempt===0){ await sleep(15000); continue; }
        if(last.kind==='quota') _paused[k]=Date.now()+3600e3;
        if(last.kind==='key'||last.kind==='model') _paused[k]=Date.now()+600e3;
        break;
      }
    }
  }
  throw last;
}
const STYLE_MAP = { natural:['natural',0.75], free:['free',0.95], balanced:['balanced',0.4] };
function styleGuideText(code){ const s=STYLES.find(x=>x[0]===code)||STYLES[0]; return s[2]; }

/* แปลรูปเดียว: b64 = JPEG base64 (ไม่มี data: prefix). คืน {notes, lines:[{x0,y0,x1,y1 (0-1), src,who,th,sfx}]} */
async function translateImage(b64, cfg){
  const styleCode = cfg.style || 'natural';
  const temp = styleCode==='free'?0.95: styleCode==='balanced'?0.4:0.75;
  const strict = !!cfg.strict;
  let u = 'Translation style: '+styleGuideText(styleCode)+'\n';
  u += 'Genre / style guide (Thai): '+genreGuide(cfg)+'\n';
  if(strict) u += strictRule(cfg)+'\n';
  const gloss=(cfg.gloss||'').trim();
  if(gloss) u += 'Glossary - always use these (original = Thai):\n'+gloss+'\n';
  u += 'Story notes so far: '+((cfg.notes||'').trim()||'(none yet)')+'\n';
  if(cfg.recent && cfg.recent.length) u += 'Previous dialogue (for continuity; do not translate again):\n'+cfg.recent.join('\n')+'\n';
  u += 'Find all text in this image and translate it.';
  const sys = strict ? SYSTEM+'\n'+strictRule(cfg) : SYSTEM;
  const { json, ep } = await askAi(sys, u, b64, temp, cfg);
  const lines = Array.isArray(json.lines)?json.lines:[];
  const got=[];
  for(const l of lines){
    const b=l.box||l.box_2d;
    if(!Array.isArray(b)||b.length!==4||!l.th||!String(l.th).trim()) continue;
    let [y0,x0,y1,x1]=b.map(Number);
    if([y0,x0,y1,x1].some(v=>!isFinite(v))) continue;
    if(y1<y0)[y0,y1]=[y1,y0]; if(x1<x0)[x0,x1]=[x1,x0];
    got.push({ x0:x0/1000, y0:y0/1000, x1:x1/1000, y1:y1/1000,
      shape:(String(l.shape||'round').toLowerCase().indexOf('rect')>=0?'rect':'round'),
      src:String(l.src||''), who:String(l.who||''), th:String(l.th).trim(), sfx:!!l.sfx });
  }
  if(strict && got.length){
    const bad=got.map((x,i)=>[i,x]).filter(([,x])=>findBanned(x.th,bannedFor(cfg)).length);
    if(bad.length){
      let r='Genre / style guide (Thai): '+genreGuide(cfg)+'\n'+strictRule(cfg)+'\n'+
        'These Thai comic lines break the rule. Rewrite each so it keeps the meaning and emotion but follows the genre register and avoids the forbidden words. (Forbidden letters inside other words, e.g. ผม meaning hair, คุณธรรม, ขอบคุณ, ข้าว, ข้าง, are fine.)\n';
      for(const [i,x] of bad) r+='['+i+'] '+(x.who?'('+x.who+') ':'')+'source: '+x.src+' | current Thai: '+x.th+'\n';
      r+='Reply with JSON only: {"lines": [{"id": 0, "th": "..."}]}';
      try{ const fix=await callAi(ep,'You are a Thai comic editor who enforces a consistent register.',r,null,0.4);
        for(const l of (parseJson(fix).lines||[])){ const x=got[Number(l.id)]; if(x&&l.th&&String(l.th).trim()) x.th=String(l.th).trim(); }
      }catch(e){}
    }
  }
  if(strict) got.forEach(x=>{ x.th=applyReplace(x.th, replaceFor(cfg)); });
  const out = (cfg.sfx===false) ? got.filter(x=>!x.sfx) : got;   // ปิดแปลเอฟเฟคเสียง = ข้าม sfx
  return { notes:(json.notes&&String(json.notes).trim())||'', lines:out };
}
