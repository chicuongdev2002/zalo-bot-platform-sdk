import { setTimeout as sleep } from 'node:timers/promises';
import { API_CODE, POLL_IDLE_MS, POLL_RETRY_MS } from '../config/constants';
import { MESSAGES } from '../config/messages';
import { ZaloApiError, ZaloInputError } from '../errors';
import type { PollingOptions, ZaloUpdate } from '../types';
import { noop } from '../utils/logger';
import type { ZaloClient } from './client';

export interface PollerEvents {
	onUpdate: (update: ZaloUpdate) => void;
	onError: (error: unknown) => Promise<void>;
}

export interface PollingRun {
	/** No webhook is in the way, so polling can begin. */
	ready: Promise<void>;
	/** Resolves after `stop()`, rejects when polling cannot go on. */
	done: Promise<void>;
}

/** Calls getUpdates in a loop, and waits longer after each failure in a row. */
export class Poller {
	readonly #client: ZaloClient;
	readonly #events: PollerEvents;
	#current?: { abort: AbortController; done: Promise<void> };

	constructor(client: ZaloClient, events: PollerEvents) {
		this.#client = client;
		this.#events = events;
	}

	start({ timeout, takeOver }: PollingOptions = {}): PollingRun {
		if (this.#current) throw new ZaloInputError(MESSAGES.bot.alreadyPolling);
		const abort = new AbortController();
		const ready = this.#clearWebhook(takeOver);
		const done = ready.then(() => this.#loop(timeout, abort.signal)).finally(() => (this.#current = undefined));
		this.#current = { abort, done };
		return { ready, done };
	}

	async stop(): Promise<void> {
		const current = this.#current;
		current?.abort.abort();
		await current?.done.catch(noop);
	}

	async #clearWebhook(takeOver = false): Promise<void> {
		let url: string | undefined;
		try {
			url = (await this.#client.getWebhookInfo())?.url;
		} catch (error) {
			// Zalo answers "no webhook" with ok: false.
			if (!(error instanceof ZaloApiError) || error.code === API_CODE.unauthorized) throw error;
		}
		if (!url) return;
		if (!takeOver) throw new ZaloInputError(MESSAGES.bot.hasWebhook(url));
		await this.#client.deleteWebhook();
	}

	async #loop(timeout: number | undefined, signal: AbortSignal): Promise<void> {
		let failures = 0;
		while (!signal.aborted) {
			let wait = 0;
			const startedAt = Date.now();
			try {
				const update = await this.#client.getUpdates({ timeout, signal });
				failures = 0;
				if (update) this.#events.onUpdate(update);
				// An empty answer should take `timeout` seconds. If it came at once, slow down.
				else if (Date.now() - startedAt < POLL_IDLE_MS) wait = POLL_IDLE_MS;
			} catch (error) {
				if (signal.aborted) return;
				if (error instanceof ZaloApiError && error.code === API_CODE.unauthorized) throw error;
				wait = Math.min(POLL_RETRY_MS.first * 2 ** failures++, POLL_RETRY_MS.max);
				await this.#events.onError(error);
			}
			if (wait) await sleep(wait, undefined, { signal }).catch(noop);
		}
	}
}
