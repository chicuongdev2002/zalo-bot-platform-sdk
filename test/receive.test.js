const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createHash } = require('node:crypto');
const { fakeZalo, update, TOKEN, sleep, until, memoryLogger } = require('./helpers');
const { ZaloBot, ZaloApiError } = require('../dist/index.js');

const SECRET = createHash('sha256').update(TOKEN).digest('hex').slice(0, 32);
async function setup(t, reply, options) {
	const zalo = await fakeZalo(reply);
	const logger = memoryLogger();
	const bot = new ZaloBot(TOKEN, { baseUrl: zalo.baseUrl, logger, ...options });
	t.after(async () => { await bot.stop(); await zalo.close(); });
	return { zalo, logger, bot };
}
const noWebhook = { ok: false, error_code: 404, description: 'webhook not set' };
const empty = { ok: false, error_code: 408, description: 'Request timeout' };

// ---- polling ----

test('polling delivers updates, survives errors, and stops mid-request', async (t) => {
	const { zalo, bot } = await setup(t, (m, b, n) => {
		if (m === 'getWebhookInfo') return noWebhook;
		if (n === 1) return { ok: true, result: update({ text: 'one' }) };
		if (n === 2) return { status: 500, raw: 'oops' };
		if (n === 3) return { ok: true, result: update({ text: 'two' }) };
		return { hang: true };
	});
	const seen = [];
	const errors = [];
	bot.on('text', (ctx) => void seen.push(ctx.text));
	bot.onError((e) => void errors.push(e.name));
	const done = bot.startPolling({ timeout: 1 });
	await assert.rejects(bot.startPolling(), /đang chạy/);
	await until(() => zalo.of('getUpdates').length === 4);
	assert.deepEqual(seen, ['one', 'two']);
	assert.deepEqual(errors, ['ZaloNetworkError']);
	const t0 = Date.now();
	await bot.stopPolling();
	await done;
	assert.ok(Date.now() - t0 < 500);
	assert.equal(errors.length, 1, 'stopping is not an error');
});

test('polling does not hammer Zalo when it answers empty at once', async (t) => {
	const { zalo, bot } = await setup(t, (m) => (m === 'getWebhookInfo' ? noWebhook : empty));
	void bot.startPolling();
	await sleep(700);
	assert.ok(zalo.of('getUpdates').length <= 3, `${zalo.of('getUpdates').length} calls`);
});

test('polling refuses to take an existing webhook unless told to', async (t) => {
	const { zalo, bot } = await setup(t, (m) => {
		if (m === 'getWebhookInfo') return { ok: true, result: { url: 'https://prod.example.com/zalo' } };
		return m === 'getUpdates' ? { hang: true } : { ok: true, result: {} };
	});
	await assert.rejects(bot.startPolling(), /prod\.example\.com[\s\S]*takeOver/);
	assert.equal(zalo.of('deleteWebhook').length, 0);
	void bot.startPolling({ takeOver: true });
	await until(() => zalo.of('getUpdates').length === 1);
	assert.equal(zalo.of('deleteWebhook').length, 1);
});

test('polling ends with the error when the token is revoked', async (t) => {
	const { bot } = await setup(t, (m) => (m === 'getWebhookInfo' ? noWebhook : { ok: false, error_code: 401, description: 'Unauthorized' }));
	await assert.rejects(bot.startPolling(), (e) => e instanceof ZaloApiError && e.code === 401);
});

// ---- webhook ----

async function serve(t, handler) {
	const server = http.createServer(handler);
	await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
	t.after(() => { server.closeAllConnections(); server.close(); });
	return `http://127.0.0.1:${server.address().port}`;
}
const post = (url, body, headers = {}) =>
	fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-bot-api-secret-token': SECRET, ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

test('node webhook: status codes, and 200 comes before the handler ends', async (t) => {
	const { bot } = await setup(t);
	let finished = 0;
	bot.on('text', async () => { await sleep(150); finished++; });
	const url = await serve(t, bot.webhook());
	assert.equal((await post(url, update())).status, 200);
	assert.equal(finished, 0);
	await until(() => finished === 1);
	assert.equal((await post(url, update(), { 'x-bot-api-secret-token': 'wrong' })).status, 403);
	assert.equal((await fetch(url, { method: 'POST', body: '{}' })).status, 403);
	assert.equal((await fetch(url)).status, 405);
	assert.equal((await post(url, '{nope')).status, 400);
	assert.equal((await post(url, '')).status, 400);
	assert.equal((await post(url, 'x'.repeat(1024 * 1024 + 1))).status, 413);
	assert.equal((await post(url, {})).status, 200);
	await sleep(200);
	assert.equal(finished, 1);
});

test('node webhook: body already parsed by the framework', async (t) => {
	const { bot } = await setup(t);
	const seen = [];
	bot.on('text', (ctx) => void seen.push(ctx.text));
	const handler = bot.webhook();
	const url = await serve(t, async (req, res) => {
		const chunks = [];
		for await (const c of req) chunks.push(c);
		const raw = Buffer.concat(chunks);
		req.body = req.url === '/obj' ? JSON.parse(raw) : req.url === '/buf' ? raw : raw.toString();
		await handler(req, res);
	});
	for (const p of ['obj', 'buf', 'str']) assert.equal((await post(`${url}/${p}`, update({ text: p }))).status, 200);
	await until(() => seen.length === 3);
	assert.deepEqual(seen, ['obj', 'buf', 'str']);
});

test('fetch webhook waits for handlers unless given waitUntil', async (t) => {
	const { bot } = await setup(t);
	let finished = 0;
	bot.on('text', async () => { await sleep(50); finished++; });
	const req = (body, headers) => new Request('https://x.y/zalo', { method: 'POST', headers: { 'x-bot-api-secret-token': SECRET, ...headers }, body });
	const POST = bot.webhookFetch();
	assert.equal((await POST(req(JSON.stringify(update())))).status, 200);
	assert.equal(finished, 1);
	assert.equal((await POST(req('{}', { 'x-bot-api-secret-token': 'no' }))).status, 403);
	assert.equal((await POST(new Request('https://x.y/'))).status, 405);
	assert.equal((await POST(req('{nope'))).status, 400);
	assert.equal((await POST(req('x'.repeat(1024 * 1024 + 1)))).status, 413);
	const waiting = [];
	const later = bot.webhookFetch({ waitUntil: (p) => void waiting.push(p) });
	assert.equal((await later(req(JSON.stringify(update())))).status, 200);
	assert.equal(finished, 1);
	await Promise.all(waiting);
	assert.equal(finished, 2);
});

test('custom secret', async (t) => {
	const { bot, zalo } = await setup(t, undefined, { webhookSecret: 'my-own-secret' });
	const url = await serve(t, bot.webhook());
	assert.equal((await post(url, {}, { 'x-bot-api-secret-token': 'my-own-secret' })).status, 200);
	assert.equal((await post(url, {})).status, 403);
	await bot.setWebhook('https://a.b');
	assert.equal(zalo.calls.at(-1).body.secret_token, 'my-own-secret');
});

// ---- start() ----

const me = { ok: true, result: { id: '1', account_name: 'bot.Test', account_type: 'BASIC', can_join_groups: true } };

test('start() polls when there is no webhook URL', async (t) => {
	const { bot, zalo, logger } = await setup(t, (m, b, n) => {
		if (m === 'getMe') return me;
		if (m === 'getWebhookInfo') return noWebhook;
		if (m === 'getUpdates') return n === 1 ? { ok: true, result: update({ text: 'hi' }) } : { hang: true };
	});
	bot.on('text', (ctx) => ctx.reply('yo'));
	await bot.start();
	await assert.rejects(bot.start(), /đang chạy/);
	await until(() => zalo.of('sendMessage').length === 1);
	assert.match(logger.lines[0], /bot\.Test/);
	assert.ok(!logger.lines.join().includes(TOKEN));
	assert.ok(process.listenerCount('SIGTERM') >= 1);
	await bot.stop();
	assert.equal(process.listenerCount('SIGTERM'), 0);
	await bot.start();
	await bot.stop();
});

test('start() with a webhook URL serves it and registers it; stop() waits for handlers', async (t) => {
	const verification = { ok: false, url: 'u', outcome: 'webhook.http.403', hint: 'Check WAF' };
	const { bot, zalo, logger } = await setup(t, (m) => (m === 'getMe' ? me : m === 'setWebhook' ? { ok: true, result: { url: 'u', verification } } : undefined));
	let finished = 0;
	bot.on('text', async () => { await sleep(100); finished++; });
	const probe = http.createServer().listen(0);
	await new Promise((ok) => probe.once('listening', ok));
	const { port } = probe.address();
	await new Promise((ok) => probe.close(ok));
	await bot.start({ webhookUrl: 'https://example.com/hooks/zalo', port });
	assert.equal(zalo.of('setWebhook')[0].body.url, 'https://example.com/hooks/zalo');
	assert.match(logger.lines.join('\n'), /warn .*webhook\.http\.403/);
	const base = `http://127.0.0.1:${port}`;
	assert.equal((await fetch(`${base}/`)).status, 200, 'health check');
	assert.equal((await post(`${base}/other`, update())).status, 404);
	assert.equal((await post(`${base}/hooks/zalo?x=1`, update())).status, 200);
	await bot.stop();
	assert.equal(finished, 1);
	assert.equal(zalo.of('deleteWebhook').length, 0);
	await assert.rejects(fetch(base));
});

test('start() on a busy port fails without touching the webhook', async (t) => {
	const { bot, zalo } = await setup(t, (m) => (m === 'getMe' ? me : undefined));
	const busy = http.createServer().listen(0);
	await new Promise((ok) => busy.once('listening', ok));
	t.after(() => busy.close());
	const { port } = busy.address();
	await assert.rejects(bot.start({ webhookUrl: 'https://example.com/z', port }), new RegExp(`${port}`));
	assert.equal(zalo.of('setWebhook').length, 0);
});

test('start() closes the server again when registration fails', async (t) => {
	const { bot } = await setup(t, (m, b, n) => (m === 'getMe' ? me : n === 1 ? { ok: false, error_code: 400, description: 'bad url' } : { ok: true, result: { url: 'u', verification: { ok: true } } }));
	await assert.rejects(bot.start({ webhookUrl: 'https://example.com/z', port: 0 }), /bad url/);
	await bot.start({ webhookUrl: 'https://example.com/z', port: 0 });
});

test('a token revoked while running is reported and stops the bot', async (t) => {
	let revoked = false;
	const { bot, zalo, logger } = await setup(t, (m) => {
		if (m === 'getMe') return me;
		if (m === 'getWebhookInfo') return noWebhook;
		return revoked ? { ok: false, error_code: 401, description: 'Unauthorized' } : empty;
	});
	const exitCode = process.exitCode;
	await bot.start();
	revoked = true;
	await until(() => process.listenerCount('SIGTERM') === 0);
	assert.equal(process.exitCode, 1);
	process.exitCode = exitCode;
	assert.match(logger.lines.at(-1), /error getUpdates.*401/);
	const calls = zalo.of('getUpdates').length;
	await sleep(600);
	assert.equal(zalo.of('getUpdates').length, calls);
});
