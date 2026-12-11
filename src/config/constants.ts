/** Every limit, timeout and fixed name in one place. */

const SECOND = 1000;
export const MB = 1024 * 1024;

// ---- Zalo API ----

export const API_HOST = 'https://bot-api.zaloplatforms.com';
export const SECRET_HEADER = 'x-bot-api-secret-token';
export const SECRET_LENGTH = { min: 8, max: 256, derived: 32 } as const;
/** Zalo's limit for `text` and `caption`. */
export const MAX_TEXT = 2000;
export const MAX_FILE_NAME = 255;

/** Codes from https://bot.zaloplatforms.com/docs/error-code/ that the code acts on. */
export const API_CODE = {
	unauthorized: 401,
	/** Zalo uses 403 for "internal error, try again". */
	internal: 403,
	noNewEvent: 408,
	maintenance: 503,
} as const;

/** Zalo's event names and the names used with `bot.on()`. */
export const MESSAGE_EVENTS = {
	'message.text.received': 'text',
	'message.image.received': 'photo',
	'message.sticker.received': 'sticker',
	'message.voice.received': 'voice',
	'message.file.received': 'file',
	'message.link.received': 'link',
	'message.unsupported.received': 'unsupported',
} as const;

// ---- requests ----

export const REQUEST_TIMEOUT_MS = 30 * SECOND;
export const UPLOAD_TIMEOUT_MS = 120 * SECOND;
export const DOWNLOAD_TIMEOUT_MS = 120 * SECOND;
export const MAX_DOWNLOAD_BYTES = 100 * MB;
export const MAX_ATTEMPTS = 3;
export const RETRY_DELAY_MS = 300;
/** The request never reached Zalo, so repeating it cannot send twice. */
export const CONNECT_ERRORS: ReadonlySet<string> = new Set([
	'ECONNREFUSED',
	'ENOTFOUND',
	'EAI_AGAIN',
	'ENETUNREACH',
	'EHOSTUNREACH',
	'UND_ERR_CONNECT_TIMEOUT',
]);

// ---- receiving ----

export const POLL_SECONDS = 30;
/** Added to the polling time, so Zalo answers before we give up. */
export const POLL_MARGIN_MS = 10 * SECOND;
/** Pause when Zalo answers "nothing new" without waiting. */
export const POLL_IDLE_MS = 500;
export const POLL_RETRY_MS = { first: 1 * SECOND, max: 30 * SECOND } as const;

export const DEFAULT_PORT = 3000;
export const MAX_WEBHOOK_BODY = 1 * MB;

export const REMEMBERED_MESSAGES = 1000;
export const HANDLER_TIMEOUT_MS = 300 * SECOND;
export const STOP_GRACE_MS = 10 * SECOND;
/** Zalo clears "typing…" after about 5 seconds. */
export const TYPING_INTERVAL_MS = 4 * SECOND;
export const TYPING_SETTLE_MS = 1 * SECOND;
