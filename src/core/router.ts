import { MESSAGE_EVENTS } from '../config/constants';
import { MESSAGES } from '../config/messages';
import { ZaloInputError } from '../errors';
import type { BotEvent, Handler } from '../types';
import { normalizeText } from '../utils/text';
import type { Context } from './context';

interface Route {
	/** Also fills in `ctx.args` or `ctx.match`. */
	matches: (ctx: Context) => boolean;
	handler: Handler;
}

interface ParsedCommand {
	name: string;
	args: string[];
}

const EVENT_NAMES: readonly BotEvent[] = ['message', ...Object.values(MESSAGE_EVENTS)];

/** Decides which handlers a message goes to. */
export class Router {
	readonly #handlers = new Map<BotEvent, Handler[]>();
	readonly #routes: Route[] = [];

	on(event: BotEvent, handler: Handler): void {
		if (!EVENT_NAMES.includes(event)) throw new ZaloInputError(MESSAGES.handler.badEvent(event, EVENT_NAMES));
		this.#handlers.set(event, [...this.handlersOf(event), handler]);
	}

	command(name: string | string[], handler: Handler): void {
		const names = [name].flat().map((n) => normalizeText(n).replace(/^\//, '').toLowerCase());
		if (!names.length || names.some((n) => !n || /\s/.test(n))) throw new ZaloInputError(MESSAGES.handler.badCommand);
		this.#routes.push({
			handler,
			matches: (ctx) => {
				const command = parseCommand(ctx);
				if (!command || !names.includes(command.name)) return false;
				ctx.args = command.args;
				return true;
			},
		});
	}

	hears(pattern: RegExp | string, handler: Handler): void {
		this.#routes.push({
			handler,
			matches: (ctx) => {
				const text = normalizeText(ctx.text);
				if (typeof pattern === 'string') return text === normalizeText(pattern);
				pattern.lastIndex = 0; // A /g RegExp would otherwise resume where the last message ended.
				ctx.match = pattern.exec(text);
				return ctx.match !== null;
			},
		});
	}

	handlersOf(event: BotEvent): readonly Handler[] {
		return this.#handlers.get(event) ?? [];
	}

	/** The first command or hears that matches, else the handlers of the message's type. */
	pick(ctx: Context): readonly Handler[] {
		const route = ctx.text ? this.#routes.find((r) => r.matches(ctx)) : undefined;
		if (route) return [route.handler];
		const event = MESSAGE_EVENTS[ctx.update.event_name as keyof typeof MESSAGE_EVENTS];
		return event ? this.handlersOf(event) : [];
	}
}

function parseCommand(ctx: Context): ParsedCommand | undefined {
	const text = normalizeText(ctx.text);
	// A bot name can contain spaces, so after a mention take the first "/word".
	const pattern = ctx.isGroup && text.startsWith('@') ? /\s\/(\S+)([\s\S]*)$/ : /^\/(\S+)([\s\S]*)$/;
	const found = pattern.exec(text);
	return found ? { name: found[1].toLowerCase(), args: found[2].split(/\s+/).filter(Boolean) } : undefined;
}
