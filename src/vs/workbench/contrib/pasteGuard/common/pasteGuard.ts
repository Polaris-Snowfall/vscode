/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Schemas } from '../../../../base/common/network.js';
import { URI } from '../../../../base/common/uri.js';
import { localize } from '../../../../nls.js';

export const PASTE_GUARD_ENABLED_SETTING = 'enterprise.dlp.pasteGuard.enabled';

export const PASTE_GUARD_LOG_CONFIRMED = 'paste-guard confirmed';
export const PASTE_GUARD_LOG_CANCELLED = 'paste-guard cancelled';
export const PASTE_GUARD_LOG_SKIPPED_INTERNAL = 'paste-guard skipped-internal';

export const PASTE_GUARD_PREVIEW_MAX_CHARS = 50_000;
export const PASTE_GUARD_PREVIEW_MAX_FILES = 20;

export const enum PasteGuardOrigin {
	/** Copied from an editor that belongs to the current workspace. */
	Workspace = 'workspace',
	/** Copied from an untitled editor in this window. */
	InternalUntitled = 'internal-untitled',
}

/**
 * Records that the current clipboard contents were produced by a copy/cut
 * inside this VS Code window. Only kept in memory, never persisted or logged.
 */
export interface IPasteGuardCopyStamp {
	readonly text: string;
	readonly origin: PasteGuardOrigin;
	readonly workspaceId: string | undefined;
}

/**
 * Classifies the source of a copy/cut in an editor.
 *
 * Returns `undefined` for sources that must not be stamped, e.g. files that
 * are open in the window but do not belong to the workspace.
 */
export function classifyCopyOrigin(resource: URI, isInsideWorkspace: boolean): PasteGuardOrigin | undefined {
	if (resource.scheme === Schemas.untitled) {
		return PasteGuardOrigin.InternalUntitled;
	}
	if (isInsideWorkspace) {
		return PasteGuardOrigin.Workspace;
	}
	return undefined;
}

export interface IShouldConfirmPasteArgs {
	readonly enabled: boolean;
	readonly stamp: IPasteGuardCopyStamp | undefined;
	readonly pastedText: string;
	readonly currentWorkspaceId: string | undefined;
}

/**
 * Decides whether a paste into an editor must be confirmed by the user.
 *
 * A paste is trusted (no confirmation) only when the pasted text is identical
 * to the text of the last copy/cut made inside this window, and the recorded
 * origin is allowed: untitled copies are trusted within the same window,
 * workspace copies are trusted within the same workspace.
 */
export function shouldConfirmPaste(args: IShouldConfirmPasteArgs): boolean {
	if (!args.enabled) {
		return false;
	}
	const { stamp } = args;
	if (!stamp || stamp.text !== args.pastedText) {
		return true;
	}
	switch (stamp.origin) {
		case PasteGuardOrigin.InternalUntitled:
			return false;
		case PasteGuardOrigin.Workspace:
			return stamp.workspaceId !== args.currentWorkspaceId;
	}
}

export const enum PastePreviewKind {
	Text = 'text',
	Files = 'files',
	Image = 'image',
	Empty = 'empty',
}

export interface IPastePreviewFile {
	readonly name: string;
	readonly type: string;
	readonly size: number;
}

export interface IPastePreviewInput {
	/** Plain text of the paste, `''` when the clipboard holds no real text. */
	readonly text: string;
	/** DOM files carried by the paste event (copied files, screenshots). */
	readonly files: readonly IPastePreviewFile[];
	/** Display names of resources in VS Code's clipboard (explorer copy). */
	readonly resources: readonly string[];
	/** Byte size of an image in the system clipboard, when known. */
	readonly imageBytes: number;
}

export interface IPastePreview {
	readonly kind: PastePreviewKind;
	/** Ready to show body text (already truncated when needed). */
	readonly display: string;
	readonly truncated: boolean;
	readonly fileNames: readonly string[];
	readonly totalFileCount: number;
	readonly imageBytes: number;
}

export function buildPastePreview(input: IPastePreviewInput): IPastePreview {
	const emptyDisplay = localize('pasteGuard.preview.empty', "（空内容）");

	if (input.text.length > 0) {
		if (input.text.trim().length === 0) {
			return { kind: PastePreviewKind.Empty, display: emptyDisplay, truncated: false, fileNames: [], totalFileCount: 0, imageBytes: 0 };
		}
		if (input.text.length > PASTE_GUARD_PREVIEW_MAX_CHARS) {
			return {
				kind: PastePreviewKind.Text,
				display: input.text.slice(0, PASTE_GUARD_PREVIEW_MAX_CHARS),
				truncated: true,
				fileNames: [],
				totalFileCount: 0,
				imageBytes: 0,
			};
		}
		return { kind: PastePreviewKind.Text, display: input.text, truncated: false, fileNames: [], totalFileCount: 0, imageBytes: 0 };
	}

	if (input.files.length > 0) {
		if (input.files.every(file => file.type.startsWith('image/'))) {
			const bytes = input.files.reduce((sum, file) => sum + file.size, 0);
			return {
				kind: PastePreviewKind.Image,
				display: localize('pasteGuard.preview.image', "（图片，共 {0} 字节）", bytes),
				truncated: false,
				fileNames: [],
				totalFileCount: 0,
				imageBytes: bytes,
			};
		}
		return {
			kind: PastePreviewKind.Files,
			display: '',
			truncated: false,
			fileNames: input.files.slice(0, PASTE_GUARD_PREVIEW_MAX_FILES).map(file => file.name),
			totalFileCount: input.files.length,
			imageBytes: 0,
		};
	}

	if (input.resources.length > 0) {
		return {
			kind: PastePreviewKind.Files,
			display: '',
			truncated: false,
			fileNames: input.resources.slice(0, PASTE_GUARD_PREVIEW_MAX_FILES),
			totalFileCount: input.resources.length,
			imageBytes: 0,
		};
	}

	if (input.imageBytes > 0) {
		return {
			kind: PastePreviewKind.Image,
			display: localize('pasteGuard.preview.imageBytes', "（图片，共 {0} 字节）", input.imageBytes),
			truncated: false,
			fileNames: [],
			totalFileCount: 0,
			imageBytes: input.imageBytes,
		};
	}

	return { kind: PastePreviewKind.Empty, display: emptyDisplay, truncated: false, fileNames: [], totalFileCount: 0, imageBytes: 0 };
}
