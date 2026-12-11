/** Handlers you register on the bot, and what they work with. */

import type { MESSAGE_EVENTS } from '../config/constants';
import type { Context } from '../core/context';

export type BotEvent = 'message' | (typeof MESSAGE_EVENTS)[keyof typeof MESSAGE_EVENTS];
export type Handler = (ctx: Context) => unknown;
export type ErrorHandler = (error: unknown, ctx?: Context) => unknown;

/**
 * Typed loosely on purpose: the same handler accepts node:http, Express and
 * Fastify objects without this package depending on any of them.
 */
export type NodeWebhookHandler = (req: any, res: any) => Promise<void>;
export type FetchWebhookHandler = (request: Request) => Promise<Response>;

export interface DownloadedFile {
	data: Buffer;
	name: string;
	mimeType: string;
}
