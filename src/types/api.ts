/** Data exactly as Zalo sends and returns it. */

export type ChatType = 'PRIVATE' | 'GROUP';

export interface ZaloUser {
	id: string;
	display_name?: string;
	is_bot?: boolean;
}

export interface ZaloChat {
	/** Send replies here. In a group this is the group, not the sender. */
	id: string;
	chat_type: ChatType;
}

export interface ZaloMessage {
	message_id: string;
	/** Unix time in milliseconds. */
	date: number;
	message_type?: 'CHAT_TEXT' | 'CHAT_PHOTO' | 'CHAT_STICKER' | 'CHAT_VOICE' | 'CHAT_LINK' | (string & {});
	from: ZaloUser;
	chat: ZaloChat;
	text?: string;
	photo_url?: string;
	caption?: string;
	sticker?: string;
	sticker_url?: string;
	voice_url?: string;
	file_url?: string;
	file_name?: string;
	file_size?: number;
	link_url?: string;
	title?: string;
	description?: string;
	thumbnail_url?: string;
}

export type ZaloEventName =
	| 'message.text.received'
	| 'message.image.received'
	| 'message.sticker.received'
	| 'message.voice.received'
	| 'message.file.received'
	| 'message.link.received'
	| 'message.unsupported.received';

export interface ZaloUpdate {
	event_name: ZaloEventName | (string & {});
	message?: ZaloMessage;
}

export interface BotInfo {
	id: string;
	account_name: string;
	account_type: string;
	can_join_groups: boolean;
}

export interface WebhookInfo {
	url: string;
	updated_at?: number;
}

export type WebhookOutcome =
	| 'webhook.ok'
	| 'webhook.http.403'
	| 'webhook.http.404'
	| 'webhook.http.5xx'
	| 'webhook.http.other'
	| 'webhook.err.tls'
	| 'webhook.err.unreachable';

export interface WebhookTest {
	/** True when your URL answered 2xx. */
	ok: boolean;
	url: string;
	outcome: WebhookOutcome | (string & {});
	hint?: string;
}

export interface SetWebhookResult extends WebhookInfo {
	verification?: WebhookTest;
}

export interface SentMessage {
	message_id: string;
	date: number;
}

export interface SentText extends SentMessage {
	/** One entry per message sent. More than one when the text was split. */
	parts: SentMessage[];
}

export interface SentFile extends SentMessage {
	message_type?: string;
	file_name?: string;
	file_size?: number;
	caption?: string;
}
