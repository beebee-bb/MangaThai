#!/usr/bin/env bash
# ช่วยย้ายกุญแจเซ็นแอปไปเก็บใน GitHub Secrets (รันในเครื่องของคุณ ไม่ใช่ในแชต)
# ต้องมี: git, gh (GitHub CLI, ล็อกอินแล้ว `gh auth login`), และไฟล์กุญแจ .jks
# ใช้: tools/set-signing-secrets.sh ไฟล์กุญแจ.jks ชื่อบัญชี/ชื่อ-repo
#   เช่น tools/set-signing-secrets.sh app/mangathai-release.jks beebee-bb/MangaThai
set -euo pipefail
JKS="${1:?ใส่ path ไฟล์ .jks}"; REPO="${2:?ใส่ ชื่อบัญชี/ชื่อ-repo}"
read -rsp "รหัสผ่านกุญแจ (store password): " SP; echo
read -rp  "ชื่อ alias (Enter = mangathai): " AL; AL="${AL:-mangathai}"
read -rsp "รหัสผ่าน key (Enter = เหมือน store password): " KP; echo; KP="${KP:-$SP}"
base64 -w0 "$JKS" 2>/dev/null | gh secret set MT_KEYSTORE_BASE64 -R "$REPO" || { base64 "$JKS" | tr -d '\n' | gh secret set MT_KEYSTORE_BASE64 -R "$REPO"; }
printf %s "$SP" | gh secret set MT_STORE_PASSWORD -R "$REPO"
printf %s "$AL" | gh secret set MT_KEY_ALIAS -R "$REPO"
printf %s "$KP" | gh secret set MT_KEY_PASSWORD -R "$REPO"
echo "ตั้ง Secrets ครบแล้ว ขั้นต่อไป: ลบไฟล์ .jks ออกจาก repo → git rm --cached $JKS && echo '*.jks' >> .gitignore && git commit"
echo "หมายเหตุ: กุญแจที่เคยอยู่ใน repo สาธารณะแล้ว ยังเปิดดูได้จากประวัติ git ทางที่ปลอดภัยจริงคือสร้างกุญแจใหม่ (ผู้ใช้เดิมต้องติดตั้งใหม่ครั้งเดียว)"
