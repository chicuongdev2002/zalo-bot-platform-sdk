import { createHash } from 'node:crypto';
import { API_CODE, MAX_TEXT, POLL_MARGIN_MS, POLL_SECONDS, SECRET_LENGTH, UPLOAD_TIMEOUT_MS } from '../config/constants';
import { MESSAGES } from '../config/messages';
import { ZaloApiError, ZaloInputError } from '../errors';
import { resolveFile } from '../media/resolve-file';
import { MEDIA_RULES, type MediaKind } from '../media/rules';
import type {
	BotInfo,
	CaptionOptions,
	ChatAction,
	ClientOptions,
	GetUpdatesOptions,
	InputFile,
	SendFileOptions,
	SendMessageOptions,
	SentFile,
	SentMessage,
	SentText,
	SetWebhookResult,
	WebhookInfo,
	WebhookOptions,
	WebhookTest,
	ZaloUpdate,
} from '../types';
import { shiftStyles, splitText } from '../utils/text';
import { checkHttpsUrl, checkId, checkSecret } from '../utils/validate';
import { HttpClient } from './http';

/** One method per method of the Zalo Bot API. Each returns Zalo's `result`. */
export class ZaloClient {
	// Private fields stay out of console.log(bot) and JSON.stringify(bot).
	readonly #http: HttpClient;
	readonly #webhookSecret: string;

	/** @param token Default: the ZALO_BOT_TOKEN environment variable. */
	constructor(token: string | undefined = process.env.ZALO_BOT_TOKEN, options: ClientOptions = {}) {
		const trimmed = token?.trim();
		if (!trimmed) throw new ZaloInputError(MESSAGES.config.missingToken);
		if (!/^[^\s:/?#]+:[^\s/?#]+$/.test(trimmed)) throw new ZaloInputError(MESSAGES.config.badToken);
		this.#http = new HttpClient(trimmed, options.baseUrl, options.timeoutMs);
		this.#webhookSecret = checkSecret(options.webhookSecret ?? deriveSecret(trimmed));
	}

	protected get webhookSecret(): string {
		return this.#webhookSecret;
	}

	// ---- bot ----

	/** Checks the token and returns the bot's account. */
	getMe(): Promise<BotInfo> {
		return this.#http.call('getMe', undefined, { readOnly: true });
	}

	/**
	 * Waits for one new event; null when none came. Zalo refuses it while a
	 * webhook is set. `startPolling()` runs this in a loop for you.
	 */
	async getUpdates({ timeout = POLL_SECONDS, signal }: GetUpdatesOptions = {}): Promise<ZaloUpdate | null> {
		const timeoutMs = timeout * 1000 + POLL_MARGIN_MS;
		try {
			return (await this.#http.call<ZaloUpdate | undefined>('getUpdates', { timeout: String(timeout) }, { timeoutMs, signal })) ?? null;
		} catch (error) {
			if (error instanceof ZaloApiError && error.code === API_CODE.noNewEvent) return null;
			throw error;
		}
	}

	// ---- webhook ----

	/** Registers the webhook. Check `verification.ok`: the URL is saved even when Zalo cannot reach it. */
	async setWebhook(url: string, { secret }: WebhookOptions = {}): Promise<SetWebhookResult> {
		checkHttpsUrl(url, MESSAGES.file.label.webhook);
		return this.#http.call('setWebhook', { url, secret_token: secret === undefined ? this.#webhookSecret : checkSecret(secret) });
	}

	/** Asks Zalo to call your webhook now. Limited per bot per day. */
	testWebhook(): Promise<WebhookTest> {
		return this.#http.call('testWebhook');
	}

	deleteWebhook(): Promise<WebhookInfo> {
		return this.#http.call('deleteWebhook');
	}

	getWebhookInfo(): Promise<WebhookInfo> {
		return this.#http.call('getWebhookInfo', undefined, { readOnly: true });
	}

	// ---- sending ----

	/**
	 * Sends text. Over 2000 characters it goes out as several messages, each
	 * counted in the monthly quota; see `parts` in the result.
	 */
	async sendMessage(chatId: string, text: string, options: SendMessageOptions = {}): Promise<SentText> {
		checkId(chatId, MESSAGES.send.chatId);
		if (typeof text !== 'string' || !text.trim()) throw new ZaloInputError(MESSAGES.send.emptyText);
		const parts: SentMessage[] = [];
		for (const part of splitText(text)) {
			const styles = options.textStyles && shiftStyles(options.textStyles, part.start, part.text.length);
			parts.push(
				await this.#http.call<SentMessage>('sendMessage', {
					chat_id: chatId,
					text: part.text,
					parse_mode: options.parseMode,
					text_styles: styles?.length ? styles : undefined,
				}),
			);
		}
		return { ...parts[parts.length - 1], parts };
	}

	/** JPEG, PNG or WebP. At most 2 MB by URL, 10 MB uploaded. */
	sendPhoto(chatId: string, photo: InputFile, { caption }: CaptionOptions = {}): Promise<SentMessage> {
		return this.#sendMedia('sendPhoto', 'photo', chatId, photo, { caption });
	}

	/** AAC only, at most 16 MB. Zalo has no caption for voice. */
	sendVoice(chatId: string, voice: InputFile): Promise<SentMessage> {
		return this.#sendMedia('sendVoice', 'voice', chatId, voice);
	}

	/** Documents, archives, images, audio, video. At most 20 MB by URL, 50 MB uploaded. */
	sendFile(chatId: string, file: InputFile, options?: SendFileOptions): Promise<SentFile> {
		return this.#sendMedia('sendFile', 'file', chatId, file, options);
	}

	/** Sticker IDs come from https://stickers.zaloapp.com/ */
	async sendSticker(chatId: string, sticker: string): Promise<SentMessage> {
		checkId(chatId, MESSAGES.send.chatId);
		checkId(sticker, MESSAGES.send.stickerId);
		return this.#http.call('sendSticker', { chat_id: chatId, sticker });
	}

	/** Shows "typing…" for about 5 seconds. */
	async sendChatAction(chatId: string, action: ChatAction = 'typing'): Promise<void> {
		checkId(chatId, MESSAGES.send.chatId);
		await this.#http.call('sendChatAction', { chat_id: chatId, action });
	}

	async #sendMedia<T extends SentMessage>(
		method: string,
		kind: MediaKind,
		chatId: string,
		input: InputFile,
		{ caption, fileName }: SendFileOptions = {},
	): Promise<T> {
		checkId(chatId, MESSAGES.send.chatId);
		if (caption && caption.length > MAX_TEXT) throw new ZaloInputError(MESSAGES.send.longCaption(MAX_TEXT));
		const params = { chat_id: chatId, caption: caption || undefined, file_name: fileName };
		const file = await resolveFile(kind, input, fileName);
		if ('url' in file) return this.#http.call<T>(method, { ...params, [MEDIA_RULES[kind].urlField]: file.url });

		const form = new FormData();
		for (const [key, value] of Object.entries(params)) if (value !== undefined) form.append(key, value);
		form.append(kind, file.blob, file.name);
		return this.#http.call<T>(method, form, { timeoutMs: Math.max(UPLOAD_TIMEOUT_MS, this.#http.timeoutMs) });
	}
}

/** Same rule as n8n-nodes-zalo-bot-platform, so no secret has to be configured. */
function deriveSecret(token: string): string {
	return createHash('sha256').update(token).digest('hex').slice(0, SECRET_LENGTH.derived);
}
