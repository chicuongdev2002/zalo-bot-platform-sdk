import { API_HINTS, MESSAGES } from './config/messages';

/** Zalo answered `ok: false`. */
export class ZaloApiError extends Error {
	override readonly name = 'ZaloApiError';
	/** What to do about it, in Vietnamese. Undefined for unknown codes. */
	readonly hint?: string;

	constructor(
		readonly method: string,
		readonly code: number,
		readonly description: string,
	) {
		const hint = API_HINTS[code];
		super(MESSAGES.api.error(method, description, code, hint));
		this.hint = hint;
	}
}

export type NetworkErrorKind =
	/** Never reached Zalo: DNS, refused connection. */
	| 'connect'
	/** No answer in time. A send may still have gone through. */
	| 'timeout'
	/** The connection broke midway. */
	| 'network'
	/** The answer was not valid JSON. */
	| 'response';

/** No usable answer from Zalo. */
export class ZaloNetworkError extends Error {
	override readonly name = 'ZaloNetworkError';
	/** How many times the request was tried. */
	attempts = 1;

	constructor(
		readonly method: string,
		readonly kind: NetworkErrorKind,
		detail: string,
		readonly status?: number,
	) {
		super(`${method}: ${detail}`);
	}
}

/** The call was wrong, so nothing was sent. */
export class ZaloInputError extends Error {
	override readonly name = 'ZaloInputError';
}
