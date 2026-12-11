import type { Logger } from '../types';

const PREFIX = '[zalo-bot]';

export const noop = () => undefined;

export const consoleLogger: Logger = {
	info: (...args) => console.info(PREFIX, ...args),
	warn: (...args) => console.warn(PREFIX, ...args),
	error: (...args) => console.error(PREFIX, ...args),
};

export const silentLogger: Logger = { info: noop, warn: noop, error: noop };
