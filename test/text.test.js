const test = require('node:test');
const assert = require('node:assert/strict');
const { splitText, shiftStyles } = require('../dist/utils/text.js');

test('short text stays one part', () => {
	assert.deepEqual(splitText('abc'), [{ text: 'abc', start: 0 }]);
	assert.equal(splitText('a'.repeat(2000)).length, 1);
});

test('splits on a paragraph, then a line, then a space', () => {
	assert.deepEqual(splitText('aaaa bb\ncc\n\ndddd', 13).map((p) => p.text), ['aaaa bb\ncc', 'dddd']);
	assert.deepEqual(splitText('aaaa bb\ncc dddd', 12).map((p) => p.text), ['aaaa bb', 'cc dddd']);
	assert.deepEqual(splitText('aaaa bbbb cccc', 10).map((p) => p.text), ['aaaa bbbb', 'cccc']);
});

test('hard cut loses nothing and keeps the start offsets right', () => {
	const s = 'x'.repeat(4500);
	const parts = splitText(s);
	assert.deepEqual(parts.map((p) => p.text.length), [2000, 2000, 500]);
	assert.equal(parts.map((p) => p.text).join(''), s);
	const t = 'một hai ba bốn năm '.repeat(400);
	for (const p of splitText(t)) {
		assert.ok(p.text.length <= 2000);
		assert.equal(t.slice(p.start, p.start + p.text.length), p.text);
	}
});

test('never cuts an emoji in half', () => {
	const family = '👨‍👩‍👧‍👦';
	const s = 'x'.repeat(1995) + family + 'y'.repeat(50);
	const parts = splitText(s);
	assert.equal(parts[0].text, 'x'.repeat(1995));
	assert.ok(parts[1].text.startsWith(family));
	assert.ok(splitText('😀'.repeat(1500)).every((p) => p.text.isWellFormed()));
});

test('blank stretches do not produce empty parts', () => {
	assert.deepEqual(splitText('abc' + ' '.repeat(50) + 'def', 10).map((p) => p.text.trim()), ['abc', 'def']);
});

test('styles are moved to the part they belong to', () => {
	const styles = [{ start: 0, len: 5, st: ['b'] }, { start: 8, len: 4, st: ['i'] }];
	assert.deepEqual(shiftStyles(styles, 0, 10), [{ start: 0, len: 5, st: ['b'] }, { start: 8, len: 2, st: ['i'] }]);
	assert.deepEqual(shiftStyles(styles, 10, 10), [{ start: 0, len: 2, st: ['i'] }]);
});
