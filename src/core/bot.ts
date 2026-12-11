import type { Server } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { DEFAULT_PORT, HANDLER_TIMEOUT_MS, REMEMBERED_MESSAGES, STOP_GRACE_MS } from '../config/constants';
import { MESSAGES, WEBHOOK_HINTS } from '../config/messages';
import { ZaloInputError } from '../errors';
import type {
	BotEvent,
	BotOptions,
	ErrorHandler,
	FetchWebhookHandler,
	FetchWebhookOptions,
	Handler,
	Logger,
	NodeWebhookHandler,
	PollingOptions,
	StartOptions,
	WebhookOptions,
	WebhookOutcome,
	ZaloMessage,
	ZaloUpdate,
} from '../types';
import { consoleLogger, noop, silentLogger } from '../utils/logger';
import { checkSecret } from '../utils/validate';
import { fetchWebhook, nodeWebhook } from '../webhook/handlers';
import { openWebhookServer } from '../webhook/server';
import { ChatQueue } from './chat-queue';
import { ZaloClient } from './client';
import { Context } from './context';
import { Poller } from './poller';
import { RecentIds } from './recent-ids';
import { Router } from './router';

/** The API client plus everything needed to receive and answer messages. */
export class ZaloBot extends ZaloClient {
	readonly #logger: Logger;
	readonly #isDuplicate: BotOptions['isDuplicate'];
	readonly #handlerTimeoutMs: number;

	readonly #router = new Router();
	readonly #queue = new ChatQueue();
	readonly #recent = new RecentIds(REMEMBERED_MESSAGES);
	readonly #errorHandlers: ErrorHandler[] = [];
	readonly #poller = new Poller(this, {
		onUpdate: (update) => void this.handleUpdate(update),
		onError: (error) => this.#report(error),
	});

	#server?: Server;
	#started = false;
	readonly #onSignal = (signal: NodeJS.Signals) => void this.#shutdown(signal);

	/** @param token Default: the ZALO_BOT_TOKEN environment variable. */
	constructor(token?: string, options: BotOptions = {}) {
		super(token, options);
		this.#logger = options.logger === false ? silentLogger : (options.logger ?? consoleLogger);
		this.#isDuplicate = options.isDuplicate;
		this.#handlerTimeoutMs = options.handlerTimeoutMs ?? HANDLER_TIMEOUT_MS;
	}

	// ---- registering handlers ----

	/** 'message' runs for every message. The others run when no command or hears matched. */
	on(event: BotEvent, handler: Handler): this {
		this.#router.on(event, handler);
		return this;
	}

	/** `/name`, ignoring case. In a group it also matches after the "@Bot Name" mention. */
	command(name: string | string[], handler: Handler): this {
		this.#router.command(name, handler);
		return this;
	}

	/** Text that matches a RegExp, or equals a string. */
	hears(pattern: RegExp | string, handler: Handler): this {
		this.#router.hears(pattern, handler);
		return this;
	}

	/** Receives handler errors and connection errors. Without one, they are logged. */
	onError(handler: ErrorHandler): this {
		this.#errorHandlers.push(handler);
		return this;
	}

	// ---- receiving ----

	/**
	 * Checks the token, then receives messages: by webhook when a webhook URL
	 * is configured, by polling otherwise. Resolves once the bot is running.
	 */
	async start(options: StartOptions = {}): Promise<void> {
		if (this.#started) throw new ZaloInputError(MESSAGES.bot.alreadyRunning);
		this.#started = true;
		try {
			const me = await this.getMe();
			const webhookUrl = options.webhookUrl ?? process.env.ZALO_WEBHOOK_URL?.trim();
			if (webhookUrl) await this.#serve(webhookUrl, options.port ?? (Number(process.env.PORT) || DEFAULT_PORT));
			else await this.#pollInBackground(options);
			process.once('SIGINT', this.#onSignal).once('SIGTERM', this.#onSignal);
			this.#logger.info(MESSAGES.bot.running(me?.account_name ?? 'Bot', webhookUrl));
		} catch (error) {
			await this.stop();
			throw error;
		}
	}

	/** Stops receiving, then waits up to 10 seconds for running handlers. The webhook stays registered. */
	async stop(): Promise<void> {
		process.off('SIGINT', this.#onSignal).off('SIGTERM', this.#onSignal);
		const server = this.#server;
		this.#server = undefined;
		const closed = server && new Promise((resolve) => server.close(resolve));
		server?.closeIdleConnections();
		await this.#poller.stop();
		const grace = new AbortController();
		const limit = sleep(STOP_GRACE_MS, undefined, { signal: grace.signal }).catch(noop);
		await Promise.race([Promise.all([closed, this.#queue.idle()]), limit]);
		grace.abort();
		server?.closeAllConnections();
		this.#started = false;
	}

	/** Receives messages without a public URL. Resolves after `stopPolling()`, rejects if the token stops working. */
	async startPolling(options?: PollingOptions): Promise<void> {
		await this.#poller.start(options).done;
	}

	stopPolling(): Promise<void> {
		return this.#poller.stop();
	}

	/** Handler for node:http, Express and Fastify: `app.post('/zalo', bot.webhook())`. */
	webhook({ secret }: WebhookOptions = {}): NodeWebhookHandler {
		return nodeWebhook((update) => this.handleUpdate(update), this.#secretOr(secret));
	}

	/**
	 * Handler for servers built on Request/Response (Next.js, Hono, Bun…).
	 * It answers after the handlers finish; pass the platform's `waitUntil` to answer first.
	 */
	webhookFetch({ secret, waitUntil }: FetchWebhookOptions = {}): FetchWebhookHandler {
		return fetchWebhook((update) => this.handleUpdate(update), this.#secretOr(secret), waitUntil);
	}

	/**
	 * Runs the handlers for one update, as received from a webhook. Never
	 * rejects. Messages of one chat are handled one after the other.
	 */
	async handleUpdate(raw: unknown): Promise<void> {
		const update = unwrap(raw);
		if (!update) return;
		const { message_id: id, chat } = update.message;
		if (id && !this.#isDuplicate && !this.#recent.add(id)) return;
		await this.#queue.add(chat.id, () => this.#dispatch(new Context(this, update, update.message)));
	}

	// ---- running handlers ----

	async #dispatch(ctx: Context): Promise<void> {
		if (await this.#alreadyHandled(ctx)) return;
		for (const handler of this.#router.handlersOf('message')) await this.#run(handler, ctx);
		for (const handler of this.#router.pick(ctx)) await this.#run(handler, ctx);
	}

	async #alreadyHandled(ctx: Context): Promise<boolean> {
		const id = ctx.message.message_id;
		if (!this.#isDuplicate || !id) return false;
		try {
			return await this.#isDuplicate(id);
		} catch (error) {
			// Answering twice is better than not answering.
			await this.#report(error, ctx);
			return false;
		}
	}

	async #run(handler: Handler, ctx: Context): Promise<void> {
		let timer: NodeJS.Timeout | undefined;
		const work = (async () => handler(ctx))().catch((error) => this.#report(error, ctx));
		const tooSlow = new Promise<void>((resolve) => {
			timer = setTimeout(() => {
				void this.#report(new Error(MESSAGES.handler.tooSlow(this.#handlerTimeoutMs)), ctx).then(resolve);
			}, this.#handlerTimeoutMs);
		});
		await Promise.race([work, tooSlow]);
		clearTimeout(timer);
	}

	async #report(error: unknown, ctx?: Context): Promise<void> {
		if (!this.#errorHandlers.length) return this.#logger.error(error);
		for (const handler of this.#errorHandlers) {
			try {
				await handler(error, ctx);
			} catch (nested) {
				this.#logger.error(nested);
			}
		}
	}

	// ---- start() and stop() ----

	async #serve(webhookUrl: string, port: number): Promise<void> {
		this.#server = await openWebhookServer(webhookUrl, port, this.webhook());
		const { verification } = await this.setWebhook(webhookUrl);
		if (verification && !verification.ok) {
			const hint = WEBHOOK_HINTS[verification.outcome as WebhookOutcome] ?? verification.hint ?? '';
			this.#logger.warn(MESSAGES.bot.webhookUnreachable(verification.outcome, hint));
		}
	}

	async #pollInBackground(options: PollingOptions): Promise<void> {
		const { ready, done } = this.#poller.start(options);
		done.catch(noop); // A failure before `ready` is thrown from here instead.
		await ready;
		done.catch(async (error) => {
			await this.#report(error);
			process.exitCode = 1; // Lets pm2, Docker or systemd see the failure and restart.
			await this.stop();
		});
	}

	async #shutdown(signal: NodeJS.Signals): Promise<void> {
		this.#logger.info(MESSAGES.bot.stopping(signal));
		await this.stop();
		// Our listener cancelled the default exit. Restore it unless the app handles the signal itself.
		if (process.listenerCount(signal) === 0) process.kill(process.pid, signal);
	}

	#secretOr(secret?: string): string {
		return secret === undefined ? this.webhookSecret : checkSecret(secret);
	}
}

/** Accepts both `{ event_name, message }` and `{ ok, result: {…} }`. */
function unwrap(raw: unknown): (ZaloUpdate & { message: ZaloMessage }) | undefined {
	const outer = raw as { result?: unknown } | null | undefined;
	const update = (outer?.result ?? outer) as ZaloUpdate | null | undefined;
	if (typeof update?.event_name !== 'string' || typeof update.message?.chat?.id !== 'string') return undefined;
	return update as ZaloUpdate & { message: ZaloMessage };
}
