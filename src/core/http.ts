import { setTimeout as sleep } from 'node:timers/promises';
import { API_CODE, API_HOST, CONNECT_ERRORS, MAX_ATTEMPTS, REQUEST_TIMEOUT_MS, RETRY_DELAY_MS } from '../config/constants';
import { MESSAGES } from '../config/messages';
import { ZaloApiError, ZaloInputError, ZaloNetworkError } from '../errors';

export type RequestParams = FormData | Record<string, unknown>;

export interface RequestOptions {
	timeoutMs?: number;
	signal?: AbortSignal;
	/** The call changes nothing, so it is safe to repeat after any failure. */
	readOnly?: boolean;
}

interface ApiResponse<T> {
	ok?: boolean;
	result?: T;
	description?: string;
	error_code?: number;
}

/** Sends requests to the Zalo API: timeouts, safe retries, and errors that never contain the token. */
export class HttpClient {
	readonly #token: string;
	readonly #baseUrl: string;
	readonly timeoutMs: number;

	constructor(token: string, baseUrl = API_HOST, timeoutMs = REQUEST_TIMEOUT_MS) {
		if (!URL.canParse(baseUrl)) throw new ZaloInputError(MESSAGES.config.badBaseUrl);
		this.#token = token;
		this.#baseUrl = baseUrl.replace(/\/+$/, '');
		this.timeoutMs = timeoutMs;
	}

	async call<T>(method: string, params?: RequestParams, options: RequestOptions = {}): Promise<T> {
		for (let attempt = 1; ; attempt++) {
			try {
				return await this.#request<T>(method, params, options);
			} catch (error) {
				if (error instanceof ZaloNetworkError) error.attempts = attempt;
				if (attempt === MAX_ATTEMPTS || options.signal?.aborted || !canRetry(error, options.readOnly)) throw error;
				await sleep(RETRY_DELAY_MS * 2 ** (attempt - 1), undefined, { signal: options.signal });
			}
		}
	}

	async #request<T>(method: string, params: RequestParams | undefined, options: RequestOptions): Promise<T> {
		const timeout = AbortSignal.timeout(options.timeoutMs ?? this.timeoutMs);
		let status: number | undefined;
		let raw: string;
		try {
			const response = await fetch(`${this.#baseUrl}/bot${this.#token}/${method}`, {
				method: 'POST',
				...encodeBody(params),
				signal: options.signal ? AbortSignal.any([timeout, options.signal]) : timeout,
			});
			status = response.status;
			raw = await response.text();
		} catch (error) {
			if (options.signal?.aborted) throw options.signal.reason;
			if (timeout.aborted) throw new ZaloNetworkError(method, 'timeout', MESSAGES.api.timeout, status);
			// Only the error code is kept: fetch's own messages can contain the URL, and so the token.
			const code = (error as { cause?: { code?: string } }).cause?.code;
			if (code && CONNECT_ERRORS.has(code)) throw new ZaloNetworkError(method, 'connect', MESSAGES.api.connect(code));
			throw new ZaloNetworkError(method, 'network', MESSAGES.api.network(code), status);
		}

		const data = parseResponse<T>(raw);
		if (!data) throw new ZaloNetworkError(method, 'response', MESSAGES.api.notJson(status), status);
		if (!data.ok) {
			const description = String(data.description ?? MESSAGES.api.unknown).replaceAll(this.#token, '***');
			throw new ZaloApiError(method, Number(data.error_code ?? status), description);
		}
		return data.result as T;
	}
}

function encodeBody(params?: RequestParams): { body?: FormData | string; headers?: Record<string, string> } {
	if (!params) return {};
	if (params instanceof FormData) return { body: params };
	return { body: JSON.stringify(params), headers: { 'Content-Type': 'application/json' } };
}

function parseResponse<T>(raw: string): ApiResponse<T> | undefined {
	try {
		const data = JSON.parse(raw);
		return data && typeof data === 'object' ? data : undefined;
	} catch {
		return undefined;
	}
}

/** A send is repeated only when Zalo cannot have accepted it, so nobody gets a message twice. */
function canRetry(error: unknown, readOnly = false): boolean {
	if (error instanceof ZaloApiError) return error.code === API_CODE.maintenance || (readOnly && error.code === API_CODE.internal);
	if (error instanceof ZaloNetworkError) return error.kind === 'connect' || error.status === API_CODE.maintenance || readOnly;
	return false;
}
