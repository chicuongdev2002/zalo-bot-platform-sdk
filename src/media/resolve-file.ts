import { readFile, stat } from 'node:fs/promises';
import { basename, extname } from 'node:path';
import { MAX_FILE_NAME, MB } from '../config/constants';
import { MESSAGES } from '../config/messages';
import { ZaloInputError } from '../errors';
import type { InputFile } from '../types';
import { checkHttpsUrl } from '../utils/validate';
import { MEDIA_RULES, MIME, type MediaKind } from './rules';

const TEXT = MESSAGES.file;

export type ResolvedFile = { url: string } | { blob: Blob; name: string };

/** Checks the input against Zalo's limits and loads it when it has to be uploaded. */
export async function resolveFile(kind: MediaKind, input: InputFile, fileName?: string): Promise<ResolvedFile> {
	const label = TEXT.label[kind];
	if (!input || typeof input !== 'object') throw new ZaloInputError(TEXT.bareString(label));
	if (fileName !== undefined) checkName(kind, fileName);

	if ('url' in input) return { url: checkHttpsUrl(input.url, label) };

	if ('path' in input) {
		const name = fileName ?? input.name ?? basename(String(input.path));
		checkName(kind, name);
		const info = await stat(input.path).catch(() => undefined);
		if (!info?.isFile()) throw new ZaloInputError(TEXT.notFound(label, input.path));
		checkSize(kind, info.size);
		return { blob: toBlob(await readFile(input.path), name), name };
	}

	if ('data' in input && (input.data instanceof Uint8Array || input.data instanceof Blob)) {
		checkSize(kind, input.data instanceof Blob ? input.data.size : input.data.byteLength);
		const bytes = input.data instanceof Blob ? new Uint8Array(await input.data.arrayBuffer()) : input.data;
		const name = fileName ?? input.name ?? defaultName(kind, bytes);
		checkName(kind, name);
		return { blob: toBlob(bytes, name), name };
	}

	throw new ZaloInputError(TEXT.noSource(label));
}

function toBlob(bytes: Uint8Array, name: string): Blob {
	return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: MIME[extname(name).toLowerCase()] });
}

function checkName(kind: MediaKind, name: string): void {
	const label = TEXT.label[kind];
	const { extensions } = MEDIA_RULES[kind];
	if (!extensions.includes(extname(name).toLowerCase())) throw new ZaloInputError(TEXT.badExtension(label, name, extensions));
	if (name.length > MAX_FILE_NAME) throw new ZaloInputError(TEXT.longName(label, MAX_FILE_NAME));
}

function checkSize(kind: MediaKind, size: number): void {
	const label = TEXT.label[kind];
	const { maxBytes } = MEDIA_RULES[kind];
	if (size === 0) throw new ZaloInputError(TEXT.empty(label));
	if (size > maxBytes) throw new ZaloInputError(TEXT.tooBig(label, (size / MB).toFixed(1), maxBytes / MB));
}

function defaultName(kind: MediaKind, bytes: Uint8Array): string {
	if (kind === 'voice') return 'voice.aac';
	if (kind === 'file') throw new ZaloInputError(TEXT.needsName);
	const head = Buffer.from(bytes.subarray(0, 12)).toString('latin1');
	if (head.startsWith('\xff\xd8\xff')) return 'photo.jpg';
	if (head.startsWith('\x89PNG')) return 'photo.png';
	if (head.startsWith('RIFF') && head.endsWith('WEBP')) return 'photo.webp';
	throw new ZaloInputError(TEXT.notAnImage);
}
