/** Every text a person can read, in Vietnamese. Change the wording or the language here. */

import type { WebhookOutcome } from '../types';

/** What to do about each Zalo error code. */
export const API_HINTS: Readonly<Record<number, string>> = {
	400: 'Thiếu tham số hoặc tham số không hợp lệ.',
	401: 'Bot token sai hoặc đã bị đặt lại. Lấy token mới trong Zalo Bot Creator.',
	403: 'Zalo đang lỗi hệ thống, thử lại sau.',
	404: 'Sai tên API hoặc sai token.',
	408: 'Không có sự kiện mới trong thời gian chờ.',
	410: 'chat_id không hợp lệ. Dùng message.chat.id của tin nhận được.',
	422: 'Bot không được phép nhắn cho chat_id này. Người dùng cần nhắn cho bot trước.',
	423: 'Nội dung có từ ngữ nhạy cảm hoặc bị cấm.',
	424: 'Ảnh không hợp lệ. Chỉ nhận JPEG, PNG, WebP; tối đa 2 MB khi gửi bằng URL, 10 MB khi tải lên.',
	425: 'Mã sticker không hợp lệ. Lấy mã tại https://stickers.zaloapp.com/.',
	426: 'Đã hết lượt gọi testWebhook trong ngày.',
	428: 'File âm thanh không hợp lệ. Chỉ nhận .aac, tối đa 16 MB.',
	429: 'Bot đã hết hạn mức tin nhắn trong tháng.',
	431: 'file_url không hợp lệ. Cần link HTTPS công khai, trỏ thẳng tới file.',
	432: 'Định dạng file không được hỗ trợ.',
	433: 'File quá lớn: tối đa 20 MB khi gửi bằng URL, 50 MB khi tải lên.',
	503: 'Zalo đang bảo trì, thử lại sau.',
};

/** How to fix each webhook test result. */
export const WEBHOOK_HINTS: Readonly<Partial<Record<WebhookOutcome, string>>> = {
	'webhook.http.403': 'WAF/CDN đang chặn. Với Cloudflare, tắt Browser Integrity Check và bỏ qua managed rules cho đường dẫn webhook.',
	'webhook.http.404': 'Sai đường dẫn, hoặc reverse proxy chưa trỏ tới server này.',
	'webhook.http.5xx': 'Server hoặc reverse proxy trả lỗi 5xx.',
	'webhook.http.other': 'URL đang chuyển hướng. Zalo không đi theo redirect, hãy đăng ký URL cuối cùng.',
	'webhook.err.tls': 'Chứng chỉ HTTPS hết hạn hoặc thiếu chứng chỉ trung gian.',
	'webhook.err.unreachable': 'Zalo không kết nối được. Kiểm tra DNS, firewall và cổng của server.',
};

export const MESSAGES = {
	config: {
		missingToken: 'Thiếu bot token. Đặt biến môi trường ZALO_BOT_TOKEN hoặc truyền new ZaloBot(token).',
		badToken: 'Bot token sai định dạng, đúng là "12345689:abc-xyz".',
		badBaseUrl: 'baseUrl không phải URL hợp lệ.',
		badWebhookUrl: 'ZALO_WEBHOOK_URL không phải URL hợp lệ.',
		badSecret: (min: number, max: number) => `Webhook secret phải dài từ ${min} đến ${max} ký tự.`,
	},
	api: {
		unknown: 'Lỗi không rõ',
		error: (method: string, description: string, code: number, hint?: string) =>
			`${method}: ${description} (mã ${code})${hint ? `. ${hint}` : ''}`,
		timeout: 'quá thời gian chờ Zalo trả lời',
		connect: (code: string) => `không kết nối được tới Zalo (${code})`,
		network: (code?: string) => `mất kết nối với Zalo${code ? ` (${code})` : ''}`,
		notJson: (status?: number) => `Zalo trả về nội dung không phải JSON (HTTP ${status})`,
	},
	send: {
		emptyText: 'Nội dung tin nhắn đang rỗng.',
		longCaption: (max: number) => `Chú thích dài quá ${max} ký tự.`,
		badId: (label: string) => `${label} phải là chuỗi và không được rỗng.`,
		chatId: 'chatId',
		stickerId: 'Mã sticker',
	},
	file: {
		label: { photo: 'Ảnh', voice: 'Voice', file: 'File', webhook: 'Webhook' },
		bareString: (label: string) => `${label}: truyền { url }, { path } hoặc { data }, không truyền chuỗi trực tiếp.`,
		noSource: (label: string) => `${label}: cần { url }, { path } hoặc { data } (Buffer, Uint8Array hay Blob).`,
		badUrl: (label: string) => `${label}: URL phải là link HTTPS công khai.`,
		notFound: (label: string, path: string) => `${label}: không tìm thấy file "${path}".`,
		badExtension: (label: string, name: string, allowed: readonly string[]) =>
			`${label}: "${name}" có đuôi không được hỗ trợ. Zalo nhận: ${allowed.join(' ')}`,
		longName: (label: string, max: number) => `${label}: tên file dài quá ${max} ký tự.`,
		empty: (label: string) => `${label}: nội dung rỗng.`,
		tooBig: (label: string, mb: string, maxMb: number) => `${label}: nặng ${mb} MB, tối đa ${maxMb} MB.`,
		notAnImage: 'Ảnh: dữ liệu không phải JPEG, PNG hay WebP.',
		needsName: 'File: gửi bằng { data } thì cần tên file, ví dụ { data, name: "bao-cao.pdf" }.',
	},
	download: {
		nothing: 'Tin nhắn này không có ảnh, voice hay file để tải.',
		tooBig: (maxBytes: number) => `File tải về nặng hơn giới hạn ${maxBytes} byte.`,
		failed: 'không tải được file từ Zalo',
		expired: (status: number) => `không tải được file, link có thể đã hết hạn (HTTP ${status})`,
	},
	handler: {
		badEvent: (event: string, allowed: readonly string[]) => `Không có sự kiện "${event}". Dùng: ${allowed.join(', ')}.`,
		badCommand: 'Tên lệnh không được rỗng hay chứa khoảng trắng.',
		tooSlow: (ms: number) => `Handler chạy quá ${ms} ms, bot chuyển sang tin tiếp theo của cuộc trò chuyện này.`,
	},
	bot: {
		alreadyRunning: 'Bot đang chạy rồi.',
		alreadyPolling: 'Polling đang chạy rồi.',
		hasWebhook: (url: string) =>
			`Bot này đang có webhook (${url}) nên không chạy polling được. ` +
			'Nếu không còn dùng webhook đó, gọi bot.deleteWebhook() hoặc truyền { takeOver: true }. Nếu còn, hãy tạo bot khác để chạy thử.',
		running: (name: string, webhookUrl?: string) => `${name} đang chạy (${webhookUrl ? `webhook ${webhookUrl}` : 'polling'})`,
		stopping: (signal: string) => `Nhận ${signal}, đang dừng…`,
		portInUse: (port: number) => `Không mở được cổng ${port}: cổng đang được dùng, đổi biến PORT.`,
		portFailed: (port: number, reason: string) => `Không mở được cổng ${port}: ${reason}.`,
		webhookUnreachable: (outcome: string, hint: string) =>
			`Zalo chưa gọi được webhook (${outcome}). ${hint} Sửa xong gọi bot.testWebhook() để kiểm tra lại.`,
	},
} as const;
