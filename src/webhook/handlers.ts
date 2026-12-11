import { createHash, timingSafeEqual } from 'node:crypto';
import { MAX_WEBHOOK_BODY, SECRET_HEADER } from '../config/constants';
import type { FetchWebhookHandler, NodeWebhookHandler } from '../types';

type Receive = (update: unknown) => Promise<void>;

export function nodeWebhook(receive: Receive, secret: string): NodeWebhookHandler {
	return async (req, res) => {
		// Fastify wraps the node objects, and must be told that we answer ourselves.
		res.hijack?.();
		const rawReq = req.raw ?? req;
		const rawRes = res.raw ?? res;
		const answer = (status: number, message: string) => {
			rawRes.writeHead(status, { 'Content-Type': 'application/json', ...(status === 413 && { Connection: 'close' }) });
			rawRes.end(JSON.stringify({ message }));
		};

		if (rawReq.method !== 'POST') return answer(405, 'Method not allowed');
		if (!sameSecret(rawReq.headers[SECRET_HEADER], secret)) return answer(403, 'Unauthorized');

		let update = req.body;
		if (update === undefined || update === null) {
			const body = await readBody(rawReq);
			if (body === undefined) return answer(413, 'Body too large');
			update = body;
		}
		if (typeof update === 'string' || Buffer.isBuffer(update)) {
			try {
				update = JSON.parse(update.toString());
			} catch {
				return answer(400, 'Invalid JSON');
			}
		}
		// Zalo wants a fast 2xx, so the handlers run after the answer.
		answer(200, 'ok');
		await receive(update);
	};
}

export function fetchWebhook(receive: Receive, secret: string, waitUntil?: (work: Promise<void>) => void): FetchWebhookHandler {
	const answer = (status: number, message: string) => Response.json({ message }, { status });
	return async (request) => {
		if (request.method !== 'POST') return answer(405, 'Method not allowed');
		if (!sameSecret(request.headers.get(SECRET_HEADER), secret)) return answer(403, 'Unauthorized');
		if (Number(request.headers.get('content-length')) > MAX_WEBHOOK_BODY) return answer(413, 'Body too large');
		const body = await request.text();
		if (body.length > MAX_WEBHOOK_BODY) return answer(413, 'Body too large');
		let update: unknown;
		try {
			update = JSON.parse(body);
		} catch {
			return answer(400, 'Invalid JSON');
		}
		const work = receive(update);
		if (waitUntil) waitUntil(work);
		else await work;
		return answer(200, 'ok');
	};
}

/** Hashing first gives equal lengths, so the comparison takes the same time for any input. */
function sameSecret(given: unknown, expected: string): boolean {
	const digest = (value: string) => createHash('sha256').update(value).digest();
	return typeof given === 'string' && timingSafeEqual(digest(given), digest(expected));
}

/** The body as text, or undefined when it is over the limit. */
async function readBody(req: AsyncIterable<Buffer>): Promise<string | undefined> {
	const chunks: Buffer[] = [];
	let size = 0;
	try {
		for await (const chunk of req) {
			size += chunk.length;
			// Keep reading without storing, so the sender gets the 413 instead of a reset.
			if (size <= MAX_WEBHOOK_BODY) chunks.push(chunk);
			else if (size > MAX_WEBHOOK_BODY * 10) break;
		}
	} catch {
		return ''; // The sender hung up.
	}
	return size > MAX_WEBHOOK_BODY ? undefined : Buffer.concat(chunks).toString('utf8');
}
