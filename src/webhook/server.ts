import { createServer, type Server } from 'node:http';
import { MESSAGES } from '../config/messages';
import { ZaloInputError } from '../errors';
import type { NodeWebhookHandler } from '../types';

/** Opens an HTTP server that answers the webhook at the path of `webhookUrl`. */
export async function openWebhookServer(webhookUrl: string, port: number, handler: NodeWebhookHandler): Promise<Server> {
	if (!URL.canParse(webhookUrl)) throw new ZaloInputError(MESSAGES.config.badWebhookUrl);
	const path = trimSlash(new URL(webhookUrl).pathname);
	const server = createServer((req, res) => {
		const requested = trimSlash((req.url ?? '/').split('?')[0]);
		if (req.method === 'GET' && requested === '') return void res.end('ok'); // Health check of hosting platforms.
		if (requested !== path) return void res.writeHead(404).end();
		void handler(req, res);
	});
	await new Promise<void>((resolve, reject) => {
		server.once('error', (error: NodeJS.ErrnoException) => {
			const { portInUse, portFailed } = MESSAGES.bot;
			reject(new Error(error.code === 'EADDRINUSE' ? portInUse(port) : portFailed(port, error.message)));
		});
		server.listen(port, resolve);
	});
	return server;
}

function trimSlash(path: string): string {
	return path.replace(/\/+$/, '');
}
