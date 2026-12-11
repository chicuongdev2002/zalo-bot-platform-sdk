const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { inspect } = require('node:util');
const { createHash } = require('node:crypto');
const { fakeZalo, TOKEN } = require('./helpers');
const { ZaloClient, ZaloApiError, ZaloNetworkError, ZaloInputError } = require('../dist/index.js');

async function setup(t, reply, options) {
	const zalo = await fakeZalo(reply);
	t.after(() => zalo.close());
	return { zalo, client: new ZaloClient(TOKEN, { baseUrl: zalo.baseUrl, ...options }) };
}
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const bodyOf = (zalo) => zalo.calls.at(-1).body;

test('token: argument, then ZALO_BOT_TOKEN, else a clear error', (t) => {
	const old = process.env.ZALO_BOT_TOKEN;
	t.after(() => (old === undefined ? delete process.env.ZALO_BOT_TOKEN : (process.env.ZALO_BOT_TOKEN = old)));
	delete process.env.ZALO_BOT_TOKEN;
	assert.throws(() => new ZaloClient(), /ZALO_BOT_TOKEN/);
	assert.throws(() => new ZaloClient('my-bad-token'), (e) => e instanceof ZaloInputError && !e.message.includes('my-bad-token'));
	process.env.ZALO_BOT_TOKEN = ` ${TOKEN}\n`;
	assert.ok(new ZaloClient());
});

test('methods without parameters', async (t) => {
	const { zalo, client } = await setup(t, (m) => ({ ok: true, result: { m } }));
	for (const m of ['getMe', 'deleteWebhook', 'getWebhookInfo', 'testWebhook']) {
		assert.deepEqual(await client[m](), { m });
		assert.equal(zalo.calls.at(-1).url, `/bot${TOKEN}/${m}`);
		assert.equal(zalo.calls.at(-1).http, 'POST');
	}
});

test('getUpdates: timeout is a string, 408 is null', async (t) => {
	const { zalo, client } = await setup(t, (m, b, n) => (n === 1 ? { ok: true, result: { event_name: 'x' } } : { ok: false, error_code: 408, description: 'Request timeout' }));
	assert.deepEqual(await client.getUpdates({ timeout: 5 }), { event_name: 'x' });
	assert.deepEqual(bodyOf(zalo), { timeout: '5' });
	assert.equal(await client.getUpdates(), null);
	assert.deepEqual(bodyOf(zalo), { timeout: '30' });
});

test('setWebhook: default secret is derived from the token', async (t) => {
	const { zalo, client } = await setup(t);
	await client.setWebhook('https://example.com/zalo');
	assert.deepEqual(bodyOf(zalo), { url: 'https://example.com/zalo', secret_token: createHash('sha256').update(TOKEN).digest('hex').slice(0, 32) });
	await client.setWebhook('https://example.com/zalo', { secret: 'my-own-secret' });
	assert.equal(bodyOf(zalo).secret_token, 'my-own-secret');
	await assert.rejects(client.setWebhook('http://example.com'), ZaloInputError);
	await assert.rejects(client.setWebhook('https://example.com', { secret: 'short' }), /8/);
	assert.equal(zalo.calls.length, 2);
});

test('sendMessage: options, splitting, styles', async (t) => {
	const { zalo, client } = await setup(t);
	const one = await client.sendMessage('c1', 'hi', { parseMode: 'markdown' });
	assert.deepEqual(bodyOf(zalo), { chat_id: 'c1', text: 'hi', parse_mode: 'markdown' });
	assert.equal(one.message_id, 'm1');
	assert.equal(one.parts.length, 1);
	await client.sendMessage('c1', 'hi', { textStyles: [{ start: 0, len: 2, st: ['b'] }] });
	assert.deepEqual(bodyOf(zalo).text_styles, [{ start: 0, len: 2, st: ['b'] }]);

	const long = await client.sendMessage('c1', 'x'.repeat(2000) + 'tail', { textStyles: [{ start: 2000, len: 4, st: ['i'] }] });
	const [a, b] = zalo.calls.slice(-2).map((c) => c.body);
	assert.equal(a.text.length, 2000);
	assert.equal(a.text_styles, undefined);
	assert.deepEqual([b.text, b.text_styles], ['tail', [{ start: 0, len: 4, st: ['i'] }]]);
	assert.deepEqual([long.message_id, long.parts.length], ['m4', 2]);
});

test('sendSticker and sendChatAction', async (t) => {
	const { zalo, client } = await setup(t, (m) => (m === 'sendChatAction' ? { ok: true } : undefined));
	await client.sendSticker('c1', 'st1');
	assert.deepEqual(bodyOf(zalo), { chat_id: 'c1', sticker: 'st1' });
	assert.equal(await client.sendChatAction('c1'), undefined);
	assert.deepEqual(bodyOf(zalo), { chat_id: 'c1', action: 'typing' });
});

test('media by URL', async (t) => {
	const { zalo, client } = await setup(t);
	const url = 'https://example.com/a.bin';
	await client.sendPhoto('c', { url }, { caption: 'cap' });
	assert.deepEqual(bodyOf(zalo), { chat_id: 'c', photo: url, caption: 'cap' });
	await client.sendVoice('c', { url });
	assert.deepEqual(bodyOf(zalo), { chat_id: 'c', voice_url: url });
	await client.sendFile('c', { url }, { fileName: 'bao cao.pdf', caption: 'cap' });
	assert.deepEqual(bodyOf(zalo), { chat_id: 'c', file_url: url, file_name: 'bao cao.pdf', caption: 'cap' });
});

test('media upload from disk and memory', async (t) => {
	const { zalo, client } = await setup(t);
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zbs-'));
	t.after(() => fs.rmSync(dir, { recursive: true }));
	const file = path.join(dir, 'báo cáo.pdf');
	fs.writeFileSync(file, 'PDF!');

	await client.sendFile('c', { path: file }, { caption: 'cap' });
	let f = zalo.calls.at(-1).form;
	assert.deepEqual([f.get('chat_id'), f.get('caption'), f.get('file').name, f.get('file').type], ['c', 'cap', 'báo cáo.pdf', 'application/pdf']);
	assert.equal(await f.get('file').text(), 'PDF!');

	await client.sendPhoto('c', { data: PNG });
	f = zalo.calls.at(-1).form;
	assert.deepEqual([f.get('photo').name, f.get('photo').type], ['photo.png', 'image/png']);
	assert.deepEqual(Buffer.from(await f.get('photo').arrayBuffer()), PNG);

	await client.sendVoice('c', { data: new Blob(['aac']) });
	assert.equal(zalo.calls.at(-1).form.get('voice').name, 'voice.aac');

	await client.sendFile('c', { data: new Uint8Array([1]) }, { fileName: 'a.zip' });
	assert.equal(zalo.calls.at(-1).form.get('file').name, 'a.zip');
	assert.equal(zalo.calls.at(-1).form.get('file_name'), 'a.zip');
});

test('bad input is rejected before any request', async (t) => {
	const { zalo, client } = await setup(t);
	const bad = [
		() => client.sendMessage('c', '  '),
		() => client.sendMessage('', 'x'),
		() => client.sendMessage(undefined, 'x'),
		() => client.sendMessage(123, 'x'),
		() => client.sendPhoto('c', 'package.json'),
		() => client.sendFile('c', __filename),
		() => client.sendFile('c', { path: __filename }),
		() => client.sendFile('c', { path: 'nope.pdf' }),
		() => client.sendFile('c', { data: Buffer.from('x') }),
		() => client.sendFile('c', { data: Buffer.alloc(0), name: 'a.pdf' }),
		() => client.sendFile('c', { url: 'https://a.b/c' }, { fileName: 'a.exe' }),
		() => client.sendPhoto('c', { url: 'http://example.com/a.jpg' }),
		() => client.sendPhoto('c', { data: Buffer.from('not an image') }),
		() => client.sendPhoto('c', { data: Buffer.alloc(10 * 1024 * 1024 + 1), name: 'a.png' }),
		() => client.sendVoice('c', { data: Buffer.from('x'), name: 'a.mp3' }),
		() => client.sendPhoto('c', { url: 'https://a.b/c' }, { caption: 'x'.repeat(2001) }),
		() => client.sendSticker('c', ''),
		() => client.sendPhoto('c', {}),
	];
	for (const fn of bad) await assert.rejects(fn, ZaloInputError, fn.toString());
	assert.equal(zalo.calls.length, 0);
});

test('API errors carry code, description, method and a hint', async (t) => {
	const { client } = await setup(t, () => ({ ok: false, error_code: 429, description: 'Quota exceeded' }));
	await assert.rejects(client.sendMessage('c', 'x'), (e) => {
		assert.ok(e instanceof ZaloApiError);
		assert.deepEqual([e.code, e.description, e.method], [429, 'Quota exceeded', 'sendMessage']);
		assert.match(e.hint, /hạn mức/);
		assert.match(e.message, /429/);
		return true;
	});
});

test('retries only when the message cannot have been sent', async (t) => {
	const { zalo, client } = await setup(t, (m, b, n) => {
		if (m === 'sendMessage' && n === 1) return { ok: false, error_code: 503, description: 'maintenance' };
		if (m === 'getMe' && n === 1) return { ok: false, error_code: 403, description: 'internal' };
		if (m === 'sendSticker') return { ok: false, error_code: 403, description: 'internal' };
		if (m === 'sendFile') return { hang: true };
	}, { timeoutMs: 100 });
	await client.sendMessage('c', 'x');
	assert.equal(zalo.of('sendMessage').length, 2);
	await client.getMe();
	assert.equal(zalo.of('getMe').length, 2);
	await assert.rejects(client.sendSticker('c', 's'), ZaloApiError);
	assert.equal(zalo.of('sendSticker').length, 1);
	await assert.rejects(client.sendFile('c', { url: 'https://a.b/c' }), (e) => e instanceof ZaloNetworkError && e.kind === 'timeout');
	assert.equal(zalo.of('sendFile').length, 1);
});

test('refused connection is a connect error', async () => {
	const zalo = await fakeZalo();
	await zalo.close();
	const client = new ZaloClient(TOKEN, { baseUrl: zalo.baseUrl });
	await assert.rejects(client.sendMessage('c', 'x'), (e) => e instanceof ZaloNetworkError && e.kind === 'connect' && e.attempts === 3);
});

test('non-JSON answer keeps the HTTP status', async (t) => {
	const { client } = await setup(t, () => ({ status: 502, raw: '<html>bad gateway</html>' }));
	await assert.rejects(client.sendMessage('c', 'x'), (e) => e.kind === 'response' && e.status === 502);
});

test('the token never shows up in errors or inspection', async (t) => {
	const { zalo, client } = await setup(t, () => ({ ok: false, error_code: 404, description: `no route /bot${TOKEN}/x` }));
	const errors = [];
	await client.getMe().catch((e) => errors.push(e));
	await zalo.close();
	await client.getMe().catch((e) => errors.push(e));
	assert.equal(errors.length, 2);
	for (const shown of [...errors.map((e) => inspect(e, { depth: 9, showHidden: true }) + JSON.stringify(e)), inspect(client, { depth: 9, showHidden: true }), JSON.stringify(client)]) {
		assert.ok(!shown.includes('test-secret-key'), shown);
	}
	assert.throws(() => new ZaloClient(TOKEN, { baseUrl: 'nope' }), ZaloInputError);
});
