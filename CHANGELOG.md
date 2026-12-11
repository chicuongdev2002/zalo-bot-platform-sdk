# Changelog

## 0.1.1

- Bổ sung từ khóa tìm kiếm trên npm để người dùng dễ tìm thấy package hơn.

## 0.1.0

Bản đầu tiên, viết theo [tài liệu Zalo Bot Platform](https://bot.zaloplatforms.com/docs/) tháng 12/2026.

- Đủ 12 phương thức của API và 7 loại tin nhắn.
- `bot.start()`: polling khi chạy thử, webhook khi có `ZALO_WEBHOOK_URL`.
- Gắn vào Express, Fastify, `node:http`, Next.js, Hono.
- Gửi ảnh, voice, file bằng URL, từ ổ đĩa hoặc từ bộ nhớ.
- Tự chia tin dài, bỏ tin trùng, kiểm tra secret, thử lại an toàn, tắt êm.
