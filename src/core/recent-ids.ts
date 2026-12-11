/** Remembers the last `size` IDs, to spot messages that Zalo delivers twice. */
export class RecentIds {
	readonly #ids = new Set<string>();
	readonly #size: number;

	constructor(size: number) {
		this.#size = size;
	}

	/** Records the ID. Returns false when it was already there. */
	add(id: string): boolean {
		if (this.#ids.has(id)) return false;
		this.#ids.add(id);
		if (this.#ids.size > this.#size) this.#ids.delete(this.#ids.values().next().value!);
		return true;
	}
}
