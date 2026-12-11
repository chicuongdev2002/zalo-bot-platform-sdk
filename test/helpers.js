const http = require('node:http');

const TOKEN = '123456789:test-secret-key';

/**
 * A local stand-in for the Zalo API. `reply(method, body, count)` returns
 * the JSON to answer with, or { status, raw, delay, hang } for odd answers.
 */
async function fakeZalo(reply = () => undefined) {
	const calls = [];
	const counts = {};
	const server = http.createServer(async (req, res) => {
		const chunks = [];
		for await (const c of req) chunks.push(c);
		const buf = Buffer.concat(chunks);
		const method = req.url.split('/').pop();
		counts[method] = (counts[method] || 0) + 1;
		const type = req.headers['content-type'] || '';
		const call = { method, url: req.url, http: req.method, type };
		if (type.startsWith('multipart/')) call.form = await new Response(buf, { headers: { 'content-type': type } }).formData();
		else call.body = buf.length ? JSON.parse(buf.toString()) : undefined;
		calls.push(call);
		const r = (await reply(method, call.body, counts[method])) ?? { ok: true, result: { message_id: `m${calls.length}`, date: 1 } };
		if (r.hang) return;
		if (r.delay) await sleep(r.delay);
		res.writeHead(r.status ?? 200, { 'content-type': 'application/json' });
		res.end(r.raw ?? JSON.stringify(r.json ?? r));
	});
	await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
	return {
		calls,
		baseUrl: `http://127.0.0.1:${server.address().port}`,
		of: (m) => calls.filter((c) => c.method === m),
		close: () => {
			server.closeAllConnections();
			return new Promise((ok) => server.close(ok));
		},
	};
}

let seq = 0;
function update({ event = 'message.text.received', group = false, ...message } = {}) {
	return {
		event_name: event,
		message: {
			message_id: `u${++seq}`,
			date: 1750316131602,
			from: { id: 'user-1', display_name: 'Nguyen Van A', is_bot: false },
			chat: group ? { id: 'zgr-1', chat_type: 'GROUP' } : { id: 'user-1', chat_type: 'PRIVATE' },
			...(event === 'message.text.received' ? { text: 'Xin chào' } : {}),
			...message,
		},
	};
}

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function until(fn, ms = 3000) {
	const end = Date.now() + ms;
	while (!fn()) {
		if (Date.now() > end) throw new Error(`until: timed out waiting for ${fn}`);
		await sleep(5);
	}
}
function memoryLogger() {
	const lines = [];
	const add = (level) => (...args) => lines.push(`${level} ${args.map((a) => (a instanceof Error ? a.message : String(a))).join(' ')}`);
	return { lines, info: add('info'), warn: add('warn'), error: add('error') };
}

module.exports = { TOKEN, fakeZalo, update, sleep, until, memoryLogger };
