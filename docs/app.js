// MangaThai เว็บแอป: AI ดูภาพ หาตัวอักษร แปล แล้ววาดภาษาไทยลงในช่องคำพูดแทนของเดิม
// จัดทำโดย Suphason.w
'use strict';

// ====================================================================== ข้อมูลตั้งต้น
// แนวเรื่องและกฎคำ (ชุดเดียวกับแอป Android)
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
  'STEP 1 - Find every piece of readable text in the image: speech bubbles, thought bubbles, narration boxes, signs that ' +
  'matter to the story, and clear sound effects. SKIP watermarks, website names/URLs, scanlator credits, page numbers and logos. ' +
  'For each text give "box": [ymin, xmin, ymax, xmax] as integers 0-1000 relative to THIS image, drawn tightly around the ' +
  'letters (all lines of one bubble in one box). List texts in reading order. Copy the original text into "src".\n' +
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
  'Reply with JSON only: {"notes": "...", "lines": [{"box": [0,0,0,0], "src": "...", "who": "...", "th": "...", "sfx": false}]}';

// ====================================================================== ตัวช่วย
const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ls = {
  get(k, d) { try { const v = localStorage.getItem('mtt:' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('mtt:' + k, JSON.stringify(v)); } catch (e) { /* เต็ม */ } }
};
let toastTimer = null;
function toast(msg, ms) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), ms || 3800);
}

const S = {
  pages: [],          // {i, name, blob, url, out, outBlob, status, el, img, badge, bmp}
  chapterUrl: '', nextUrl: '',
  showOrig: false,
  queue: [], running: 0,
  recent: [],         // บทพูดล่าสุด ให้แปลต่อเนื่อง
  paused: {},         // ค่าย/รุ่นที่พักไว้ชั่วคราว
  gen: 0              // เปลี่ยนเมื่อเปิดตอนใหม่ ใช้ทิ้งงานเก่า
};

function genre(code) { return GENRES.find((g) => g.code === code) || GENRES[0]; }
function curGenre() { return ls.get('genre', 'auto'); }
function bannedFor(g) { return ls.get('banned:' + g, genre(g).banned); }
function replaceFor(g) { return ls.get('replace:' + g, genre(g).replace); }
function provider(id) { return PROVIDERS.find((p) => p.id === id) || PROVIDERS[0]; }

function seriesKeyFromUrl(u) {
  try {
    const url = new URL(u);
    const parts = [url.host];
    for (const s of url.pathname.split('/')) {
      if (!s) continue;
      if (/(chapter|ch|ep|episode|ตอน)[-_]?\d+/i.test(s) || /^\d+$/.test(s)) break;
      parts.push(s);
      if (parts.length === 3) break;
    }
    return parts.join('/');
  } catch (e) { return 'ทั่วไป'; }
}
function seriesKey() {
  const t = $('title').value.trim();
  if (t) return 'title:' + t;
  return S.chapterUrl ? seriesKeyFromUrl(S.chapterUrl) : 'ทั่วไป';
}

// ====================================================================== กฎคำ
function words(list) { return (list || '').split(/[\s,]+/).filter(Boolean); }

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

// ====================================================================== AI หลายค่าย
class AiErr extends Error {
  constructor(msg, kind) { super(msg); this.kind = kind; }   // kind: quota busy key model net other
}

function usable(id) {
  const key = ls.get('key:' + id, '').trim();
  if (id === 'custom') return !!ls.get('base:custom', '').trim() && !!ls.get('model:custom', '').trim();
  return !!key;
}
function aiReady() {
  if (!ls.get('aiOn', true)) return false;
  const prim = ls.get('provider', 'gemini');
  if (usable(prim)) return true;
  return ls.get('failover', true) && PROVIDERS.some((p) => usable(p.id));
}
function endpoints() {
  const prim = ls.get('provider', 'gemini');
  const order = [prim];
  if (ls.get('failover', true)) PROVIDERS.forEach((p) => { if (p.id !== prim) order.push(p.id); });
  const out = [], seen = {};
  for (const id of order) {
    if (!usable(id)) continue;
    const pv = provider(id);
    const ep = { provider: id, key: ls.get('key:' + id, '').trim(), model: ls.get('model:' + id, '').trim() || pv.model,
      base: ls.get('base:' + id, '').trim() || pv.base };
    const list = [ep];
    if (id === 'gemini' && ep.model !== GEMINI_LITE) list.push(Object.assign({}, ep, { model: GEMINI_LITE }));
    for (const e of list) {
      const k = e.provider + '/' + e.model;
      if (seen[k] || (S.paused[k] || 0) > Date.now()) continue;
      seen[k] = 1;
      out.push(e);
    }
  }
  return out;
}
function label(ep) { return provider(ep.provider).name.replace(/ \(.*\)$/, '') + ' ' + ep.model; }

async function post(url, headers, body) {
  let r;
  try {
    r = await fetch(url, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, headers), body: JSON.stringify(body) });
  } catch (e) {
    throw new AiErr('เชื่อมต่อไม่ได้ (เน็ตหลุด หรือค่ายนี้ไม่ให้เรียกจากเว็บ)', 'net');
  }
  return [r.status, await r.text()];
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

/** ลองทีละค่ายตามลำดับ คืน {json, ep} */
async function askAi(sys, user, b64, temp) {
  const eps = endpoints();
  if (!eps.length) throw new AiErr('ยังไม่ได้ใส่คีย์ AI (กด ⚙)', 'key');
  let last = null;
  for (const ep of eps) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const json = parseJson(await callAi(ep, sys, user, b64, temp));
        if (ep !== eps[0] && last) toast('ตัวหลักใช้ไม่ได้ (' + last.message + ') ตอนนี้แปลด้วย ' + label(ep));
        return { json, ep };
      } catch (e) {
        last = e instanceof AiErr ? e : new AiErr(String(e.message || e), 'other');
        const k = ep.provider + '/' + ep.model;
        if (last.kind === 'busy' && attempt === 0) { toast(last.message + ' รอสักครู่แล้วลองใหม่…'); await sleep(15000); continue; }
        if (last.kind === 'quota') S.paused[k] = Date.now() + 3600e3;
        if (last.kind === 'key' || last.kind === 'model') S.paused[k] = Date.now() + 600e3;
        break;
      }
    }
  }
  throw last;
}

function genreGuide(code) {
  if (code === 'custom') return ls.get('customGuide', '').trim() || GENRES[0].guide;
  return genre(code).guide;
}
function strictRule(code) {
  const g = genre(code), banned = bannedFor(code);
  let r = 'HARD RULE - follow the genre guide strictly for EVERY line and every character (narration and sound effects too). ';
  if (g.note) r += g.note + ' ';
  if (banned.trim()) r += 'FORBIDDEN words (never output them as pronouns or particles): ' + banned.trim() + '.';
  return r;
}

// ====================================================================== แปลหนึ่งหน้า
function chunksOf(W, H) {
  const ch = Math.round(W * 1.5);
  if (H <= ch * 1.25) return [{ y0: 0, y1: H, from: 0, to: H }];
  const ov = Math.round(ch * 0.15), out = [];
  let y = 0;
  for (;;) {
    const end = Math.min(H, y + ch);
    out.push({ y0: y, y1: end, from: y === 0 ? 0 : y + ov / 2, to: end >= H ? H : end - ov / 2 });
    if (end >= H) break;
    y = end - ov;
  }
  return out;
}

function chunkJpeg(bmp, c) {
  const W = bmp.width, h = c.y1 - c.y0;
  const sc = Math.min(1, 1600 / Math.max(W, h));
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(W * sc));
  cv.height = Math.max(1, Math.round(h * sc));
  cv.getContext('2d').drawImage(bmp, 0, c.y0, W, h, 0, 0, cv.width, cv.height);
  return cv.toDataURL('image/jpeg', 0.85).split(',')[1];
}

async function translatePage(p, gen) {
  p.status = 'work';
  setBadge(p);
  if (!p.bmp) p.bmp = await createImageBitmap(p.blob);
  const bmp = p.bmp, W = bmp.width, H = bmp.height;
  const g = curGenre(), strict = ls.get('strict', false);
  const style = STYLES.find((s) => s[0] === ls.get('style', 'natural')) || STYLES[0];
  const temp = style[0] === 'free' ? 0.95 : style[0] === 'balanced' ? 0.4 : 0.75;
  const sk = seriesKey();
  const chunks = chunksOf(W, H);
  const all = [];

  for (let ci = 0; ci < chunks.length; ci++) {
    if (gen !== S.gen) return;
    const c = chunks[ci];
    let u = 'Translation style: ' + style[2] + '\n';
    u += 'Genre / style guide (Thai): ' + genreGuide(g) + '\n';
    if (strict) u += strictRule(g) + '\n';
    const gloss = ls.get('gloss:' + sk, '').trim();
    if (gloss) u += 'Glossary - always use these (original = Thai):\n' + gloss + '\n';
    u += 'Story notes so far: ' + (ls.get('notes:' + sk, '').trim() || '(none yet)') + '\n';
    if (S.recent.length) u += 'Previous dialogue (for continuity; do not translate again):\n' + S.recent.join('\n') + '\n';
    if (chunks.length > 1) u += 'This image is part ' + (ci + 1) + ' of ' + chunks.length + ' of one tall page; text cut at the top or bottom edge must still be included.\n';
    u += 'Find all text in this image and translate it.';
    const sys = strict ? SYSTEM + '\n' + strictRule(g) : SYSTEM;

    const { json, ep } = await askAi(sys, u, chunkJpeg(bmp, c), temp);
    const lines = Array.isArray(json.lines) ? json.lines : [];
    const ch = c.y1 - c.y0;
    const got = [];
    for (const l of lines) {
      const b = l.box || l.box_2d;
      if (!Array.isArray(b) || b.length !== 4 || !l.th || !String(l.th).trim()) continue;
      let [y0, x0, y1, x1] = b.map(Number);
      if ([y0, x0, y1, x1].some((v) => !isFinite(v))) continue;
      if (y1 < y0) [y0, y1] = [y1, y0];
      if (x1 < x0) [x0, x1] = [x1, x0];
      const box = { x0: x0 / 1000 * W, x1: x1 / 1000 * W, y0: c.y0 + y0 / 1000 * ch, y1: c.y0 + y1 / 1000 * ch };
      const cy = (box.y0 + box.y1) / 2;
      if (cy < c.from || cy >= c.to) continue;     // ส่วนซ้อนของภาพยาว อีกช่วงจะแปลให้
      got.push(Object.assign(box, { src: String(l.src || ''), who: String(l.who || ''), th: String(l.th).trim(), sfx: !!l.sfx }));
    }

    // บังคับสำนวน: บรรทัดที่ยังมีคำต้องห้าม ส่งให้ AI แก้อีกรอบ (ไม่ส่งภาพ)
    if (strict && got.length) {
      const bad = got.map((x, i) => [i, x]).filter(([, x]) => findBanned(x.th, bannedFor(g)).length);
      if (bad.length) {
        let r = 'Genre / style guide (Thai): ' + genreGuide(g) + '\n' + strictRule(g) + '\n' +
          'These Thai comic lines break the rule. Rewrite each so it keeps the meaning and emotion but follows the genre register ' +
          'and avoids the forbidden words. (Forbidden letters inside other words, e.g. ผม meaning hair, คุณธรรม, ขอบคุณ, ข้าว, ข้าง, are fine.)\n';
        for (const [i, x] of bad) r += '[' + i + '] ' + (x.who ? '(' + x.who + ') ' : '') + 'source: ' + x.src + ' | current Thai: ' + x.th + '\n';
        r += 'Reply with JSON only: {"lines": [{"id": 0, "th": "..."}]}';
        try {
          const fix = await callAi(ep, 'You are a Thai comic editor who enforces a consistent register.', r, null, 0.4);
          for (const l of (parseJson(fix).lines || [])) {
            const x = got[Number(l.id)];
            if (x && l.th && String(l.th).trim()) x.th = String(l.th).trim();
          }
        } catch (e) { /* แก้ไม่ได้ก็ใช้กฎเปลี่ยนคำต่อ */ }
      }
    }
    if (strict) got.forEach((x) => { x.th = applyReplace(x.th, replaceFor(g)); });

    for (const x of got) {
      S.recent.push((x.who ? '(' + x.who + ') ' : '') + x.src + ' => ' + x.th);
      while (S.recent.length > 16) S.recent.shift();
    }
    if (json.notes && String(json.notes).trim()) { ls.set('notes:' + sk, String(json.notes).trim()); ls.set('seriesAt:' + sk, Date.now()); }
    all.push(...got);
  }
  if (gen !== S.gen) return;
  await render(p, all);
  bmp.close();             // คืนหน่วยความจำ (ตอนยาวๆ มีหลายสิบภาพ)
  p.bmp = null;
  p.status = 'ok';
  p.lines = all;
  setBadge(p);
  showPage(p);
}

// ====================================================================== วาดภาษาไทยลงในภาพ
const seg = (typeof Intl !== 'undefined' && Intl.Segmenter) ? new Intl.Segmenter('th', { granularity: 'word' }) : null;
function tokens(t) { return seg ? Array.from(seg.segment(t), (s) => s.segment) : Array.from(t); }

function wrap(ctx, text, maxW) {
  const lines = [];
  for (const para of text.split('\n')) {
    let cur = '';
    for (let tok of tokens(para)) {
      if (ctx.measureText(cur + tok).width <= maxW || !cur.trim()) {
        cur += tok;
      } else {
        lines.push(cur.trim());
        cur = tok.replace(/^\s+/, '');
      }
      // คำเดียวยาวเกินกล่อง: ตัดเป็นตัวอักษร
      while (ctx.measureText(cur).width > maxW && cur.length > 1) {
        let k = cur.length - 1;
        while (k > 1 && ctx.measureText(cur.slice(0, k)).width > maxW) k--;
        lines.push(cur.slice(0, k));
        cur = cur.slice(k);
      }
    }
    if (cur.trim()) lines.push(cur.trim());
  }
  return lines;
}

const FONT = "'Noto Sans Thai', 'Sarabun', 'Leelawadee UI', sans-serif";

function sampleColors(ctx, x, y, w, h, cw, chh) {
  const m = Math.max(3, Math.round(Math.min(w, h) * 0.12));
  const L = Math.max(0, Math.floor(x - m)), T = Math.max(0, Math.floor(y - m));
  const R = Math.min(cw - 1, Math.ceil(x + w + m)), B = Math.min(chh - 1, Math.ceil(y + h + m));
  const rw = R - L + 1, rh = B - T + 1;
  if (rw < 4 || rh < 4) return { bg: '#ffffff', fg: '#111111', u: 1 };
  const d = ctx.getImageData(L, T, rw, rh).data;
  const px = (xx, yy) => { const o = ((yy - T) * rw + (xx - L)) * 4; return [d[o], d[o + 1], d[o + 2]]; };
  const ring = [];
  const sx = Math.max(1, Math.floor(rw / 60)), sy = Math.max(1, Math.floor(rh / 60));
  for (let xx = L; xx <= R; xx += sx) { ring.push(px(xx, T), px(xx, B)); }
  for (let yy = T; yy <= B; yy += sy) { ring.push(px(L, yy), px(R, yy)); }
  const hist = new Map();
  for (const p of ring) {
    const q = ((p[0] >> 4) << 8) | ((p[1] >> 4) << 4) | (p[2] >> 4);
    const e = hist.get(q) || [0, 0, 0, 0];
    e[0]++; e[1] += p[0]; e[2] += p[1]; e[3] += p[2];
    hist.set(q, e);
  }
  let best = null;
  for (const e of hist.values()) if (!best || e[0] > best[0]) best = e;
  const bg = [best[1] / best[0], best[2] / best[0], best[3] / best[0]].map(Math.round);
  const dist = (p) => Math.abs(p[0] - bg[0]) + Math.abs(p[1] - bg[1]) + Math.abs(p[2] - bg[2]);
  const u = ring.filter((p) => dist(p) < 48).length / ring.length;
  // สีตัวอักษร: กลุ่มสีที่ต่างจากพื้นมากและเจอบ่อยที่สุดในกรอบ
  const h2 = new Map();
  const ix = Math.max(1, Math.floor(w / 40)), iy = Math.max(1, Math.floor(h / 20));
  for (let yy = Math.max(T, Math.floor(y)); yy < Math.min(B, y + h); yy += iy)
    for (let xx = Math.max(L, Math.floor(x)); xx < Math.min(R, x + w); xx += ix) {
      const p = px(xx, yy);
      if (dist(p) < 90) continue;
      const q = ((p[0] >> 4) << 8) | ((p[1] >> 4) << 4) | (p[2] >> 4);
      const e = h2.get(q) || [0, 0, 0, 0];
      e[0]++; e[1] += p[0]; e[2] += p[1]; e[3] += p[2];
      h2.set(q, e);
    }
  let fb = null;
  for (const e of h2.values()) if (!fb || e[0] > fb[0]) fb = e;
  const lum = (c) => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
  let fg = fb ? [fb[1] / fb[0], fb[2] / fb[0], fb[3] / fb[0]].map(Math.round) : null;
  if (!fg || Math.abs(lum(fg) - lum(bg)) < 0.35) fg = lum(bg) > 0.5 ? [17, 17, 17] : [245, 245, 245];
  const hex = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
  return { bg: hex(bg), fg: hex(fg), u };
}

// ขยายพื้นที่ลบออกไปจนชนขอบช่องคำพูด (กล่องจาก AI อาจแคบกว่าตัวอักษรจริงนิดหน่อย)
function growBox(ctx, x, y, w, h, col, cw, chh) {
  const mx = h * 1.2 + w * 0.3, my = h * 0.8 + 8;
  const L = Math.max(0, Math.floor(x - mx)), T = Math.max(0, Math.floor(y - my));
  const R = Math.min(cw - 1, Math.ceil(x + w + mx)), B = Math.min(chh - 1, Math.ceil(y + h + my));
  const rw = R - L + 1, rh = B - T + 1;
  if (rw < 4 || rh < 4) return { x, y, w, h };
  const d = ctx.getImageData(L, T, rw, rh).data;
  const hx = (c) => [1, 3, 5].map((i) => parseInt(c.substr(i, 2), 16));
  const bg = hx(col.bg), fg = hx(col.fg);
  // จุดที่สีอยู่ระหว่างสีพื้นกับสีตัวอักษร (รวมขอบตัวอักษรที่ถูกเกลี่ยสี) นับว่าอยู่ในช่องคำพูด
  const v = [fg[0] - bg[0], fg[1] - bg[1], fg[2] - bg[2]], vv = v[0] * v[0] + v[1] * v[1] + v[2] * v[2] || 1;
  const along = (o) => {
    const w0 = d[o] - bg[0], w1 = d[o + 1] - bg[1], w2 = d[o + 2] - bg[2];
    const k = Math.max(0, Math.min(1, (w0 * v[0] + w1 * v[1] + w2 * v[2]) / vv));
    const off = Math.abs(w0 - k * v[0]) + Math.abs(w1 - k * v[1]) + Math.abs(w2 - k * v[2]);
    return off < 70 ? k : -1;      // -1 = สีอื่น (เส้นขอบสีอื่น/ภาพวาด)
  };
  // เส้นขอบใหม่ต้องเป็นสีพื้นเกือบทั้งหมด (ปนตัวอักษรได้) ถ้าเจอเส้นขอบช่องหรือภาพวาดก็หยุด
  const lineOk = (x1, y1, x2, y2) => {
    let n = 0, bgN = 0, okN = 0;
    const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)), st = Math.max(1, Math.floor(steps / 80));
    for (let k = 0; k <= steps; k += st) {
      const xx = Math.round(x1 + (x2 - x1) * k / (steps || 1)) - L, yy = Math.round(y1 + (y2 - y1) * k / (steps || 1)) - T;
      const o = (yy * rw + xx) * 4;
      n++;
      const pos = along(o);
      if (pos >= 0) { okN++; if (pos < 0.25) bgN++; }
    }
    return okN / n >= 0.97 && bgN / n >= 0.15;
  };
  let l = Math.max(L, Math.floor(x)), r = Math.min(R, Math.ceil(x + w)), t = Math.max(T, Math.floor(y)), b = Math.min(B, Math.ceil(y + h));
  // ขยายซ้าย-ขวาก่อน โดยดูเฉพาะแถวที่มีตัวอักษร (ช่องคำพูดวงรีจะแคบลงด้านบนล่าง) แล้วค่อยขยายบน-ล่าง
  while (l - 2 >= L && lineOk(l - 2, t, l - 2, b)) l -= 2;
  while (r + 2 <= R && lineOk(r + 2, t, r + 2, b)) r += 2;
  while (t - 2 >= T && lineOk(l, t - 2, r, t - 2)) t -= 2;
  while (b + 2 <= B && lineOk(l, b + 2, r, b + 2)) b += 2;
  // ถอยออกจากเส้นขอบช่องเล็กน้อย ไม่ให้ทับเส้น
  const m = 3;
  if (l < x - m) l += m;
  if (r > x + w + m) r -= m;
  if (t < y - m) t += m;
  if (b > y + h + m) b -= m;
  return { x: l, y: t, w: r - l, h: b - t };
}

function roundRect(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

async function render(p, lines) {
  try { await document.fonts.load('700 24px "Noto Sans Thai"'); } catch (e) { /* ใช้ฟอนต์เครื่อง */ }
  const bmp = p.bmp, W = bmp.width, H = bmp.height;
  const sc = Math.min(1, Math.sqrt(16e6 / (W * H)));
  const cw = Math.round(W * sc), chh = Math.round(H * sc);
  const cv = document.createElement('canvas');
  cv.width = cw; cv.height = chh;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0, cw, chh);

  // ดูสีและขอบช่องของทุกกล่องก่อนระบาย (กันกล่องที่อยู่ติดกันอ่านสีที่เพิ่งระบายไป)
  const items = lines.map((l) => {
    const x = l.x0 * sc, y = l.y0 * sc, w = (l.x1 - l.x0) * sc, h = (l.y1 - l.y0) * sc;
    const col = sampleColors(ctx, x, y, w, h, cw, chh);
    const g = col.u >= 0.6 ? growBox(ctx, x, y, w, h, col, cw, chh) : { x, y, w, h };
    return { l, col, ...g };
  });

  for (const it of items) {
    const { l, col } = it;
    const uniform = col.u >= 0.6;
    const pad = uniform ? 2 : Math.max(4, Math.min(it.w, it.h) * 0.12);
    // ช่องแคบแนวตั้ง (ญี่ปุ่น/จีน) ขยายออกด้านข้างให้พอใส่ภาษาไทย
    let bw = it.w + Math.max(pad, uniform ? 0 : it.w * 0.12) * 2, bh = it.h + pad * 2;
    bw = Math.max(bw, Math.min(bh * 0.8, cw * 0.45), cw * 0.1);
    bh = Math.max(bh, cw * 0.035);
    const cx = it.x + it.w / 2, cy = it.y + it.h / 2;
    const bx = Math.max(0, Math.min(cw - bw, cx - bw / 2)), by = Math.max(0, Math.min(chh - bh, cy - bh / 2));

    ctx.save();
    if (uniform) {
      // ช่องคำพูดสีพื้นเรียบ: ระบายด้วยสีเดิม ขอบฟุ้ง เหมือนลบตัวอักษรออก
      ctx.fillStyle = col.bg;
      ctx.shadowColor = col.bg;
      ctx.shadowBlur = Math.max(3, Math.min(bw, bh) * 0.06);
      roundRect(ctx, bx, by, bw, bh, Math.min(bw, bh) * 0.2);
      ctx.fill();
    } else {
      // ตัวอักษรอยู่บนภาพ: ป้ายทึบ อ่านง่าย
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = col.bg;
      roundRect(ctx, bx, by, bw, bh, Math.max(6, cw * 0.01));
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(0,0,0,.2)';
      ctx.lineWidth = Math.max(1, cw * 0.0015);
      ctx.stroke();
    }
    ctx.restore();

    // หาขนาดตัวอักษรใหญ่สุดที่ใส่ลงกล่องได้
    const iw = bw * 0.9, ih = bh * 0.9;
    let size = Math.min(ih * 0.55, cw * 0.065), lns = [l.th];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (; size >= 7; size -= Math.max(1, size * 0.06)) {
      ctx.font = '700 ' + size + 'px ' + FONT;
      lns = wrap(ctx, l.th, iw);
      const widest = Math.max(...lns.map((s) => ctx.measureText(s).width));
      if (lns.length * size * 1.28 <= ih && widest <= iw) break;
    }
    ctx.fillStyle = col.fg;
    if (!uniform && l.sfx) {
      ctx.lineWidth = Math.max(2, size * 0.12);
      ctx.strokeStyle = col.bg;
    }
    const lh = size * 1.28, top = by + bh / 2 - (lns.length - 1) * lh / 2;
    lns.forEach((s, i) => ctx.fillText(s, bx + bw / 2, top + i * lh));
  }

  const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.92));
  if (p.out) URL.revokeObjectURL(p.out);
  p.outBlob = blob;
  p.out = URL.createObjectURL(blob);
}

// ====================================================================== คิวงาน
function enqueue(p) {
  if (p.status === 'work' || S.queue.includes(p)) return;
  p.status = 'wait';
  setBadge(p);
  S.queue.push(p);
  pump();
}
function pump() {
  S.queue.sort((a, b) => a.i - b.i);
  while (S.running < 2 && S.queue.length) {
    const p = S.queue.shift(), gen = S.gen;
    S.running++;
    translatePage(p, gen).catch((e) => {
      if (gen !== S.gen) return;
      p.status = 'err';
      p.err = e && e.message ? e.message : String(e);
      setBadge(p);
      toast('ภาพที่ ' + (p.i + 1) + ': ' + p.err);
    }).finally(() => {
      S.running--;
      updateInfo();
      pump();
    });
  }
  updateInfo();
}
function translateAll(force) {
  if (!aiReady()) { toast('ใส่คีย์ AI ก่อน (กด ⚙) เว็บแอปต้องใช้ AI อ่านตัวอักษรในภาพ'); openSettings(); return; }
  const list = S.pages.filter((p) => p.blob && (force || p.status !== 'ok'));
  if (!list.length) {
    if (S.pages.some((p) => p.status === 'ok') && confirm('ทุกภาพแปลแล้ว ต้องการแปลใหม่ทั้งตอน (ใช้สำนวน/การตั้งค่าล่าสุด) ไหม?')) {
      S.recent = [];
      translateAll(true);
    }
    return;
  }
  list.forEach((p) => { if (force) p.status = 'idle'; enqueue(p); });
  toast('กำลังแปล ' + list.length + ' ภาพ…');
}

// ====================================================================== หน้าอ่าน
function setBadge(p) {
  if (!p.badge) return;
  const b = p.badge;
  b.className = 'badge';
  const t = { load: 'กำลังโหลดภาพ…', wait: 'รอแปล', work: 'กำลังแปล…', ok: '', idle: 'ยังไม่แปล' }[p.status];
  if (p.status === 'ok') b.classList.add('ok');
  if (p.status === 'err') { b.classList.add('err'); b.textContent = 'แปลไม่ได้: ' + (p.err || '') + ' (แตะเพื่อลองใหม่)'; }
  else b.textContent = t || '';
}
function showPage(p) {
  if (!p.img || !p.url) return;
  p.img.src = (!S.showOrig && p.out) ? p.out : p.url;
}
function updateInfo() {
  const n = S.pages.length, ok = S.pages.filter((p) => p.status === 'ok').length;
  const work = S.running + S.queue.length;
  $('info').textContent = n ? ('แปลแล้ว ' + ok + '/' + n + (work ? ' · กำลังทำ ' + work : '')) : '';
}

function buildReader() {
  const box = $('pages');
  box.innerHTML = '';
  box.className = ls.get('mode', 'v');
  S.pages.forEach((p) => {
    const d = document.createElement('div');
    d.className = 'page';
    const img = document.createElement('img');
    img.alt = 'หน้า ' + (p.i + 1);
    img.decoding = 'async';
    if (p.url) img.src = p.url;
    const b = document.createElement('span');
    b.className = 'badge';
    b.addEventListener('click', (e) => { e.stopPropagation(); if (p.status === 'err') enqueue(p); });
    d.append(img, b);
    box.appendChild(d);
    Object.assign(p, { el: d, img, badge: b });
    setBadge(p);
  });
  const end = document.createElement('div');
  end.className = 'end';
  end.innerHTML = '<p>จบตอนนี้แล้ว</p>';
  if (S.nextUrl) {
    const nb = document.createElement('button');
    nb.className = 'btn big';
    nb.textContent = 'ตอนถัดไป ›';
    nb.style.maxWidth = '320px';
    nb.onclick = (e) => { e.stopPropagation(); openLink(S.nextUrl); };
    end.appendChild(nb);
  }
  const bk = document.createElement('button');
  bk.className = 'btn grey';
  bk.style.marginTop = '12px';
  bk.textContent = 'กลับหน้าแรก';
  bk.onclick = (e) => { e.stopPropagation(); history.back(); };
  end.appendChild(bk);
  box.appendChild(end);
  box.scrollTo(0, 0);
  updateInfo();
}

function openReader() {
  $('home').classList.add('hidden');
  $('reader').classList.remove('hidden');
  $('reader').classList.remove('full');
  if (!history.state || !history.state.read) history.pushState({ read: 1 }, '', '#read');
  buildReader();
}
function closeReader() {
  $('reader').classList.add('hidden');
  $('home').classList.remove('hidden');
}
window.addEventListener('popstate', () => { if (!$('reader').classList.contains('hidden')) closeReader(); });

$('pages').addEventListener('click', (e) => {
  const box = $('pages');
  const mode = ls.get('mode', 'v');
  const x = e.clientX / window.innerWidth;
  if (mode !== 'v' && (x < 0.3 || x > 0.7)) {
    box.scrollBy({ left: (x > 0.7 ? 1 : -1) * box.clientWidth, behavior: 'smooth' });
    return;
  }
  $('reader').classList.toggle('full');     // แตะกลางจอ = ซ่อน/แสดงแถบเมนู
});

function newChapter(pages, chapterUrl, nextUrl) {
  S.gen++;
  S.pages.forEach((p) => { if (p.url && p.url.startsWith('blob:')) URL.revokeObjectURL(p.url); if (p.out) URL.revokeObjectURL(p.out); });
  S.queue = [];
  S.pages = pages;
  S.chapterUrl = chapterUrl || '';
  S.nextUrl = nextUrl || '';
  S.showOrig = false;
  $('btnOrig').textContent = '👁 ต้นฉบับ';
  openReader();
}

async function loadBlobs(list) {
  // list: [{name, blob}]
  list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const pages = list.map((f, i) => ({ i, name: f.name, blob: f.blob, url: URL.createObjectURL(f.blob), status: 'idle' }));
  newChapter(pages, '', '');
  if ($('autoGo').checked) translateAll(false);
}

// ====================================================================== เปิดตอนจากลิงก์ (ผ่านตัวกลาง)
async function proxyGet(params) {
  const base = ls.get('proxy', '').trim();
  if (!base) throw new Error('ยังไม่ได้ตั้งค่าตัวกลางดึงภาพ (กด ⚙)');
  const u = new URL(base);
  Object.entries(params).forEach(([k, v]) => u.searchParams.set(k, v));
  const key = ls.get('proxyKey', '').trim();
  if (key) u.searchParams.set('key', key);
  let r;
  try { r = await fetch(u.toString()); } catch (e) { throw new Error('ติดต่อตัวกลางไม่ได้ (ตรวจลิงก์ /exec และสิทธิ์ "ทุกคน")'); }
  let j;
  try { j = await r.json(); } catch (e) { throw new Error('ตัวกลางตอบกลับผิดรูปแบบ (ลองทำให้ใช้งานได้ใหม่)'); }
  if (!j.ok) throw new Error(j.error || 'ตัวกลางดึงไม่ได้');
  return j;
}

const LAZY = ['data-src', 'data-original', 'data-lazy-src', 'data-lazy', 'data-url', 'data-echo', 'data-cfsrc', 'src'];
const JUNK = /(logo|avatar|icon|banner|sprite|emoji|favicon|loading|spinner|placeholder|\/ads?\/|button)/i;

function extractImages(doc, html, base) {
  const out = [], seen = {};
  const add = (u) => {
    if (!u) return;
    u = u.trim();
    if (!u || /^data:/i.test(u) || /\.(svg|gif)(\?|$)/i.test(u) || JUNK.test(u)) return;
    try { u = new URL(u, base).href; } catch (e) { return; }
    if (!/^https?:/.test(u) || seen[u]) return;
    seen[u] = 1;
    out.push(u);
  };
  doc.querySelectorAll('img').forEach((img) => {
    let u = '';
    for (const a of LAZY) { const v = img.getAttribute(a); if (v && !/^data:/i.test(v.trim())) { u = v; break; } }
    if (!u) { const ss = img.getAttribute('data-srcset') || img.getAttribute('srcset'); if (ss) u = ss.trim().split(/\s+/)[0]; }
    const w = parseInt(img.getAttribute('width') || '0', 10), h = parseInt(img.getAttribute('height') || '0', 10);
    if ((w && w < 200) || (h && h < 150)) return;
    add(u);
  });
  if (out.length < 3) {
    // บางเว็บเก็บรายการภาพไว้ในสคริปต์
    const re = /https?:\\?\/\\?\/[^"'\s<>()]+?\.(?:jpe?g|png|webp)(?:\?[^"'\s<>()]*)?/gi;
    (html.match(re) || []).forEach((m) => add(m.replace(/\\\//g, '/')));
  }
  return out;
}

function findNext(doc, base) {
  const rel = doc.querySelector('a[rel~="next"][href]');
  const abs = (h) => { try { return new URL(h, base).href; } catch (e) { return ''; } };
  if (rel) return abs(rel.getAttribute('href'));
  const re = /(next|ถัดไป|ต่อไป|ตอนต่อ|下一|下一章|下一话|下一話|다음|次へ|次の話)/i, bad = /(prev|ก่อน|ย้อน|上一|이전|前の)/i;
  const here = base.split('#')[0];
  for (const a of doc.querySelectorAll('a[href]')) {
    const t = (a.textContent || '') + ' ' + (a.getAttribute('title') || '') + ' ' + (a.getAttribute('class') || '') + ' ' +
      (a.id || '') + ' ' + (a.getAttribute('aria-label') || '');
    if (!re.test(t) || bad.test(t)) continue;
    const h = abs(a.getAttribute('href'));
    if (/^https?:/.test(h) && h.split('#')[0] !== here) return h;
  }
  return '';
}

async function openLink(url) {
  url = (url || '').trim();
  if (!/^https?:\/\//i.test(url)) { toast('ลิงก์ต้องขึ้นต้นด้วย http'); return; }
  if (!ls.get('proxy', '').trim()) {
    toast('ต้องตั้งค่า "ตัวกลางดึงภาพ" ก่อนจึงเปิดจากลิงก์ได้ หรือใช้วิธีเลือกภาพจากเครื่อง', 6000);
    openSettings();
    return;
  }
  $('url').value = url;
  toast('กำลังเปิดหน้าเว็บ…', 20000);
  let urls, next, pageTitle = '';
  try {
    const j = await proxyGet({ action: 'page', url });
    const doc = new DOMParser().parseFromString(j.html, 'text/html');
    urls = extractImages(doc, j.html, url);
    next = findNext(doc, url);
    pageTitle = (doc.title || '').trim();
  } catch (e) {
    toast('เปิดไม่ได้: ' + e.message, 7000);
    return;
  }
  if (!urls.length) { toast('ไม่เจอภาพการ์ตูนในหน้านี้ (เว็บนี้อาจโหลดภาพด้วยสคริปต์) ลองแคปหน้าจอแล้วเลือกภาพแทน', 7000); return; }
  const pages = urls.map((u, i) => ({ i, name: u, src: u, status: 'load' }));
  newChapter(pages, url, next);
  addHistory(url, pageTitle);
  toast('เจอ ' + urls.length + ' ภาพ กำลังโหลด…');
  const gen = S.gen;
  let idx = 0;
  const worker = async () => {
    while (idx < pages.length && gen === S.gen) {
      const p = pages[idx++];
      try {
        const j = await proxyGet({ action: 'img', url: p.src, ref: url });
        const blob = await (await fetch('data:' + (j.mime || 'image/jpeg') + ';base64,' + j.b64)).blob();
        const bmp = await createImageBitmap(blob);
        const small = bmp.width < 300 || bmp.height < 200;
        bmp.close();
        if (gen !== S.gen) return;
        if (small) {        // ภาพเล็ก (ไอคอน/โฆษณา) ไม่ใช่หน้าการ์ตูน
          p.status = 'skip';
          if (p.el) p.el.remove();
          continue;
        }
        Object.assign(p, { blob, url: URL.createObjectURL(blob), status: 'idle' });
        showPage(p);
        setBadge(p);
        if ($('autoGo').checked && aiReady()) enqueue(p);
      } catch (e) {
        p.status = 'err';
        p.err = 'โหลดภาพไม่ได้';
        setBadge(p);
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  if (gen !== S.gen) return;
  S.pages = S.pages.filter((p) => p.status !== 'skip');
  S.pages.forEach((p, i) => { p.i = i; });
  updateInfo();
  if ($('autoGo').checked && !aiReady()) toast('โหลดภาพครบแล้ว ใส่คีย์ AI (⚙) แล้วกด ⚡ เพื่อแปล', 6000);
}

// ====================================================================== บันทึกภาพ
async function saveAll() {
  const done = S.pages.filter((p) => p.outBlob);
  if (!done.length) { toast('ยังไม่มีภาพที่แปลเสร็จ'); return; }
  const name = ($('title').value.trim() || 'MangaThai').replace(/[^\p{L}\p{N} _-]/gu, '');
  const files = done.map((p) => new File([p.outBlob], name + ' ' + String(p.i + 1).padStart(3, '0') + '.jpg', { type: 'image/jpeg' }));
  if (navigator.canShare && navigator.canShare({ files })) {
    try { await navigator.share({ files, title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  for (const f of files) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(f);
    a.download = f.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    await sleep(350);
  }
}

// ====================================================================== หน้าตั้งค่า
let editing = null;
function openSettings() {
  const prov = {};
  PROVIDERS.forEach((p) => { prov[p.id] = { key: ls.get('key:' + p.id, ''), model: ls.get('model:' + p.id, ''), base: ls.get('base:' + p.id, '') }; });
  editing = { prov, cur: ls.get('provider', 'gemini') };
  $('sAiOn').checked = ls.get('aiOn', true);
  $('sFail').checked = ls.get('failover', true);
  $('sProv').value = editing.cur;
  showProv();
  $('sStyle').value = ls.get('style', 'natural');
  const g = curGenre();
  $('sRulesLbl').textContent = 'กฎคำของแนว: ' + genre(g).name + ' (ใช้เมื่อเปิด 🔒 บังคับสำนวน)';
  $('sBanned').value = bannedFor(g);
  $('sReplace').value = replaceFor(g);
  $('sCustom').value = ls.get('customGuide', '');
  const sk = seriesKey();
  $('sSeriesLbl').textContent = 'เรื่องนี้: ' + sk.replace(/^title:/, '');
  $('sGloss').value = ls.get('gloss:' + sk, '');
  $('sNotes').value = ls.get('notes:' + sk, '');
  $('sProxy').value = ls.get('proxy', '');
  $('sProxyKey').value = ls.get('proxyKey', '');
  $('dlg').showModal();
}
function stashProv() {
  editing.prov[editing.cur] = { key: $('sKey').value.trim(), model: $('sModel').value.trim(), base: $('sBase').value.trim() };
}
function showProv() {
  const p = provider(editing.cur), v = editing.prov[editing.cur];
  $('sKeyLbl').textContent = 'คีย์ API ของ ' + p.name + (p.id === 'custom' ? ' (บางค่ายไม่ต้องใช้)' : '');
  $('sKey').value = v.key;
  $('sModel').value = v.model;
  $('sModel').placeholder = 'ว่างไว้ = ' + (p.model || 'ต้องใส่เอง');
  $('sBase').value = v.base;
  $('sBaseBox').classList.toggle('hidden', p.id !== 'custom');
  $('sKeyLink').classList.toggle('hidden', !p.keyUrl);
  $('sKeyLink').href = p.keyUrl || '#';
  $('sKeyLink').textContent = 'เปิดหน้ารับคีย์ ' + p.name;
}
function saveSettings() {
  stashProv();
  ls.set('aiOn', $('sAiOn').checked);
  ls.set('failover', $('sFail').checked);
  ls.set('provider', editing.cur);
  for (const [id, v] of Object.entries(editing.prov)) {
    ls.set('key:' + id, v.key); ls.set('model:' + id, v.model); ls.set('base:' + id, v.base);
  }
  ls.set('style', $('sStyle').value);
  const g = curGenre();
  ls.set('banned:' + g, $('sBanned').value.trim());
  ls.set('replace:' + g, $('sReplace').value.trim());
  ls.set('customGuide', $('sCustom').value.trim());
  const sk = seriesKey();
  if ($('sGloss').value !== ls.get('gloss:' + sk, '') || $('sNotes').value !== ls.get('notes:' + sk, '')) ls.set('seriesAt:' + sk, Date.now());
  ls.set('gloss:' + sk, $('sGloss').value);
  ls.set('notes:' + sk, $('sNotes').value);
  ls.set('proxy', $('sProxy').value.trim());
  ls.set('proxyKey', $('sProxyKey').value.trim());
  S.paused = {};
  $('dlg').close();
  toast(aiReady() ? 'บันทึกแล้ว ใช้ ' + provider(editing.cur).name : 'บันทึกแล้ว (ยังไม่มีคีย์ AI)');
}

// ====================================================================== ซิงก์กับชีท (ผ่าน Apps Script ตัวเดียวกับตัวกลาง)
async function syncNow(manual) {
  const base = ls.get('proxy', '').trim();
  if (!base) { if (manual) toast('ใส่ลิงก์ตัวกลาง (Apps Script) ก่อน'); return; }
  if (!manual && Date.now() - ls.get('syncAt', 0) < 120000) return;
  ls.set('syncAt', Date.now());
  const series = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    const m = k && k.match(/^mtt:(gloss|notes):(.+)$/);
    if (m) series[m[2]] = { gloss: ls.get('gloss:' + m[2], ''), notes: ls.get('notes:' + m[2], ''), at: ls.get('seriesAt:' + m[2], 0) };
  }
  const body = { action: 'sync', key: ls.get('proxyKey', '').trim(), data: { history: ls.get('history', []), series } };
  try {
    const r = await fetch(base, { method: 'POST', body: JSON.stringify(body) });   // text/plain: ไม่ต้องขออนุญาตข้ามเว็บก่อน
    let j;
    try { j = await r.json(); } catch (e) { throw new Error('ตัวกลางยังไม่รองรับการซิงก์ (วางโค้ด Code.gs ใหม่แล้วทำให้ใช้งานได้อีกครั้ง)'); }
    if (!j.ok) throw new Error(j.error || 'ซิงก์ไม่สำเร็จ');
    let got = 0;
    for (const [sk, v] of Object.entries(j.data.series || {})) {
      if (!v) continue;
      const local = ls.get('seriesAt:' + sk, -1);
      if ((v.at || 0) > local || local === -1) {
        ls.set('gloss:' + sk, v.gloss || ''); ls.set('notes:' + sk, v.notes || ''); ls.set('seriesAt:' + sk, v.at || 0);
        got++;
      }
    }
    if (Array.isArray(j.data.history)) ls.set('history', j.data.history);
    showHistory();
    if (manual) toast(got ? 'ซิงก์แล้ว ได้ข้อมูลใหม่ ' + got + ' เรื่อง' : 'ซิงก์แล้ว');
  } catch (e) {
    if (manual) toast('ซิงก์ไม่ได้: ' + e.message, 6000);
  }
}

// รายการ "อ่านต่อ" (มาจากแอป Android ผ่านการซิงก์ หรือตอนที่เปิดจากลิงก์ในเว็บแอป)
function showHistory() {
  const h = ls.get('history', []).filter((x) => x && /^https?:/.test(x.u || ''));
  $('histCard').classList.toggle('hidden', !h.length);
  const box = $('histList');
  box.innerHTML = '';
  h.slice(0, 10).forEach((x) => {
    const d = document.createElement('div');
    d.className = 'hist';
    const b = document.createElement('b'); b.textContent = x.t || x.k;
    const s = document.createElement('small');
    const m = Math.round((Date.now() - (x.at || 0)) / 60000);
    s.textContent = m < 60 ? m + ' นาทีที่แล้ว' : m < 1440 ? Math.round(m / 60) + ' ชม.ที่แล้ว' : Math.round(m / 1440) + ' วันที่แล้ว';
    d.append(b, s);
    d.onclick = () => openLink(x.u);
    box.appendChild(d);
  });
}
function addHistory(url, title) {
  const k = seriesKeyFromUrl(url);
  const h = ls.get('history', []).filter((x) => x && x.k !== k);
  h.unshift({ k, u: url, t: title || k, at: Date.now() });
  ls.set('history', h.slice(0, 20));
  showHistory();
}

// ====================================================================== เริ่มต้น
function init() {
  GENRES.forEach((g) => $('genre').add(new Option(g.name, g.code)));
  PROVIDERS.forEach((p) => $('sProv').add(new Option(p.name, p.id)));
  STYLES.forEach((s) => $('sStyle').add(new Option(s[1], s[0])));
  $('genre').value = curGenre();
  $('strict').checked = ls.get('strict', false);
  $('mode').value = ls.get('mode', 'v');
  $('autoGo').checked = ls.get('autoGo', true);
  $('title').value = ls.get('title', '');

  $('genre').onchange = () => {
    ls.set('genre', $('genre').value);
    const g = genre($('genre').value);
    if (g.code === 'custom' && !ls.get('customGuide', '')) { toast('เขียนอธิบายสำนวนที่อยากได้ในหน้าตั้งค่า'); openSettings(); }
    else if (S.pages.some((p) => p.status === 'ok')) toast('มีผลกับภาพที่แปลต่อจากนี้ กด ⚡ เพื่อแปลใหม่ทั้งตอน');
  };
  $('strict').onchange = () => {
    ls.set('strict', $('strict').checked);
    const g = genre(curGenre());
    if ($('strict').checked && !g.banned && g.code !== 'custom') toast('แนวนี้ไม่มีคำต้องห้ามตั้งต้น ตั้งเพิ่มได้ใน ⚙', 5000);
  };
  $('mode').onchange = () => { ls.set('mode', $('mode').value); $('pages').className = $('mode').value; };
  $('autoGo').onchange = () => ls.set('autoGo', $('autoGo').checked);
  $('title').onchange = () => ls.set('title', $('title').value.trim());

  $('btnOpen').onclick = () => openLink($('url').value);
  $('url').addEventListener('keydown', (e) => { if (e.key === 'Enter') openLink($('url').value); });
  $('btnPick').onclick = () => $('file').click();
  $('file').onchange = () => {
    const fs = Array.from($('file').files || []);
    if (fs.length) loadBlobs(fs.map((f) => ({ name: f.name, blob: f })));
    $('file').value = '';
  };
  $('btnSettings').onclick = openSettings;
  $('btnSet2').onclick = openSettings;
  $('btnBack').onclick = () => history.back();
  $('btnAll').onclick = () => translateAll(false);
  $('btnOrig').onclick = () => {
    S.showOrig = !S.showOrig;
    $('btnOrig').textContent = S.showOrig ? '🇹🇭 คำแปล' : '👁 ต้นฉบับ';
    S.pages.forEach(showPage);
  };
  $('btnSave').onclick = saveAll;

  $('sProv').onchange = () => { stashProv(); editing.cur = $('sProv').value; showProv(); };
  $('sCancel').onclick = () => $('dlg').close();
  $('sSave').onclick = saveSettings;
  $('sSync').onclick = () => { saveSettings(); syncNow(true); };
  $('sReset').onclick = () => { const g = genre(curGenre()); $('sBanned').value = g.banned; $('sReplace').value = g.replace; };

  // ลิงก์ดาวน์โหลดแอป Android (ใช้ได้เมื่อเปิดจาก GitHub Pages)
  const m = location.hostname.match(/^([^.]+)\.github\.io$/i);
  const repo = location.pathname.split('/').filter(Boolean)[0];
  // ลิงก์ตรงไปที่ไฟล์ APK รุ่นล่าสุด: กดแล้วดาวน์โหลดเลย (ซ่อนบน iPhone เพราะใช้ไม่ได้)
  const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  if (m && repo && !isIos) $('apkLink').href = 'https://github.com/' + m[1] + '/' + repo + '/releases/latest/download/MangaThai.apk';
  else $('apkLink').classList.add('hidden');
  $('apkLink').addEventListener('click', () => {
    toast('กำลังดาวน์โหลด… โหลดเสร็จแล้วแตะไฟล์ MangaThai.apk เพื่อติดตั้ง (ครั้งแรกต้องกดอนุญาตให้ติดตั้งจากแหล่งนี้)', 9000);
  });

  // ปุ่มติดตั้งเว็บแอป
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });
  $('btnInstall').onclick = async () => {
    if (installEvt) { installEvt.prompt(); installEvt = null; return; }
    if (window.matchMedia('(display-mode: standalone)').matches) { toast('ติดตั้งแล้ว เปิดจากไอคอน MangaThai ได้เลย'); return; }
    toast('กดเมนู ⋮ ของ Chrome แล้วเลือก "ติดตั้งแอป" หรือ "เพิ่มลงในหน้าจอหลัก"', 6000);
  };

  // เปิดครั้งแรก: ขอคีย์ Gemini
  $('wLater').onclick = () => { ls.set('keyAsked', true); $('welcome').close(); };
  $('wSave').onclick = () => {
    const k = $('wKey').value.trim();
    if (k.length < 20) { toast('คีย์สั้นเกินไป ลองคัดลอกใหม่อีกครั้ง'); return; }
    ls.set('key:gemini', k); ls.set('provider', 'gemini'); ls.set('aiOn', true); ls.set('keyAsked', true);
    S.paused = {};
    $('welcome').close();
    toast('บันทึกคีย์แล้ว เลือกภาพการ์ตูนเพื่อเริ่มแปลได้เลย');
  };
  if (!aiReady() && !ls.get('keyAsked', false)) $('welcome').showModal();

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  showHistory();
  setTimeout(() => syncNow(false), 1500);
  receiveShared();
}

// รับภาพ/ลิงก์ที่แชร์มาจากแอปอื่น
async function receiveShared() {
  const q = new URLSearchParams(location.search);
  if (q.get('url')) { history.replaceState(null, '', location.pathname); openLink(q.get('url')); return; }
  if (!q.has('shared') || !('caches' in window)) return;
  history.replaceState(null, '', location.pathname);
  try {
    const c = await caches.open('mtt-share');
    const mr = await c.match('./share/meta');
    if (!mr) return;
    const meta = await mr.json();
    const list = [];
    for (let i = 0; i < meta.n; i++) {
      const r = await c.match('./share/' + i);
      if (r) list.push({ name: decodeURIComponent(r.headers.get('X-Name') || ('ภาพ ' + (i + 1))), blob: await r.blob() });
    }
    for (const k of await c.keys()) await c.delete(k);
    if (list.length) { loadBlobs(list); return; }
    const link = ((meta.url || '') + ' ' + (meta.text || '')).match(/https?:\/\/\S+/);
    if (link) openLink(link[0]);
  } catch (e) { toast('รับของที่แชร์มาไม่ได้'); }
}

init();
