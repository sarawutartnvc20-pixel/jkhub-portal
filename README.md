# JKHub Cloud Gaming Portal

หน้าเว็บหลักและระบบคิวออนไลน์ 24 ชั่วโมงสำหรับ **JKHub Cloud Gaming** (Deploy บน Vercel ที่ `https://jkhub.duckdns.org`)

## โครงสร้าง 2 ซับโดเมน
- **`https://jkhub.duckdns.org`** — หน้าเว็บหลักและระบบคิว (Vercel, ออนไลน์ 24 ชม.)
- **`https://play-jkhub.duckdns.org`** — เครื่อง PC โฮสต์สตรีมเกม (Caddy + Moonlight-Web)

## Environment Variables (ตัวแปรเสริมใน Vercel)
ดูตัวอย่างได้ใน `.env.example`:
- `NEXT_PUBLIC_STREAM_URL` (ค่าเริ่มต้น: `https://play-jkhub.duckdns.org`)
- `NEXT_PUBLIC_JOYKEYHUB_URL` (ค่าเริ่มต้น: `https://play-jkhub.duckdns.org/downloads/JoyKeyHub.exe`)
- `NEXT_PUBLIC_WAKE_WEBHOOK_URL` (ไม่บังคับ — สามารถตั้งค่าผ่านหน้าเว็บได้เช่นกัน)

## รันทดสอบบนเครื่อง
```bash
npm install
npm run dev
```
