import { SECRET_LENGTH } from '../config/constants';
import { MESSAGES } from '../config/messages';
import { ZaloInputError } from '../errors';

/** Numbers are refused too: long Zalo IDs lose digits as JavaScript numbers. */
export function checkId(value: unknown, label: string): void {
	if (typeof value !== 'string' || !value.trim()) throw new ZaloInputError(MESSAGES.send.badId(label));
}

export function checkSecret(secret: string): string {
	const { min, max } = SECRET_LENGTH;
	if (typeof secret !== 'string' || secret.length < min || secret.length > max) {
		throw new ZaloInputError(MESSAGES.config.badSecret(min, max));
	}
	return secret;
}

export function checkHttpsUrl(url: unknown, label: string): string {
	if (typeof url !== 'string' || !URL.canParse(url) || new URL(url).protocol !== 'https:') {
		throw new ZaloInputError(MESSAGES.file.badUrl(label));
	}
	return url;
}
