// MangaThai: ข้อมูลตั้งต้น (แนวเรื่อง ค่าย AI สไตล์ คำสั่งระบบ) ใช้ชุดเดียวกับแอป Android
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


// ---------------------------------------------------------------- เพิ่มใหม่
// ตรวจค่ายจากรูปแบบคีย์ (ใช้ในหน้าจัดการคีย์ AI หลายอัน)
function detectProvider(key) {
  key = (key || '').trim();
  if (/^AIza/.test(key)) return 'gemini';
  if (/^sk-ant-/.test(key)) return 'claude';
  if (/^sk-or-/.test(key)) return 'openrouter';
  if (/^xai-/.test(key)) return 'xai';
  if (/^gsk_/.test(key)) return 'groq';
  if (/^sk-[0-9a-f]{32}$/.test(key)) return 'deepseek';   // คีย์ DeepSeek = sk- ตามด้วย hex 32 ตัว (แยกจาก OpenAI)
  if (/^sk-/.test(key)) return 'openai';
  return '';
}

// ฟอนต์คำแปล (โหลดจาก Google Fonts ถ้าออฟไลน์จะใช้ฟอนต์ระบบแทน)
const FONTS = [
  ['noto', 'มาตรฐาน (Noto Sans Thai)', "'Noto Sans Thai'", 700],
  ['itim', 'การ์ตูน (Itim)', "'Itim'", 400],
  ['mali', 'ลายมือ (Mali)', "'Mali'", 600],
  ['sarabun', 'อ่านง่าย (Sarabun)', "'Sarabun'", 700],
  ['kanit', 'โมเดิร์นหนา (Kanit)', "'Kanit'", 500],
  ['mitr', 'นุ่ม (Mitr)', "'Mitr'", 500],
  ['charm', 'ลายมือจีน (Charmonman)', "'Charmonman'", 700]
];
const FONT_FALLBACK = ", 'Noto Sans Thai', 'Sarabun', 'Leelawadee UI', sans-serif";

// สถานะหนังสือในคลัง (ชุดเดียวกับแอป Android)
const LIB_STATUS = [['reading', 'กำลังอ่าน'], ['fav', 'รายการโปรด'], ['hold', 'พักไว้'], ['done', 'อ่านจบแล้ว']];
