const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { fakeZalo, update, TOKEN, sleep, memoryLogger } = require('./helpers');
const { ZaloBot, ZaloInputError } = require('../dist/index.js');

async function setup(t, options, reply) {
	const zalo = await fakeZalo(reply);
	t.after(() => zalo.close());
	const logger = memoryLogger();
	return { zalo, logger, bot: new ZaloBot(TOKEN, { baseUrl: zalo.baseUrl, logger, ...options }) };
}

test('each Zalo event reaches its handler, and "message" sees all', async (t) => {
	const { bot } = await setup(t);
	const seen = [];
	const names = { text: 'text', image: 'photo', sticker: 'sticker', voice: 'voice', file: 'file', link: 'link', unsupported: 'unsupported' };
	for (const n of Object.values(names)) bot.on(n, () => void seen.push(n));
	bot.on('message', () => void seen.push('message'));
	for (const [zaloName, n] of Object.entries(names)) {
		seen.length = 0;
		await bot.handleUpdate(update({ event: `message.${zaloName}.received` }));
		assert.deepEqual(seen, ['message', n]);
	}
	seen.length = 0;
	await bot.handleUpdate(update({ event: 'message.future.received' }));
	assert.deepEqual(seen, ['message']);
});

test('envelope is unwrapped and malformed updates are ignored', async (t) => {
	const { bot, logger } = await setup(t);
	let n = 0;
	bot.on('message', () => void n++);
	await bot.handleUpdate({ ok: true, result: update(), error_code: 0 });
	assert.equal(n, 1);
	for (const bad of [null, undefined, 'x', 1, [], {}, { event_name: 'x' }, { event_name: 'x', message: {} }, { event_name: 'x', message: { chat: {} } }]) await bot.handleUpdate(bad);
	assert.equal(n, 1);
	assert.deepEqual(logger.lines, []);
});

test('a message delivered twice runs once', async (t) => {
	const { bot } = await setup(t);
	let n = 0;
	bot.on('text', () => void n++);
	const u = update();
	await Promise.all([bot.handleUpdate(u), bot.handleUpdate(structuredClone(u))]);
	await bot.handleUpdate(u);
	assert.equal(n, 1);
});

test('isDuplicate can be supplied, and a failing one does not lose the message', async (t) => {
	const ids = [];
	const { bot, logger } = await setup(t, { isDuplicate: async (id) => { ids.push(id); if (id === 'boom') throw new Error('redis down'); return id === 'dup'; } });
	const seen = [];
	bot.on('text', (ctx) => void seen.push(ctx.message.message_id));
	for (const id of ['a', 'dup', 'boom']) await bot.handleUpdate(update({ message_id: id }));
	assert.deepEqual(ids, ['a', 'dup', 'boom']);
	assert.deepEqual(seen, ['a', 'boom']);
	assert.match(logger.lines.join(), /redis down/);
});

test('the first matching command or hears wins over "text"', async (t) => {
	const { bot } = await setup(t);
	const seen = [];
	bot.on('message', () => void seen.push('message'));
	bot.on('text', () => void seen.push('text'));
	bot.command(['com', 'cơm'], (ctx) => void seen.push(['com', ctx.args]));
	bot.hears(/nợ (\d+)/i, (ctx) => void seen.push(['no', ctx.match[1]]));
	bot.hears('/com', () => void seen.push('never'));
	const say = async (text, extra) => { seen.length = 0; await bot.handleUpdate(update({ text, ...extra })); return seen.slice(1); };
	assert.deepEqual(await say('/com 1  hai'), [['com', ['1', 'hai']]]);
	assert.deepEqual(await say('/COM'), [['com', []]]);
	assert.deepEqual(await say('/cơm'.normalize('NFD')), [['com', []]]);
	assert.deepEqual(await say('tôi NỢ 5'.normalize('NFD')), [['no', '5']]);
	assert.deepEqual(await say('/comma'), ['text']);
	assert.deepEqual(await say('ăn /com'), ['text']);
	assert.deepEqual(await say('@Bot My Shop /com 1', { group: true }), [['com', ['1']]]);
	assert.deepEqual(await say('/com', { group: true }), [['com', []]]);
	assert.deepEqual(await say('hello'), ['text']);
});

test('a global or sticky RegExp matches every time', async (t) => {
	const { bot } = await setup(t);
	let n = 0;
	bot.hears(/hi/g, () => void n++);
	for (let i = 0; i < 4; i++) await bot.handleUpdate(update({ text: 'hi' }));
	assert.equal(n, 4);
});

test('same chat in order, different chats in parallel', async (t) => {
	const { bot } = await setup(t);
	const log = [];
	bot.on('text', async (ctx) => {
		if (ctx.text === 'slow') await sleep(60);
		log.push(`${ctx.isGroup ? 'g' : 'p'}:${ctx.text}`);
	});
	await Promise.all([bot.handleUpdate(update({ text: 'slow' })), bot.handleUpdate(update({ text: 'fast' })), bot.handleUpdate(update({ text: 'fast', group: true }))]);
	assert.deepEqual(log, ['g:fast', 'p:slow', 'p:fast']);
});

test('a failing handler is reported and the others still run', async (t) => {
	const { bot, logger } = await setup(t);
	const seen = [];
	bot.on('message', () => { throw new Error('boom'); });
	bot.on('text', () => void seen.push('text'));
	await bot.handleUpdate(update());
	assert.deepEqual(seen, ['text']);
	assert.match(logger.lines[0], /error.*boom/);

	const reported = [];
	bot.onError((e, ctx) => { reported.push([e.message, ctx.chatId]); throw new Error('in onError'); });
	await bot.handleUpdate(update());
	assert.deepEqual(reported, [['boom', 'user-1']]);
	assert.match(logger.lines.at(-1), /in onError/);
});

test('a handler that never ends does not block the chat', async (t) => {
	const { bot } = await setup(t, { handlerTimeoutMs: 30 });
	const errors = [];
	const seen = [];
	bot.onError((e) => void errors.push(e.message));
	bot.on('text', (ctx) => { seen.push(ctx.text); if (ctx.text === 'stuck') return new Promise(() => {}); });
	await Promise.all([bot.handleUpdate(update({ text: 'stuck' })), bot.handleUpdate(update({ text: 'next' }))]);
	assert.deepEqual(seen, ['stuck', 'next']);
	assert.equal(errors.length, 1);
});

test('unknown event names are refused', async (t) => {
	const { bot } = await setup(t);
	assert.throws(() => bot.on('image', () => {}), ZaloInputError);
	assert.throws(() => bot.command('', () => {}), ZaloInputError);
});

test('context replies go to the chat, not to the sender', async (t) => {
	const { zalo, bot } = await setup(t);
	const url = 'https://a.b/c.pdf';
	bot.on('text', async (ctx) => {
		assert.deepEqual([ctx.chatId, ctx.from.id, ctx.isGroup], ['zgr-1', 'user-1', true]);
		await ctx.reply('a', { parseMode: 'html' });
		await ctx.replyPhoto({ url }, { caption: 'c' });
		await ctx.replyVoice({ url });
		await ctx.replyFile({ url }, { fileName: 'x.pdf' });
		await ctx.replySticker('s');
		await ctx.typing();
	});
	await bot.handleUpdate(update({ group: true }));
	assert.deepEqual(zalo.calls.map((c) => c.method), ['sendMessage', 'sendPhoto', 'sendVoice', 'sendFile', 'sendSticker', 'sendChatAction']);
	assert.ok(zalo.calls.every((c) => c.body.chat_id === 'zgr-1'));
	assert.equal(zalo.calls[0].body.parse_mode, 'html');
});

test('withTyping returns the result, and a typing failure is harmless', async (t) => {
	const { zalo, bot, logger } = await setup(t, {}, (m) => (m === 'sendChatAction' ? { ok: false, error_code: 400, description: 'no' } : undefined));
	const out = [];
	bot.on('text', async (ctx) => {
		out.push(await ctx.withTyping(async () => { await sleep(30); return 42; }));
		await ctx.withTyping(() => { throw new Error('ai down'); });
	});
	await bot.handleUpdate(update());
	assert.deepEqual(out, [42]);
	assert.equal(zalo.of('sendChatAction').length, 2, 'typing lands before withTyping returns');
	assert.match(logger.lines.join(), /ai down/);
});

test('download returns the bytes of the attachment', async (t) => {
	const { bot } = await setup(t);
	const files = http.createServer((req, res) => {
		if (req.url.startsWith('/gone')) return res.writeHead(410).end();
		res.writeHead(200, { 'content-type': 'application/pdf; x=1' }).end(Buffer.alloc(1000, 7));
	});
	await new Promise((ok) => files.listen(0, '127.0.0.1', ok));
	t.after(() => { files.closeAllConnections(); files.close(); });
	const base = `http://127.0.0.1:${files.address().port}`;
	const errors = [];
	bot.onError((e) => void errors.push(e));
	let got;
	bot.on('file', async (ctx) => { got = await ctx.download(); });
	bot.on('photo', async (ctx) => { await ctx.download({ maxBytes: 999 }); });
	bot.on('voice', async (ctx) => { await ctx.download(); });
	bot.on('text', async (ctx) => { await ctx.download(); });
	await bot.handleUpdate(update({ event: 'message.file.received', file_url: `${base}/f`, file_name: 'bc.pdf' }));
	assert.deepEqual([got.data.length, got.data[0], got.name, got.mimeType], [1000, 7, 'bc.pdf', 'application/pdf']);
	await bot.handleUpdate(update({ event: 'message.image.received', photo_url: `${base}/p.jpg?x=1` }));
	await bot.handleUpdate(update({ event: 'message.voice.received', voice_url: `${base}/gone` }));
	await bot.handleUpdate(update());
	assert.match(errors[0].message, /nặng/);
	assert.match(errors[1].message, /410/);
	assert.ok(errors[2] instanceof ZaloInputError);
});
