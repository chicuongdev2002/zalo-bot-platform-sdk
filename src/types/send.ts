/** What you pass to the send methods. */

export type TextStyleCode =
	| 'b' | 'i' | 'u' | 's'
	| 'f_13' | 'f_15' | 'f_18' | 'f_20'
	| 'c_050a19' | 'c_15a85f' | 'c_f7b503' | 'c_f27806' | 'c_db342e'
	| 'lst_1' | 'lst_2'
	| 'ind_1' | 'ind_2' | 'ind_3' | 'ind_4' | 'ind_5';

/** `start` and `len` count UTF-16 code units, like JavaScript string indexes. */
export interface TextStyle {
	start: number;
	len: number;
	st: TextStyleCode[];
}

/** Zalo ignores text_styles when parse_mode is set, so only one is accepted. */
export type SendMessageOptions =
	| { parseMode?: 'markdown' | 'html'; textStyles?: undefined }
	| { parseMode?: undefined; textStyles?: TextStyle[] };

export interface CaptionOptions {
	caption?: string;
}

export interface SendFileOptions extends CaptionOptions {
	/** Name shown in the chat. Must end with an allowed extension. */
	fileName?: string;
}

/**
 * What to send. The source is always explicit: a plain string is refused so
 * that text typed by a user can never be read as a path on your server.
 */
export type InputFile =
	| { url: string }
	| { path: string; name?: string }
	| { data: Uint8Array | Blob; name?: string };

export type ChatAction = 'typing' | 'upload_photo';
