# KET 6 Master Studio — Bộ Ôn Thi Cambridge English: Key 6 (Test 1 & Test 2 + AI Speaking)

Ứng dụng web ôn thi trọn bộ **Cambridge English: KEY 6 (Level A2 — Test 1 & Test 2 + Speaking)** chuẩn xác 100% theo Answer Key & Audio CD chính thức của Cambridge, kèm trợ lý **AI Speaking Examiner** & **Gia sư Hỏi AI bằng giọng nói tiếng Việt**:

- **Paper 1 — Reading & Writing (Parts 1–9, Q1–56)** cho cả Test 1 và Test 2, giải thích & mẹo nhớ xổ ra khi bấm.
- **Paper 2 — Listening (Parts 1–5, Q1–25)** tích hợp trình phát audio MP3 gốc (`0.75x–1.25x`, tua `±5s`, ảnh minh họa gốc Part 1 & Transcript tô vàng đáp án).
- **Nút "Hỏi AI" bằng giọng nói tiếng Việt ngay từng câu ôn luyện**: Nói tiếng Việt bình thường (Web Speech `vi-VN`) hoặc bấm câu gợi ý nhanh → AI giải thích đúng theo đáp án chuẩn Cambridge và **tự động đọc lại bằng giọng nói tiếng Việt** (kèm badge báo rõ nguồn giọng ElevenLabs / Local VI và model AI).
- **Paper 3 — Phòng thi Speaking AI (9Router + Tự dự phòng Gemini 2.5 Flash)**:
  - Đủ 20 câu Part 1 (5 Topics) + 8 cặp thẻ HD Part 2 (`1A–4D` / 40 Q&A mẫu).
  - Chấm điểm thân thiện chuẩn **sinh viên cơ bản A2**, phát âm ưu tiên **ElevenLabs Flash v2.5** (tự động cache + xoay Key #2 + tự chuyển **Local Browser TTS** khi hết hạn mức, có icon/badge rõ ràng để Dev theo dõi).
- **Đề gốc PDF chú thích kiểu sinh viên (Zoom & Pan)**: 38 trang đề gốc sắc nét có đáp án viết tay, khoanh tròn, highlight bằng chứng và lề ghi chú tách biệt.
- **Bảng đối chiếu 39 ảnh chụp**: Phân loại 6 câu sai, 4 cảnh báo chính tả, 34 câu bỏ trống và 117 câu khớp chuẩn.
- **Ôn cấp tốc**: 32 Flashcards lật thẻ + 6 sổ tay mẹo làm bài nhanh.

## Chạy trên máy cá nhân (Local)

```bash
cp .env.example .env.local
# Điền key 9Router / Gemini / ElevenLabs vào .env.local
npm install
npm run dev
```

Khi chạy local (`npm run dev` hoặc `npm run preview`), Vite tự proxy `/9router-proxy` tới `9Router` để không vướng CORS.

## Sử dụng trên GitHub Pages

- Truy cập trực tiếp link GitHub Pages của repo: `https://kuncode1311-cloud.github.io/ket6-studio/`
- Vì lý do bảo mật (tránh lộ/thu hồi API key trên repo công khai), các key cá nhân **không được commit vào mã nguồn**.
- Trên GitHub Pages, bấm nút **API** ở góc trên bên phải → chọn **Dán nhanh `.env`** (hoặc nhập từng key Gemini / ElevenLabs) → **Lưu cấu hình** (chỉ lưu riêng trên trình duyệt của bạn trong `localStorage`).
- Khi chạy trên trang tĩnh GitHub Pages, AI tự động xoay vòng **Gemini 2.5 Flash Lite / Flash** (hỗ trợ CORS đầy đủ) và giọng đọc tự động chuyển **ElevenLabs HD → Local Browser TTS** khi hết hạn mức.
