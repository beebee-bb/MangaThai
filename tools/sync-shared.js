#!/usr/bin/env node
/* คัดลอกไฟล์ใน shared/ ไปไว้ใน docs/ และ extension/ (GitHub Pages กับส่วนขยายต้องมีไฟล์อยู่ในโฟลเดอร์ของตัวเอง)
 * ใช้: node tools/sync-shared.js          คัดลอก
 *      node tools/sync-shared.js --check  ตรวจว่าสำเนาตรงกับต้นฉบับ (ไม่ตรง = ออกด้วยรหัส 1) ใช้ใน CI */
'use strict';
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), src = path.join(root, 'shared');
const targets = ['docs', 'extension'];
const check = process.argv.includes('--check');
let bad = 0;
for (const f of fs.readdirSync(src).filter((x) => x.endsWith('.js'))) {
  const want = fs.readFileSync(path.join(src, f));
  for (const t of targets) {
    const dst = path.join(root, t, f);
    const have = fs.existsSync(dst) ? fs.readFileSync(dst) : null;
    const same = have && Buffer.compare(have, want) === 0;
    if (check) { if (!same) { console.error('ไม่ตรงกับต้นฉบับ: ' + t + '/' + f + ' (รัน node tools/sync-shared.js)'); bad++; } }
    else if (!same) { fs.writeFileSync(dst, want); console.log('คัดลอก shared/' + f + ' -> ' + t + '/' + f); }
  }
}
if (check) { console.log(bad ? 'ไม่ตรงกัน ' + bad + ' ไฟล์' : 'ตรงกันทั้งหมด'); process.exit(bad ? 1 : 0); }
