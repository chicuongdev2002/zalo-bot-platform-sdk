import { MAX_TEXT } from '../config/constants';
import type { TextStyle } from '../types';

export interface TextPart {
	text: string;
	/** Index of this part in the original text. */
	start: number;
}

/** Vietnamese can arrive with accents as separate characters, which no keyboard-typed pattern matches. */
export function normalizeText(text: string): string {
	return text.normalize('NFC').trim();
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** Splits long text at a paragraph, a line, a space, or between characters, in that order. */
export function splitText(text: string, limit = MAX_TEXT): TextPart[] {
	const parts: TextPart[] = [];
	let pos = 0;
	while (text.length - pos > limit) {
		// One extra character: a separator sitting right at the limit still counts.
		const window = text.slice(pos, pos + limit + 1);
		const cut = ['\n\n', '\n', ' '].map((sep) => window.lastIndexOf(sep)).find((i) => i > 0 && i >= limit / 3) ?? hardCut(text, pos, limit);
		push(parts, text.slice(pos, pos + cut), pos);
		pos += cut;
		while (text[pos] === '\n') pos++;
		if (text[pos] === ' ') pos++;
	}
	push(parts, text.slice(pos), pos);
	return parts;
}

function push(parts: TextPart[], text: string, start: number): void {
	if (text.trim()) parts.push({ text, start });
}

/** Cuts before the character (as a reader sees it) that crosses the limit. */
function hardCut(text: string, pos: number, limit: number): number {
	const from = Math.max(pos, pos + limit - 100);
	const crossing = graphemes.segment(text.slice(from, pos + limit + 100)).containing(pos + limit - from);
	const cut = crossing ? from + crossing.index - pos : limit;
	return cut > 0 ? cut : limit;
}

/** The styles that fall inside one part, with `start` relative to that part. */
export function shiftStyles(styles: TextStyle[], start: number, len: number): TextStyle[] {
	return styles.flatMap((s) => {
		const from = Math.max(s.start, start);
		const to = Math.min(s.start + s.len, start + len);
		return to > from ? [{ ...s, start: from - start, len: to - from }] : [];
	});
}
