import { basename } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { DOWNLOAD_TIMEOUT_MS, MAX_DOWNLOAD_BYTES, TYPING_INTERVAL_MS, TYPING_SETTLE_MS } from '../config/constants';
import { MESSAGES } from '../config/messages';
import { ZaloInputError, ZaloNetworkError } from '../errors';
import type {
	CaptionOptions,
	DownloadedFile,
	DownloadOptions,
	InputFile,
	SendFileOptions,
	SendMessageOptions,
	SentFile,
	SentMessage,
	SentText,
	ZaloMessage,
	ZaloUpdate,
	ZaloUser,
} from '../types';
import type { ZaloClient } from './client';

/** What a handler receives: the message plus shortcuts that answer in the same chat. */
export class Context {
	/** Words after the command, in `command` handlers. */
	args: string[] = [];
	/** Result of the match, in `hears` handlers. */
	match: RegExpExecArray | null = null;

	constructor(
		readonly bot: ZaloClient,
		readonly update: ZaloUpdate,
		readonly message: ZaloMessage,
	) {}

	get chatId(): string {
		return this.message.chat.id;
	}

	/** Who wrote the message. In a group, reply to `chatId`, not to `from.id`. */
	get from(): ZaloUser {
		return this.message.from;
	}

	/** Text of the message, '' when it has none. In a group it includes the "@Bot Name" part. */
	get text(): string {
		return this.message.text ?? '';
	}

	get isGroup(): boolean {
		return this.message.chat.chat_type === 'GROUP';
	}

	reply(text: string, options?: SendMessageOptions): Promise<SentText> {
		return this.bot.sendMessage(this.chatId, text, options);
	}

	replyPhoto(photo: InputFile, options?: CaptionOptions): Promise<SentMessage> {
		return this.bot.sendPhoto(this.chatId, photo, options);
	}

	replyVoice(voice: InputFile): Promise<SentMessage> {
		return this.bot.sendVoice(this.chatId, voice);
	}

	replyFile(file: InputFile, options?: SendFileOptions): Promise<SentFile> {
		return this.bot.sendFile(this.chatId, file, options);
	}

	replySticker(sticker: string): Promise<SentMessage> {
		return this.bot.sendSticker(this.chatId, sticker);
	}

	typing(): Promise<void> {
		return this.bot.sendChatAction(this.chatId, 'typing');
	}

	/** Keeps "typing…" visible while `work` runs, e.g. while waiting for an AI answer. */
	async withTyping<T>(work: () => T | Promise<T>): Promise<T> {
		// Only a visual hint: failing to show it must not fail the work.
		const show = () => this.typing().catch(() => undefined);
		let last = show();
		const timer = setInterval(() => (last = show()), TYPING_INTERVAL_MS);
		try {
			return await work();
		} finally {
			clearInterval(timer);
			// Let it land first: after the reply, it would leave "typing…" on screen.
			await Promise.race([last, sleep(TYPING_SETTLE_MS, undefined, { ref: false })]);
		}
	}

	/** Downloads the photo, voice or file of this message. Do it right away: Zalo's links expire. */
	async download({ maxBytes = MAX_DOWNLOAD_BYTES }: DownloadOptions = {}): Promise<DownloadedFile> {
		const { file_url, photo_url, voice_url, file_name } = this.message;
		const url = file_url ?? photo_url ?? voice_url;
		if (!url) throw new ZaloInputError(MESSAGES.download.nothing);

		let response: Response;
		const chunks: Uint8Array[] = [];
		try {
			response = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
			if (response.ok && response.body) {
				let size = 0;
				for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
					size += chunk.byteLength;
					if (size > maxBytes) throw new ZaloInputError(MESSAGES.download.tooBig(maxBytes));
					chunks.push(chunk);
				}
			}
		} catch (error) {
			if (error instanceof ZaloInputError) throw error;
			const timedOut = (error as Error).name === 'TimeoutError';
			throw new ZaloNetworkError('download', timedOut ? 'timeout' : 'network', MESSAGES.download.failed);
		}
		if (!response.ok) {
			throw new ZaloNetworkError('download', 'response', MESSAGES.download.expired(response.status), response.status);
		}
		return {
			data: Buffer.concat(chunks),
			name: file_name ?? (basename(new URL(url).pathname) || 'file'),
			mimeType: (response.headers.get('content-type') ?? 'application/octet-stream').split(';')[0].trim(),
		};
	}
}
