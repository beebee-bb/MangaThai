/* MangaThai engine (ใช้ร่วมกับส่วนขยาย Chrome) — เครื่องยนต์แปลเดียวกับเว็บแอป
   ทำงานใน service worker: ไม่มี DOM ใช้ fetch + ข้อมูลล้วน รับ config ส่งเข้ามา */
'use strict';
class AiErr extends Error { constructor(msg, kind){ super(msg); this.kind=kind; } }
const sleep = (ms)=>new Promise(r=>setTimeout(r,ms));
const GENRES = [
  {
    "code": "auto",
    "name": "ให้ AI ดูเอง",
    "guide": "ยังไม่รู้แนวเรื่อง: ดูจากภาพ (เสื้อผ้า ฉาก ยุคสมัย) และบันทึกเรื่อง แล้วเลือกสำนวนให้เหมาะ เช่น แฟนตาซีตะวันตกใช้ ข้า/เจ้า/ท่าน/ฝ่าบาท จีนกำลังภายในใช้ ศิษย์พี่/ศิษย์น้อง/ท่านอาจารย์ ยุคปัจจุบันใช้ ฉัน/ผม/คุณ/นาย/เธอ",
    "note": "",
    "banned": "",
    "replace": ""
  },
  {
    "code": "wuxia",
    "name": "จีนกำลังภายใน/เซียน/มู่ริม",
    "guide": "แนวจีน(หรือเกาหลีมู่ริม)กำลังภายใน/เซียน/บำเพ็ญเพียร: ใช้ ข้า เจ้า ข้าน้อย ท่าน ผู้อาวุโส ศิษย์พี่ ศิษย์น้อง ศิษย์พี่ใหญ่ ท่านอาจารย์ เจ้าสำนัก ประมุข ใต้เท้า สหาย คุณชาย แม่นาง นาง ชื่อวิชา/ระดับพลัง/สำนักแปลแบบนิยายจีนไทย (เช่น ปราณ ลมปราณ ขั้นรากฐาน จิตสังหาร ยุทธภพ) ชื่อคนใช้เสียงจีนกลางแบบที่นิยายแปลไทยใช้ ลงท้ายสุภาพใช้ ขอรับ/เจ้าค่ะ",
    "note": "Allowed self pronouns: ข้า ข้าน้อย ตัวข้า กระผม(servant) พวกข้า. Allowed 'you': เจ้า ท่าน พวกเจ้า พวกท่าน or a title. Third person: เขา นาง มัน. Polite endings: ขอรับ (male) เจ้าค่ะ/เจ้าคะ (female) or no particle. If a source line uses 'you/I' casually, still use ข้า/เจ้า; if respectful, use ข้าน้อย/ท่าน.",
    "banned": "ครับ ค่ะ คะ คุณ ผม ฉัน ดิฉัน เธอ",
    "replace": "ครับ=ขอรับ\nค่ะ=เจ้าค่ะ\nนะคะ=นะเจ้าคะ\nไหมคะ=หรือไม่เจ้าคะ\nไหนคะ=ไหนเจ้าคะ\nหรือคะ=หรือเจ้าคะ\nคะ?=เจ้าคะ?\nคะ!=เจ้าคะ!\nดิฉัน=ข้า\nฉัน=ข้า\nพวกคุณ=พวกท่าน\nคุณ=ท่าน\nผมจะ=ข้าจะ\nผมไม่=ข้าไม่\nผมก็=ข้าก็\nผมว่า=ข้าว่า\nผมคิด=ข้าคิด\nผมขอ=ข้าขอ\nผมรู้=ข้ารู้\nผมเป็น=ข้าเป็น\nผมชื่อ=ข้าชื่อ\nของผม=ของข้า\nให้ผม=ให้ข้า\nกับผม=กับข้า"
  },
  {
    "code": "palace",
    "name": "จีนย้อนยุค/ในวัง/ราชสำนัก",
    "guide": "แนวจีนย้อนยุค/ในวัง/ราชสำนัก: ใช้ ฝ่าบาท เสด็จพ่อ เสด็จแม่ องค์ชาย องค์หญิง พระสนม ไทเฮา ฮองเฮา หม่อมฉัน กระหม่อม ข้าน้อย บ่าว นายท่าน ฮูหยิน คุณหนู ท่านแม่ทัพ ใต้เท้า ลงท้าย เพคะ/พ่ะย่ะค่ะ ตามฐานะ",
    "note": "Allowed self pronouns: ข้า ข้าน้อย ตัวข้า กระผม(servant) พวกข้า. Allowed 'you': เจ้า ท่าน พวกเจ้า พวกท่าน or a title. Third person: เขา นาง มัน. Polite endings: ขอรับ (male) เจ้าค่ะ/เจ้าคะ (female) or no particle. If a source line uses 'you/I' casually, still use ข้า/เจ้า; if respectful, use ข้าน้อย/ท่าน. Court speech to the emperor: หม่อมฉัน/กระหม่อม with เพคะ/พ่ะย่ะค่ะ.",
    "banned": "ครับ ค่ะ คะ คุณ ผม ฉัน ดิฉัน เธอ",
    "replace": "ครับ=ขอรับ\nค่ะ=เจ้าค่ะ\nนะคะ=นะเจ้าคะ\nไหมคะ=หรือไม่เจ้าคะ\nไหนคะ=ไหนเจ้าคะ\nหรือคะ=หรือเจ้าคะ\nคะ?=เจ้าคะ?\nคะ!=เจ้าคะ!\nดิฉัน=ข้า\nฉัน=ข้า\nพวกคุณ=พวกท่าน\nคุณ=ท่าน\nผมจะ=ข้าจะ\nผมไม่=ข้าไม่\nผมก็=ข้าก็\nผมว่า=ข้าว่า\nผมคิด=ข้าคิด\nผมขอ=ข้าขอ\nผมรู้=ข้ารู้\nผมเป็น=ข้าเป็น\nผมชื่อ=ข้าชื่อ\nของผม=ของข้า\nให้ผม=ให้ข้า\nกับผม=กับข้า"
  },
  {
    "code": "fantasy",
    "name": "แฟนตาซีตะวันตก/ขุนนาง/ดยุค",
    "guide": "แนวแฟนตาซี/ขุนนาง/ราชวงศ์ตะวันตก (รวมโรแมนซ์แฟนตาซีเกาหลี): ใช้สำนวนแบบนิยายแปลแฟนตาซีไทย เช่น ข้า เจ้า ท่าน ฝ่าบาท ท่านดยุค ท่านเคานต์ ท่านหญิง คุณหนู ท่านพี่ ท่านพ่อ ท่านแม่ ผู้ติดตามพูดกับเจ้านายใช้ กระผม/ข้าน้อย/หม่อมฉัน และลงท้าย ขอรับ/เจ้าค่ะ ตามฐานะ",
    "note": "Allowed self pronouns: ข้า ข้าน้อย ตัวข้า กระผม(servant) พวกข้า. Allowed 'you': เจ้า ท่าน พวกเจ้า พวกท่าน or a title. Third person: เขา นาง มัน. Polite endings: ขอรับ (male) เจ้าค่ะ/เจ้าคะ (female) or no particle. If a source line uses 'you/I' casually, still use ข้า/เจ้า; if respectful, use ข้าน้อย/ท่าน.",
    "banned": "ครับ ค่ะ คะ คุณ ผม ฉัน ดิฉัน เธอ",
    "replace": "ครับ=ขอรับ\nค่ะ=เจ้าค่ะ\nนะคะ=นะเจ้าคะ\nไหมคะ=หรือไม่เจ้าคะ\nไหนคะ=ไหนเจ้าคะ\nหรือคะ=หรือเจ้าคะ\nคะ?=เจ้าคะ?\nคะ!=เจ้าคะ!\nดิฉัน=ข้า\nฉัน=ข้า\nพวกคุณ=พวกท่าน\nคุณ=ท่าน\nผมจะ=ข้าจะ\nผมไม่=ข้าไม่\nผมก็=ข้าก็\nผมว่า=ข้าว่า\nผมคิด=ข้าคิด\nผมขอ=ข้าขอ\nผมรู้=ข้ารู้\nผมเป็น=ข้าเป็น\nผมชื่อ=ข้าชื่อ\nของผม=ของข้า\nให้ผม=ให้ข้า\nกับผม=กับข้า"
  },
  {
    "code": "samurai",
    "name": "ญี่ปุ่นย้อนยุค/ซามูไร/นินจา",
    "guide": "แนวญี่ปุ่นย้อนยุค ซามูไร นินจา ไดเมียว: ใช้ ข้า เจ้า ท่าน ข้าน้อย ท่านลอร์ด นายท่าน ท่านโชกุน ท่านอาจารย์ ลงท้าย ขอรับ/เจ้าค่ะ คำว่า -dono/-sama แปลเป็น ท่าน… ชื่อคนคงเสียงญี่ปุ่น",
    "note": "Allowed self pronouns: ข้า ข้าน้อย ตัวข้า กระผม(servant) พวกข้า. Allowed 'you': เจ้า ท่าน พวกเจ้า พวกท่าน or a title. Third person: เขา นาง มัน. Polite endings: ขอรับ (male) เจ้าค่ะ/เจ้าคะ (female) or no particle. If a source line uses 'you/I' casually, still use ข้า/เจ้า; if respectful, use ข้าน้อย/ท่าน.",
    "banned": "ครับ ค่ะ คะ คุณ ผม ฉัน ดิฉัน เธอ",
    "replace": "ครับ=ขอรับ\nค่ะ=เจ้าค่ะ\nนะคะ=นะเจ้าคะ\nไหมคะ=หรือไม่เจ้าคะ\nไหนคะ=ไหนเจ้าคะ\nหรือคะ=หรือเจ้าคะ\nคะ?=เจ้าคะ?\nคะ!=เจ้าคะ!\nดิฉัน=ข้า\nฉัน=ข้า\nพวกคุณ=พวกท่าน\nคุณ=ท่าน\nผมจะ=ข้าจะ\nผมไม่=ข้าไม่\nผมก็=ข้าก็\nผมว่า=ข้าว่า\nผมคิด=ข้าคิด\nผมขอ=ข้าขอ\nผมรู้=ข้ารู้\nผมเป็น=ข้าเป็น\nผมชื่อ=ข้าชื่อ\nของผม=ของข้า\nให้ผม=ให้ข้า\nกับผม=กับข้า"
  },
  {
    "code": "system",
    "name": "ระบบ/เกม/ล่าดันเจี้ยน/ฮันเตอร์",
    "guide": "แนวระบบ/เกมออนไลน์/ฮันเตอร์/ดันเจี้ยน: บทพูดเป็นภาษาปัจจุบัน หน้าต่างระบบแปลแบบเกมไทย สั้น ชัด และใช้คำเดิมทุกครั้ง เช่น [ระบบ] [เควสต์] [แจ้งเตือน] เลเวลอัป สกิล ค่าสถานะ พลังชีวิต(HP) มานา(MP) ความแข็งแกร่ง ความว่องไว ดันเจี้ยน เกต ฮันเตอร์ แรงก์ S กิลด์ บอส ไอเทม อาวุธระดับตำนาน ตัวเลขและตัวย่อเกมคงไว้",
    "note": "Use present-day Thai only: ผม ฉัน เรา คุณ นาย เธอ แก (or กู/มึง for rough characters). Never use archaic ข้า/เจ้า(as 'you')/ขอรับ/เจ้าค่ะ unless the glossary says a character talks that way.",
    "banned": "ข้า ข้าน้อย ขอรับ เจ้าค่ะ เจ้าคะ",
    "replace": "ขอรับ=ครับ\nเจ้าค่ะ=ค่ะ\nเจ้าคะ=คะ\nข้าน้อย=ผม"
  },
  {
    "code": "isekai",
    "name": "ต่างโลก/เกิดใหม่/ย้อนเวลา",
    "guide": "แนวต่างโลก/เกิดใหม่/ย้อนเวลา/ข้ามมิติ: ความคิดในใจของตัวเอกที่มาจากยุคปัจจุบันใช้ภาษาปัจจุบัน (ผม/ฉัน) แต่คนในโลกนั้นพูดตามยุคของโลก (โลกแฟนตาซีหรือจีนโบราณใช้ ข้า/เจ้า/ท่าน) ตัวเอกพูดออกเสียงกับคนในโลกนั้นให้เข้ากับโลก จำให้ได้ว่าตอนไหนเป็นความคิด ตอนไหนเป็นคำพูด",
    "note": "",
    "banned": "",
    "replace": ""
  },
  {
    "code": "ceo",
    "name": "ซีอีโอ/ตระกูลรวย/ดราม่ายุคใหม่",
    "guide": "แนวจีนหรือเกาหลียุคใหม่ ประธานบริษัท ตระกูลร่ำรวย แต่งงานตามสัญญา: ใช้ ท่านประธาน ประธาน… คุณชายใหญ่ คุณหนู คุณนาย ผู้ช่วย… เลขาฯ… ตัวเอกชายเย่อหยิ่งใช้ ผม/ฉัน กับ คุณ/เธอ ดราม่าให้อารมณ์ชัด",
    "note": "Use present-day Thai only: ผม ฉัน เรา คุณ นาย เธอ แก (or กู/มึง for rough characters). Never use archaic ข้า/เจ้า(as 'you')/ขอรับ/เจ้าค่ะ unless the glossary says a character talks that way.",
    "banned": "ข้า ข้าน้อย ขอรับ เจ้าค่ะ เจ้าคะ",
    "replace": "ขอรับ=ครับ\nเจ้าค่ะ=ค่ะ\nเจ้าคะ=คะ\nข้าน้อย=ผม"
  },
  {
    "code": "modern",
    "name": "ยุคปัจจุบัน/ชีวิตประจำวัน",
    "guide": "แนวยุคปัจจุบัน: ใช้ภาษาพูดไทยสมัยนี้ เลือกสรรพนามตามเพศ อายุ และความสนิท เช่น ผม/ฉัน/เรา คุณ/นาย/เธอ/แก ที่ทำงานใช้ คุณ+ชื่อ หรือ หัวหน้า ต่อท้ายแบบญี่ปุ่นอย่าง -ซัง -คุง -จัง แปลเป็น คุณ…/นาย…/…จัง หรือคงไว้เมื่อเป็นชื่อเล่น ลงท้าย ครับ/ค่ะ/นะ/จ้ะ ให้เป็นธรรมชาติ",
    "note": "Use present-day Thai only: ผม ฉัน เรา คุณ นาย เธอ แก (or กู/มึง for rough characters). Never use archaic ข้า/เจ้า(as 'you')/ขอรับ/เจ้าค่ะ unless the glossary says a character talks that way.",
    "banned": "ข้า ข้าน้อย ขอรับ เจ้าค่ะ เจ้าคะ",
    "replace": "ขอรับ=ครับ\nเจ้าค่ะ=ค่ะ\nเจ้าคะ=คะ\nข้าน้อย=ผม"
  },
  {
    "code": "school",
    "name": "โรงเรียน/วัยรุ่น",
    "guide": "แนวโรงเรียน/วัยรุ่น: ภาษาพูดวัยรุ่นไทย เป็นกันเอง เช่น เรา แก นาย ยัย ตัวเอง รุ่นพี่ รุ่นน้อง อาจารย์ คำลงท้าย อ่ะ นะ เนอะ ป่ะ ได้ คุยกับครูหรือรุ่นพี่ให้สุภาพขึ้น",
    "note": "Use present-day Thai only: ผม ฉัน เรา คุณ นาย เธอ แก (or กู/มึง for rough characters). Never use archaic ข้า/เจ้า(as 'you')/ขอรับ/เจ้าค่ะ unless the glossary says a character talks that way.",
    "banned": "ข้า ข้าน้อย ขอรับ เจ้าค่ะ เจ้าคะ",
    "replace": "ขอรับ=ครับ\nเจ้าค่ะ=ค่ะ\nเจ้าคะ=คะ\nข้าน้อย=ผม"
  },
  {
    "code": "action",
    "name": "แอ็กชัน/นักเลง/มาเฟีย",
    "guide": "แนวแอ็กชัน/ต่อสู้/นักเลง/แก๊ง/มาเฟีย: ประโยคสั้น ห้วน ดุดัน ได้อารมณ์ คนเถื่อนหรือเพื่อนสนิทพูด กู/มึง ได้ ลูกน้องเรียกหัวหน้าว่า ลูกพี่/บอส/เฮีย ท่าโจมตีและเสียงเอฟเฟกต์แปลให้สั้นและมีพลัง",
    "note": "Use present-day Thai only: ผม ฉัน เรา คุณ นาย เธอ แก (or กู/มึง for rough characters). Never use archaic ข้า/เจ้า(as 'you')/ขอรับ/เจ้าค่ะ unless the glossary says a character talks that way.",
    "banned": "ข้า ข้าน้อย ขอรับ เจ้าค่ะ เจ้าคะ",
    "replace": "ขอรับ=ครับ\nเจ้าค่ะ=ค่ะ\nเจ้าคะ=คะ\nข้าน้อย=ผม"
  },
  {
    "code": "romance",
    "name": "โรแมนติก",
    "guide": "แนวโรแมนติก: สำนวนนุ่มนวล ละมุน แสดงอารมณ์ความรู้สึกชัด เลือกสรรพนามตามความสัมพันธ์ (เช่น คนรักอาจใช้ เค้า/ตัวเอง หรือ ผม/คุณ) และตามยุคสมัยในภาพ",
    "note": "",
    "banned": "",
    "replace": ""
  },
  {
    "code": "bl",
    "name": "BL/วาย",
    "guide": "แนว BL/วาย: ใช้สำนวนแบบนิยายวายไทย พระเอกมักใช้ ผม/พี่ กับ นาย/เธอ/น้อง/ชื่อเล่น เพื่อนสนิทใช้ กู/มึง ได้ คนอายุมากกว่าเรียก พี่… หรือ เฮีย… ฉากหวานให้หวาน ฉากหึงให้หึงชัด",
    "note": "",
    "banned": "",
    "replace": ""
  },
  {
    "code": "horror",
    "name": "สยองขวัญ/ลึกลับ/สืบสวน",
    "guide": "แนวสยองขวัญ/ลึกลับ/สืบสวน: ประโยคสั้น ตึงเครียด ชวนขนลุก บรรยายให้เย็นยะเยือก เสียงประกอบแปลให้น่ากลัว (เช่น แกรก… ตึก… ตึก…) ศัพท์ผี/อาคมแปลแบบนิยายผีไทย",
    "note": "Use present-day Thai only: ผม ฉัน เรา คุณ นาย เธอ แก (or กู/มึง for rough characters). Never use archaic ข้า/เจ้า(as 'you')/ขอรับ/เจ้าค่ะ unless the glossary says a character talks that way.",
    "banned": "ข้า ข้าน้อย ขอรับ เจ้าค่ะ เจ้าคะ",
    "replace": "ขอรับ=ครับ\nเจ้าค่ะ=ค่ะ\nเจ้าคะ=คะ\nข้าน้อย=ผม"
  },
  {
    "code": "comedy",
    "name": "ตลก/กวนๆ",
    "guide": "แนวตลก/กวน: แปลให้ขำในภาษาไทย เล่นคำ แซว ประชด ใช้คำอุทานและศัพท์วัยรุ่นได้ มุกที่แปลตรงแล้วไม่ขำให้เปลี่ยนเป็นมุกไทยที่ความหมายใกล้กัน",
    "note": "",
    "banned": "",
    "replace": ""
  },
  {
    "code": "sports",
    "name": "กีฬา/การแข่งขัน",
    "guide": "แนวกีฬา/การแข่งขัน: พลังเยอะ ฮึกเหิม ศัพท์กีฬาใช้แบบที่นักพากย์ไทยใช้ รุ่นพี่ รุ่นน้อง กัปตัน โค้ช ตะโกนเชียร์ให้มีพลัง",
    "note": "Use present-day Thai only: ผม ฉัน เรา คุณ นาย เธอ แก (or กู/มึง for rough characters). Never use archaic ข้า/เจ้า(as 'you')/ขอรับ/เจ้าค่ะ unless the glossary says a character talks that way.",
    "banned": "ข้า ข้าน้อย ขอรับ เจ้าค่ะ เจ้าคะ",
    "replace": "ขอรับ=ครับ\nเจ้าค่ะ=ค่ะ\nเจ้าคะ=คะ\nข้าน้อย=ผม"
  },
  {
    "code": "custom",
    "name": "แนวของฉัน (ตั้งเอง)",
    "guide": "",
    "note": "",
    "banned": "",
    "replace": ""
  }
];
// คำที่มีคำต้องห้ามซ่อนอยู่ แต่ไม่ใช่สรรพนาม ห้ามไปแตะ
const PROTECT = ["คุณธรรม", "คุณภาพ", "คุณสมบัติ", "คุณค่า", "คุณประโยชน์", "คุณูปการ", "คุณวุฒิ", "คุณลักษณะ", "คุณงามความดี", "คุณไสย", "คุณชาย", "คุณหนู", "คุณหญิง", "คุณนาย", "บุญคุณ", "พระคุณ", "ขอบคุณ", "ทรงคุณ", "เนรคุณ", "ทดแทนคุณ", "สำนึกคุณ", "มีพระคุณ", "เจ้าค่ะ", "เจ้าคะ", "คะแนน", "คะเน", "คะนอง", "คะยั้นคะยอ", "เส้นผม", "ผมยาว", "ผมสั้น", "ผมเผ้า", "ทรงผม", "มวยผม", "ปิ่นปักผม", "หวีผม", "เกศา", "ผมขาว", "ผมดำ", "ผมหงอก", "ผมเปีย", "ปอยผม", "ผมม้า", "ข้าง", "ข้าว", "ข้าม", "ข้าราชการ", "ข้าศึก", "ข้าทาส", "ข้าวของ", "เจ้าของ", "เจ้านาย", "เจ้าหน้าที่", "เจ้าบ่าว", "เจ้าสาว", "เจ้าภาพ", "เจ้ามือ", "เจ้าชาย", "เจ้าหญิง", "เจ้าสำนัก"];

const PROVIDERS = [
  { id: 'gemini', name: 'Google Gemini (มีโควต้าฟรี)', model: 'gemini-flash-latest', base: '', keyUrl: 'https://aistudio.google.com/apikey' },
  { id: 'openai', name: 'OpenAI (ChatGPT)', model: 'gpt-5.4-mini', base: 'https://api.openai.com/v1', keyUrl: 'https://platform.openai.com/api-keys' },
  { id: 'claude', name: 'Anthropic Claude', model: 'claude-sonnet-5-5', base: '', keyUrl: 'https://console.anthropic.com/settings/keys' },
  { id: 'openrouter', name: 'OpenRouter (รวมหลายค่ายในคีย์เดียว)', model: 'openrouter/auto', base: 'https://openrouter.ai/api/v1', keyUrl: 'https://openrouter.ai/keys' },
  { id: 'deepseek', name: 'DeepSeek (ถูกมาก ดูภาพได้)', model: 'deepseek-flash', base: 'https://api.deepseek.com', keyUrl: 'https://platform.deepseek.com/api_keys' },
  { id: 'groq', name: 'Groq (ฟรี เร็วมาก)', model: 'qwen/qwen3.8-27b', base: 'https://api.groq.com/openai/v1', keyUrl: 'https://console.groq.com/keys' },
  { id: 'xai', name: 'xAI Grok', model: 'grok-4.7', base: 'https://api.x.ai/v1', keyUrl: 'https://console.x.ai' },
  { id: 'custom', name: 'ค่ายอื่น (รูปแบบ OpenAI)', model: '', base: '', keyUrl: '' }
];
const GEMINI_LITE = 'gemini-flash-lite-latest';

const STYLES = [
  ['natural', 'ลื่นไหลแบบนิยายไทย (แนะนำ)', 'Translate the meaning, not the words, like a skilled Thai novel translator: re-write each line the way a Thai person in that situation would really say it.'],
  ['free', 'จัดเต็มสำนวน เอามันส์', 'Translate very freely, like a popular Thai scanlation group: punchy, lively, full of Thai idioms, slang and expressive particles. Rewrite freely as long as the meaning, mood and character voice stay.'],
  ['balanced', 'ใกล้ต้นฉบับ', 'Stay close to the original meaning and order, but it must still read as natural Thai, never as machine translation.']
];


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
function words(list){ return (list||'').split(/[\s,]+/).filter(Boolean); }
function label(ep){ return provider(ep.provider).name.replace(/ \(.*\)$/,'')+' '+ep.model; }
async function post(url, headers, body){
  let r;
  try { r = await fetch(url, { method:'POST', headers:Object.assign({'Content-Type':'application/json'}, headers), body:JSON.stringify(body) }); }
  catch(e){ throw new AiErr('เชื่อมต่อไม่ได้ (เน็ตหลุด หรือค่ายนี้ไม่ให้เรียก)', 'net'); }
  return [r.status, await r.text()];
}

function mask(s, keep, except) {
  let out = s;
  for (const w of PROTECT) {
    if (except.includes(w) || !out.includes(w)) continue;
    out = out.split(w).join('' + String.fromCharCode(0xE100 + keep.length) + '');
    keep.push(w);
  }
  return out;
}
function unmask(s, keep) {
  let out = s;
  keep.forEach((w, i) => { out = out.split('' + String.fromCharCode(0xE100 + i) + '').join(w); });
  return out;
}
function findBanned(th, list) {
  if (!th) return [];
  const ws = words(list);
  const m = mask(th, [], ws);
  return ws.filter((w) => m.includes(w));
}
function applyReplace(th, rules) {
  if (!th || !rules || !rules.trim()) return th;
  const pairs = [];
  for (const line of rules.split('\n')) {
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const a = line.slice(0, eq).trim(), b = line.slice(eq + 1).trim();
    if (a) pairs.push([a, b]);
  }
  if (!pairs.length) return th;
  pairs.sort((x, y) => y[0].length - x[0].length);
  const keep = [];
  let s = mask(th, keep, pairs.map((p) => p[0]));
  const done = [];
  for (const [a, b] of pairs) {
    if (!s.includes(a)) continue;
    s = s.split(a).join('' + String.fromCharCode(0xE100 + done.length) + '');
    done.push(b);
  }
  done.forEach((b, i) => { s = s.split('' + String.fromCharCode(0xE100 + i) + '').join(b); });
  s = s.split('เจ้าเจ้า').join('เจ้า').split('ขอรับขอรับ').join('ขอรับ');
  return unmask(s, keep);
}


function check(ep, code, txt) {
  if (code === 200) return;
  const low = txt.toLowerCase();
  const who = provider(ep.provider).name.replace(/ \(.*\)$/, '');
  if (code === 429 || code === 402) {
    const daily = code === 402 || low.includes('per day') || txt.includes('PerDay') || low.includes('insufficient_quota') ||
      low.includes('credit') || low.includes('billing');
    throw new AiErr(daily ? who + ' ใช้ครบโควต้า/เครดิตหมด' : who + ' ส่งถี่เกินไป', daily ? 'quota' : 'busy');
  }
  if (code === 529 || code === 503 || code === 502) throw new AiErr(who + ' ระบบไม่ว่าง', 'busy');
  if (code === 401 || code === 403 || (code === 400 && (txt.includes('API_KEY') || low.includes('api key'))))
    throw new AiErr('คีย์ ' + who + ' ไม่ถูกต้อง', 'key');
  if (code === 404) throw new AiErr('ไม่พบโมเดล ' + ep.model + ' ของ ' + who, 'model');
  if (code === 400 && (low.includes('image') || low.includes('vision'))) throw new AiErr('รุ่น ' + ep.model + ' ดูภาพไม่ได้', 'model');
  throw new AiErr(who + ' ตอบกลับ ' + code, 'other');
}

async function callGemini(ep, sys, user, b64, temp) {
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
  const c = j.candidates && j.candidates[0] && j.candidates[0].content;
  if (!c) throw new AiErr('Gemini ไม่ตอบ (อาจถูกกรองเนื้อหา)', 'other');
  return c.parts.filter((p) => !p.thought).map((p) => p.text || '').join('');
}

async function callClaude(ep, sys, user, b64, temp) {
  let useTemp = true;
  for (let a = 0; a < 2; a++) {
    const content = [];
    if (b64) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } });
    content.push({ type: 'text', text: user });
    const body = { model: ep.model, max_tokens: 4096, system: sys, messages: [{ role: 'user', content }] };
    if (useTemp) body.temperature = Math.min(1, temp);
    const [code, txt] = await post('https://api.anthropic.com/v1/messages', {
      'x-api-key': ep.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true'
    }, body);
    if (code === 400 && useTemp && txt.includes('temperature')) { useTemp = false; continue; }
    check(ep, code, txt);
    return (JSON.parse(txt).content || []).filter((p) => p.type === 'text').map((p) => p.text).join('');
  }
  throw new AiErr('Claude ตอบกลับผิดพลาด', 'other');
}

async function callOpenAi(ep, sys, user, b64, temp) {
  if (!ep.base) throw new AiErr('ยังไม่ได้ใส่ที่อยู่ API', 'key');
  let useTemp = true, useJson = true;
  for (let a = 0; a < 3; a++) {
    const content = [{ type: 'text', text: user }];
    if (b64) content.push({ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + b64 } });
    const body = { model: ep.model, messages: [{ role: 'system', content: sys }, { role: 'user', content }] };
    if (useTemp) body.temperature = temp;
    if (useJson) body.response_format = { type: 'json_object' };
    const h = {};
    if (ep.key) h.Authorization = 'Bearer ' + ep.key;
    if (ep.provider === 'openrouter') h['X-Title'] = 'MangaThai';
    const [code, txt] = await post(ep.base.replace(/\/$/, '') + '/chat/completions', h, body);
    if (code === 400 || code === 422) {
      const low = txt.toLowerCase();
      if (useTemp && low.includes('temperature')) { useTemp = false; continue; }
      if (useJson && (low.includes('response_format') || low.includes('json'))) { useJson = false; continue; }
    }
    check(ep, code, txt);
    const m = JSON.parse(txt).choices[0].message.content;
    return Array.isArray(m) ? m.map((p) => p.text || '').join('') : (m || '');
  }
  throw new AiErr(label(ep) + ' ตอบกลับผิดพลาด', 'other');
}

function callAi(ep, sys, user, b64, temp) {
  if (ep.provider === 'gemini') return callGemini(ep, sys, user, b64, temp);
  if (ep.provider === 'claude') return callClaude(ep, sys, user, b64, temp);
  return callOpenAi(ep, sys, user, b64, temp);
}

function parseJson(raw) {
  let t = (raw || '').trim().replace(/^```[a-zA-Z]*/, '').replace(/```\s*$/, '');
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) throw new AiErr('อ่านคำตอบ AI ไม่ได้', 'other');
  try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { throw new AiErr('อ่านคำตอบ AI ไม่ได้', 'other'); }
}


const _paused = {};
/* ตรวจค่ายจากรูปแบบคีย์ (ใช้ในหน้าจัดการคีย์หลายอัน) */
function detectProvider(key){
  key=(key||'').trim();
  if(/^AIza/.test(key)) return 'gemini';
  if(/^sk-ant-/.test(key)) return 'claude';
  if(/^sk-or-/.test(key)) return 'openrouter';
  if(/^xai-/.test(key)) return 'xai';
  if(/^gsk_/.test(key)) return 'groq';
  if(/^sk-[0-9a-f]{32}$/.test(key)) return 'deepseek';
  if(/^sk-/.test(key)) return 'openai';
  return '';
}
function epKey(ep){ return ep.provider+'/'+ep.model+'/'+(ep.key||'').slice(-6); }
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
