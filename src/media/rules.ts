import { MB } from '../config/constants';

export type MediaKind = 'photo' | 'voice' | 'file';

export interface MediaRule {
	/** Limit for uploads. Zalo checks files sent by URL itself. */
	maxBytes: number;
	extensions: readonly string[];
	/** API field that carries a URL. Uploads use the kind as field name. */
	urlField: string;
}

export const MIME: Readonly<Record<string, string>> = {
	'.pdf': 'application/pdf',
	'.doc': 'application/msword',
	'.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
	'.xls': 'application/vnd.ms-excel',
	'.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
	'.ppt': 'application/vnd.ms-powerpoint',
	'.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
	'.odt': 'application/vnd.oasis.opendocument.text',
	'.ods': 'application/vnd.oasis.opendocument.spreadsheet',
	'.odp': 'application/vnd.oasis.opendocument.presentation',
	'.rtf': 'application/rtf',
	'.txt': 'text/plain',
	'.csv': 'text/csv',
	'.zip': 'application/zip',
	'.rar': 'application/vnd.rar',
	'.7z': 'application/x-7z-compressed',
	'.gz': 'application/gzip',
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.gif': 'image/gif',
	'.webp': 'image/webp',
	'.mp3': 'audio/mpeg',
	'.m4a': 'audio/mp4',
	'.aac': 'audio/aac',
	'.wav': 'audio/wav',
	'.mp4': 'video/mp4',
	'.mov': 'video/quicktime',
};

/** Limits from the Zalo docs. `file` accepts every extension in MIME. */
export const MEDIA_RULES: Readonly<Record<MediaKind, MediaRule>> = {
	photo: { maxBytes: 10 * MB, extensions: ['.jpg', '.jpeg', '.png', '.webp'], urlField: 'photo' },
	voice: { maxBytes: 16 * MB, extensions: ['.aac'], urlField: 'voice_url' },
	file: { maxBytes: 50 * MB, extensions: Object.keys(MIME), urlField: 'file_url' },
};
