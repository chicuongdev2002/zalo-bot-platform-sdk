/** Configuration of the client and the bot. */

export interface Logger {
	info(...args: unknown[]): void;
	warn(...args: unknown[]): void;
	error(...args: unknown[]): void;
}

export interface ClientOptions {
	/** Default: https://bot-api.zaloplatforms.com */
	baseUrl?: string;
	/** Per request, default 30000. Uploads always get at least 120000. */
	timeoutMs?: number;
	/** Default: derived from the token. 8 to 256 characters. */
	webhookSecret?: string;
}

export interface BotOptions extends ClientOptions {
	/** Default: the console. `false` turns logging off. */
	logger?: Logger | false;
	/**
	 * Replaces the in-memory check when several processes share one bot.
	 * Record the ID and return true if it was already there (Redis SET NX, a unique key…).
	 */
	isDuplicate?: (messageId: string) => boolean | Promise<boolean>;
	/** After this long a handler stops holding up its chat. Default 300000. */
	handlerTimeoutMs?: number;
}

export interface GetUpdatesOptions {
	/** Seconds to wait for an event. Default 30. */
	timeout?: number;
	signal?: AbortSignal;
}

export interface PollingOptions {
	/** Seconds each request waits for an event. Default 30. */
	timeout?: number;
	/** Delete the webhook already set on this bot instead of refusing to start. */
	takeOver?: boolean;
}

export interface StartOptions extends PollingOptions {
	/** Default: ZALO_WEBHOOK_URL. Without it the bot polls. */
	webhookUrl?: string;
	/** Port of the webhook server. Default: PORT, then 3000. */
	port?: number;
}

export interface WebhookOptions {
	/** Default: the bot's `webhookSecret`. */
	secret?: string;
}

export interface FetchWebhookOptions extends WebhookOptions {
	/** The platform's way to keep running after the answer, e.g. Next.js `after`. */
	waitUntil?: (work: Promise<void>) => void;
}

export interface DownloadOptions {
	/** Default 100 MB. */
	maxBytes?: number;
}
