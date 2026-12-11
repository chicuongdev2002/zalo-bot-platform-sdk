# zalo-bot-platform-sdk

SDK Node.js cho [Zalo Bot Platform](https://bot.zaloplatforms.com/docs/) chính thức. Viết bot Zalo bằng
code, cài xong chỉ cần bot token là chạy — **không phụ thuộc thư viện ngoài**, có sẵn kiểu TypeScript.

[![npm](https://img.shields.io/npm/v/zalo-bot-platform-sdk.svg)](https://www.npmjs.com/package/zalo-bot-platform-sdk)
[![node](https://img.shields.io/node/v/zalo-bot-platform-sdk.svg)](https://nodejs.org)
![license](https://img.shields.io/npm/l/zalo-bot-platform-sdk.svg)

> Dự án cộng đồng, không thuộc Zalo hay VNG.

## Tính năng

- Đủ **12 phương thức** của Zalo Bot API và **7 loại tin nhắn**.
- Nhận tin bằng **polling** (chạy thử) hoặc **webhook** (chạy thật) — đổi qua lại không cần sửa code.
- Gắn sẵn vào **Express, Fastify, Next.js, Hono** hoặc `node:http`.
- Gửi ảnh, voice, file bằng **URL, đường dẫn trên máy, hoặc Buffer**.
- Tự **chia tin dài** hơn 2000 ký tự, **bỏ tin trùng**, **kiểm tra secret**, **thử lại an toàn**, **tắt êm**.
- Lỗi báo bằng **tiếng Việt**, kèm gợi ý cách sửa.

## Mục lục

- [Cài đặt](#cài-đặt)
- [Bước 1 — Tạo bot và lấy token](#bước-1--tạo-bot-và-lấy-token)
- [Bước 2 — Chạy bot đầu tiên (polling)](#bước-2--chạy-bot-đầu-tiên-polling)
- [Bước 3 — Chạy thật với webhook](#bước-3--chạy-thật-với-webhook)
- [Thêm bot vào nhóm](#thêm-bot-vào-nhóm)
- [Nhận tin nhắn](#nhận-tin-nhắn)
- [Đối tượng `ctx`](#đối-tượng-ctx)
- [Gửi tin nhắn](#gửi-tin-nhắn)
- [Bắt lỗi](#bắt-lỗi)
- [Tùy chọn](#tùy-chọn)
- [Tác giả](#tác-giả)
- [Giấy phép](#giấy-phép)

## Cài đặt

Cần **Node.js 20.3 trở lên**.

```bash
npm install zalo-bot-platform-sdk
```

## Bước 1 — Tạo bot và lấy token

Theo [tài liệu Zalo](https://bot.zaloplatforms.com/docs/create-bot/):

1. Mở app **Zalo**, tìm Official Account **Zalo Bot Manager**.
2. Trong cửa sổ chat chọn **Tạo bot** để mở Mini app **Zalo Bot Creator**.
3. Nhập **tên bot** (bắt buộc bắt đầu bằng chữ `Bot`, ví dụ `Bot MyShop`) và thông tin cần thiết, rồi nhấn **Tạo Bot**.
4. Zalo gửi **Bot Token** cho bạn qua tin nhắn Zalo. Token có dạng `12345689:abc-xyz` và **không hết hạn** cho tới khi bạn tự đặt lại.

> ⚠️ Token là chìa khóa toàn quyền của bot. Đừng commit vào git hay dán ra nơi công khai. Lỡ lộ thì vào
> Zalo Bot Creator đặt lại token.

Đặt token vào biến môi trường `ZALO_BOT_TOKEN`. Cách gọn nhất là file `.env`:

```
ZALO_BOT_TOKEN=12345689:abc-xyz
```

SDK **không tự đọc** file `.env`. Dùng cờ có sẵn của Node để nạp:

```bash
node --env-file=.env bot.mjs
```

## Bước 2 — Chạy bot đầu tiên (polling)

Polling là cách Zalo hỗ trợ để **chạy thử trên máy, không cần tên miền**. Tạo file `bot.mjs`:

```js
import { ZaloBot } from 'zalo-bot-platform-sdk';

const bot = new ZaloBot(); // tự đọc ZALO_BOT_TOKEN

bot.command('start', (ctx) => ctx.reply('Xin chào! Gõ /help để xem hướng dẫn.'));
bot.on('text', (ctx) => ctx.reply(`Bạn vừa nói: ${ctx.text}`));

bot.start();
```

Chạy:

```bash
node --env-file=.env bot.mjs
```

Thấy dòng `... đang chạy (polling)` là xong. Mở Zalo nhắn cho bot để thử.

> Dùng CommonJS (file `.js` thường)? Đổi dòng đầu thành `const { ZaloBot } = require('zalo-bot-platform-sdk');`

## Bước 3 — Chạy thật với webhook

Khi lên server thật, Zalo khuyên dùng **webhook**: Zalo chủ động gọi vào server của bạn mỗi khi có tin,
không bỏ lỡ sự kiện. Webhook URL **phải là HTTPS công khai** — `localhost` và IP nội bộ bị từ chối.

### Cách đơn giản nhất: để SDK tự lo

Thêm hai biến môi trường, **không sửa code** so với bước 2:

```
ZALO_BOT_TOKEN=12345689:abc-xyz
ZALO_WEBHOOK_URL=https://ten-mien-cua-ban.com/zalo
PORT=3000
```

`bot.start()` sẽ tự mở server ở cổng `PORT`, tự đăng ký webhook với Zalo, và nhờ Zalo gọi thử. Nếu Zalo
gọi không tới, log ghi rõ lý do (`webhook.http.403`, `webhook.err.tls`…) và cách sửa. Việc còn lại của bạn
là trỏ tên miền HTTPS đó về cổng này (thường qua Nginx/Caddy hoặc một dịch vụ tunnel).

### Chạy thử webhook ở máy local

Máy local không có HTTPS công khai, nên dùng một dịch vụ tunnel như **ngrok** hoặc **Cloudflare Tunnel**
để lấy một URL công khai tạm thời, rồi đặt URL đó vào `ZALO_WEBHOOK_URL`:

```bash
ngrok http 3000
# ví dụ ngrok cho URL https://abcd-1234.ngrok-free.app
# → ZALO_WEBHOOK_URL=https://abcd-1234.ngrok-free.app/zalo
```

### Nếu bạn đã có sẵn server

Không cần `bot.start()`, chỉ gắn một route rồi tự đăng ký webhook một lần:

```js
// Express — chạy được dù đã dùng express.json() hay chưa
app.post('/zalo', bot.webhook());

// Fastify
fastify.post('/zalo', bot.webhook());

// Next.js (app router) — app/api/zalo/route.ts
export const POST = bot.webhookFetch();

// Hono
app.post('/zalo', (c) => handler(c.req.raw)); // const handler = bot.webhookFetch()
```

Đăng ký webhook (chạy một lần sau khi deploy):

```js
const { verification } = await bot.setWebhook('https://ten-mien-cua-ban.com/zalo');
console.log(verification?.ok ? 'OK' : verification?.outcome);
```

SDK tự kiểm tra header bí mật `X-Bot-Api-Secret-Token` của mọi request, nên không ai giả Zalo gọi vào được.
Secret mặc định sinh ra từ token, bạn không phải tự đặt.

> Handler chạy lâu (gọi AI) trên serverless (Next.js, Vercel) thì truyền `waitUntil`, xem
> [examples/nextjs-route.ts](examples/nextjs-route.ts).

## Thêm bot vào nhóm

Theo [hướng dẫn nhóm của Zalo](https://bot.zaloplatforms.com/docs/build-bot-interaction-with-group/)
(tính năng nhóm đang ở giai đoạn thử nghiệm):

1. Mở Mini app **Zalo Bot Creator**, chọn bot cần thêm để vào trang thông tin của bot.
2. Ở mục **"Mời Bot vào nhóm"**, nhấn chia sẻ hoặc gửi link đó vào nhóm chat muốn thêm bot.
3. Trong nhóm, **trưởng nhóm** nhấn vào link bot vừa gửi.
4. Popup hiện ra, nhấn **Xác nhận** để thêm bot vào nhóm.
5. Xong — bot vào nhóm và có thể nhận tin.

**Trong nhóm, Zalo chỉ gửi cho bot hai loại tin:**

- Tin **trả lời (reply/quote)** một tin nhắn mà bot đã gửi trước đó.
- Tin **nhắc tên bot**: người dùng gõ `@` rồi chọn tên bot.

Các tin khác trong nhóm bot **không** nhận được. Khi trả lời, luôn gửi về `ctx.chatId` (chính là
`chat.id`) để tin vào đúng nhóm — `ctx.reply(...)` đã tự làm điều này. Lệnh trong nhóm vẫn dùng được: gõ
`@Tên Bot /com` thì `bot.command('com', ...)` sẽ chạy.

## Nhận tin nhắn

| Đăng ký | Chạy khi |
|---|---|
| `bot.on('message', fn)` | Mọi tin nhắn |
| `bot.command('com', fn)` | Tin bắt đầu bằng `/com`; trong nhóm nhận cả `@Tên Bot /com`. Chữ sau lệnh nằm ở `ctx.args` |
| `bot.hears(/nợ (\d+)/i, fn)` | Nội dung khớp RegExp hoặc bằng chuỗi; kết quả ở `ctx.match` |
| `bot.on('text', fn)` | Tin chữ **không** khớp `command` hay `hears` nào |
| `bot.on('photo' \| 'sticker' \| 'voice' \| 'file' \| 'link', fn)` | Theo loại tin |
| `bot.on('unsupported', fn)` | Zalo ẩn nội dung (ví dụ người gửi là trẻ em) |
| `bot.onError((error, ctx) => {})` | Handler lỗi hoặc mất kết nối. Không đăng ký thì lỗi được ghi ra log |

Nhiều `command`/`hears` cùng khớp thì **chỉ cái đăng ký trước chạy**, nên bot không trả lời hai lần.

```js
bot
  .command('start', (ctx) => ctx.reply('Chào mừng!'))
  .command(['com', 'cơm'], (ctx) => ctx.reply(`Bạn hỏi: ${ctx.args.join(' ')}`))
  .hears(/cảm ơn/i, (ctx) => ctx.reply('Không có gì!'))
  .on('text', (ctx) => ctx.reply('Mình chưa hiểu, gõ /help nhé.'))
  .onError((err) => console.error(err));
```

## Đối tượng `ctx`

Mỗi handler nhận một `ctx` gồm dữ liệu tin nhắn và các hàm trả lời nhanh:

```js
ctx.text        // nội dung chữ ('' nếu không có)
ctx.chatId      // ID cuộc trò chuyện — trả lời vào đây
ctx.from.id     // ID người gửi
ctx.from.display_name
ctx.isGroup     // true nếu là nhóm
ctx.args        // mảng chữ sau lệnh (trong handler command)
ctx.match       // kết quả RegExp (trong handler hears)
ctx.message     // dữ liệu gốc Zalo gửi về

await ctx.reply('Chào bạn');
await ctx.reply('**Đậm**', { parseMode: 'markdown' });
await ctx.replyPhoto({ path: './qr.png' }, { caption: 'Quét để thanh toán' });
await ctx.replyFile({ url: 'https://.../bao-cao.pdf' });
await ctx.replySticker(stickerId);

// Giữ trạng thái "đang nhập…" trong lúc chờ (ví dụ gọi AI)
await ctx.withTyping(async () => ctx.reply(await hoiAI(ctx.text)));

// Tải ảnh/voice/file người dùng gửi (làm ngay, link Zalo hết hạn nhanh)
const { data, name, mimeType } = await ctx.download();
```

`ctx.reply...` luôn gửi về đúng cuộc trò chuyện, kể cả nhóm.

## Gửi tin nhắn

Dùng khi muốn gửi chủ động (thông báo), không qua `ctx`:

```js
await bot.sendMessage(chatId, 'Đơn hàng đã giao');
await bot.sendMessage(chatId, '**Đậm** {red}đỏ{/red}', { parseMode: 'markdown' }); // hoặc 'html'
await bot.sendMessage(chatId, 'Xin chào', { textStyles: [{ start: 0, len: 3, st: ['b', 'c_db342e'] }] });
await bot.sendPhoto(chatId, { url: 'https://…/a.jpg' }, { caption: 'Ảnh' });
await bot.sendVoice(chatId, { path: './chao.aac' });
await bot.sendFile(chatId, { data: buffer, name: 'bao-cao.pdf' }, { caption: 'Báo cáo' });
await bot.sendSticker(chatId, stickerId);
await bot.sendChatAction(chatId); // hiện "đang nhập…"
```

Nguồn file phải ghi rõ là `{ url }`, `{ path }` hay `{ data }` (Buffer, Uint8Array, Blob). **Chuỗi trần bị
từ chối**, để nội dung người dùng nhập không thể biến thành đường dẫn file trên server của bạn.

| | Định dạng | Gửi bằng URL | Tải file lên |
|---|---|---|---|
| Ảnh | JPEG, PNG, WebP | 2 MB | 10 MB |
| Voice | AAC | 16 MB | 16 MB |
| File | pdf, office, zip, ảnh, mp3, mp4… | 20 MB | 50 MB |

- Tin dài hơn 2000 ký tự được **tự chia** thành nhiều tin, mỗi tin tính vào hạn mức tháng của bot.
- Khi mất mạng, tin chỉ được gửi lại nếu **chắc chắn** Zalo chưa nhận; quá giờ chờ thì không gửi lại, để tránh tin trùng.

Lấy `chatId` để gửi thông báo: cho bot chạy rồi nhắn `/id` cho nó (trong nhóm thì `@Tên Bot /id`):

```js
bot.command('id', (ctx) => ctx.reply(`Chat ID: ${ctx.chatId}`));
```

Các phương thức còn lại của Zalo API: `getMe`, `getUpdates`, `setWebhook`, `testWebhook`, `deleteWebhook`, `getWebhookInfo`.

## Bắt lỗi

```js
import { ZaloApiError, ZaloInputError, ZaloNetworkError } from 'zalo-bot-platform-sdk';

try {
  await bot.sendMessage(chatId, text);
} catch (error) {
  if (error instanceof ZaloApiError) console.log(error.code, error.hint); // 429, 'Bot đã hết hạn mức…'
}
```

| Lỗi | Nghĩa |
|---|---|
| `ZaloApiError` | Zalo từ chối. Có `code`, `description`, `hint` (gợi ý tiếng Việt) |
| `ZaloNetworkError` | Không nhận được câu trả lời. `kind`: `connect`, `timeout`, `network`, `response` |
| `ZaloInputError` | Gọi sai (file quá nặng, text rỗng, token sai định dạng…) — chưa gửi gì cả |

Token **không bao giờ** xuất hiện trong lỗi hay log.

## Tùy chọn

Tất cả đều không bắt buộc.

```js
const bot = new ZaloBot(token, {
  logger: false,              // hoặc logger riêng có info, warn, error
  webhookSecret: '…',         // mặc định sinh từ token
  timeoutMs: 30000,
  handlerTimeoutMs: 300000,   // handler treo quá lâu thì nhường cho tin kế tiếp
  isDuplicate: async (id) => (await redis.set(`zalo:${id}`, 1, { NX: true, EX: 3600 })) === null,
});

await bot.start({ webhookUrl, port, takeOver, timeout }); // nhận tin
await bot.stop();                                          // dừng êm, đợi handler đang chạy
```

- **Chạy nhiều server cho một bot:** truyền `isDuplicate`, vì mặc định danh sách tin đã xử lý nằm trong bộ nhớ từng tiến trình.
- **"Bot này đang có webhook":** polling và webhook loại trừ nhau. Nếu không còn dùng webhook cũ, chạy `bot.start({ takeOver: true })`.
- **Mỗi bot chỉ có một webhook.** Dùng chung bot với n8n thì bên đăng ký sau giành webhook của bên trước — nên tạo bot riêng.

## Tác giả

**Nguyễn Chí Cường** — biệt danh **cuongcorex**
Liên hệ: [chicuong11042002@gmail.com](mailto:chicuong11042002@gmail.com)

Góp ý, báo lỗi hay yêu cầu tính năng, cứ gửi email cho mình.

## Giấy phép

[MIT](LICENSE) © Nguyễn Chí Cường (cuongcorex)
