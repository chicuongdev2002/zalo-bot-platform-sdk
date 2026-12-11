/** Runs the jobs of one chat in order, and different chats in parallel. */
export class ChatQueue {
	/** Last job of each chat that still has work. */
	readonly #last = new Map<string, Promise<void>>();

	/** `work` must not reject: the next job of the chat waits for it. */
	async add(chatId: string, work: () => Promise<void>): Promise<void> {
		const job = (this.#last.get(chatId) ?? Promise.resolve()).then(work);
		this.#last.set(chatId, job);
		await job;
		if (this.#last.get(chatId) === job) this.#last.delete(chatId);
	}

	/** Resolves when the jobs queued so far are done. */
	async idle(): Promise<void> {
		await Promise.all(this.#last.values());
	}
}
