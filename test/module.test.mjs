import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { ZaloBot, ZaloApiError, splitText } from 'zalo-bot-platform-sdk';

test('ESM and CommonJS get the same named exports', () => {
	const cjs = createRequire(import.meta.url)('zalo-bot-platform-sdk');
	assert.ok(ZaloBot && ZaloApiError && splitText);
	assert.equal(cjs.ZaloBot, ZaloBot);
});
