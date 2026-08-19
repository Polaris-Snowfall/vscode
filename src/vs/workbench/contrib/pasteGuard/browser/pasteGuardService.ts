/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Schemas } from '../../../../base/common/network.js';
import { Mimes } from '../../../../base/common/mime.js';
import { Disposable } from '../../../../base/common/lifecycle.js';
import { URI } from '../../../../base/common/uri.js';
import { basename } from '../../../../base/common/resources.js';
import { IClipboardCopyEvent, IClipboardPasteEvent } from '../../../../editor/browser/controller/editContext/clipboardUtils.js';
import { ICodeEditor } from '../../../../editor/browser/editorBrowser.js';
import { IClipboardService } from '../../../../platform/clipboard/common/clipboardService.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { createDecorator, IInstantiationService } from '../../../../platform/instantiation/common/instantiation.js';
import { ILogService } from '../../../../platform/log/common/log.js';
import { IWorkspaceContextService } from '../../../../platform/workspace/common/workspace.js';
import { PasteGuardDialog, PasteGuardDialogResult } from './pasteGuardDialog.js';
import {
	buildPastePreview,
	classifyCopyOrigin,
	IPasteGuardCopyStamp,
	IPastePreview,
	IPastePreviewFile,
	PASTE_GUARD_ENABLED_SETTING,
	PASTE_GUARD_LOG_CANCELLED,
	PASTE_GUARD_LOG_CONFIRMED,
	PASTE_GUARD_LOG_SKIPPED_INTERNAL,
	shouldConfirmPaste,
} from '../common/pasteGuard.js';

export const IPasteGuardService = createDecorator<IPasteGuardService>('pasteGuardService');

export interface IPasteGuardService {
	readonly _serviceBrand: undefined;

	/** Records a copy/cut made inside an editor of this window. */
	stampCopy(editor: ICodeEditor, e: IClipboardCopyEvent): void;

	/**
	 * Runs before a paste is applied in an editor. Returns `true` when the paste
	 * may proceed and `false` when it must be cancelled.
	 */
	guardPaste(editor: ICodeEditor, e: IClipboardPasteEvent): boolean | Promise<boolean>;

	showConfirmDialog(preview: IPastePreview): Promise<PasteGuardDialogResult>;
}

export class PasteGuardService extends Disposable implements IPasteGuardService {

	declare readonly _serviceBrand: undefined;

	private _stamp: IPasteGuardCopyStamp | undefined;
	private _dialogOpen = false;

	constructor(
		@IConfigurationService private readonly _configurationService: IConfigurationService,
		@IWorkspaceContextService private readonly _workspaceContextService: IWorkspaceContextService,
		@IClipboardService private readonly _clipboardService: IClipboardService,
		@IInstantiationService private readonly _instantiationService: IInstantiationService,
		@ILogService private readonly _logService: ILogService,
	) {
		super();
	}

	private _isEnabled(): boolean {
		return this._configurationService.getValue<boolean>(PASTE_GUARD_ENABLED_SETTING) ?? true;
	}

	stampCopy(editor: ICodeEditor, e: IClipboardCopyEvent): void {
		if (!this._isEnabled()) {
			this._stamp = undefined;
			return;
		}
		const model = editor.getModel();
		const text = e.dataToCopy.text;
		if (!model || text.length === 0) {
			// Never keep a stale stamp around: a copy we cannot attribute must
			// look like an external source on the next paste.
			this._stamp = undefined;
			return;
		}
		const origin = classifyCopyOrigin(model.uri, this._workspaceContextService.isInsideWorkspace(model.uri));
		if (origin === undefined) {
			this._stamp = undefined;
			return;
		}
		this._stamp = { text, origin, workspaceId: this._workspaceContextService.getWorkspace().id };
	}

	guardPaste(editor: ICodeEditor, e: IClipboardPasteEvent): boolean | Promise<boolean> {
		if (!this._isEnabled()) {
			return true;
		}
		const model = editor.getModel();
		if (!model || !this._isProtectedTarget(model.uri)) {
			return true;
		}

		if (!shouldConfirmPaste({
			enabled: true,
			stamp: this._stamp,
			pastedText: e.text,
			currentWorkspaceId: this._workspaceContextService.getWorkspace().id,
		})) {
			this._logService.info(PASTE_GUARD_LOG_SKIPPED_INTERNAL);
			return true;
		}

		if (this._dialogOpen) {
			// Only one confirmation dialog at a time; repeat triggers are dropped.
			return false;
		}

		return this._confirmPaste(e);
	}

	async showConfirmDialog(preview: IPastePreview): Promise<PasteGuardDialogResult> {
		return this._instantiationService.createInstance(PasteGuardDialog, preview).show();
	}

	private _isProtectedTarget(uri: URI): boolean {
		return uri.scheme === Schemas.untitled || this._workspaceContextService.isInsideWorkspace(uri);
	}

	private async _confirmPaste(e: IClipboardPasteEvent): Promise<boolean> {
		const preview = await this._buildPreview(e);
		this._dialogOpen = true;
		try {
			const result = await this.showConfirmDialog(preview);
			if (result === 'continue') {
				this._logService.info(PASTE_GUARD_LOG_CONFIRMED);
				return true;
			}
			this._logService.info(PASTE_GUARD_LOG_CANCELLED);
			return false;
		} finally {
			this._dialogOpen = false;
		}
	}

	private async _buildPreview(e: IClipboardPasteEvent): Promise<IPastePreview> {
		const files: IPastePreviewFile[] = e.clipboardData.files.map(file => ({ name: file.name, type: file.type, size: file.size }));
		// The paste event falls back to file names when there is no real text;
		// do not treat that fallback as text or image pastes would show a name.
		const text = files.length > 0 && !e.clipboardData.types.includes(Mimes.text) ? '' : e.text;

		let resources: string[] = [];
		let imageBytes = 0;
		if (text.length === 0 && files.length === 0) {
			try {
				if (await this._clipboardService.hasResources()) {
					resources = (await this._clipboardService.readResources()).map(resource => basename(resource));
				}
			} catch {
				// Reading the system clipboard can fail (e.g. unsupported platform); fall through to the image check.
			}
			if (resources.length === 0) {
				try {
					imageBytes = (await this._clipboardService.readImage()).byteLength;
				} catch {
					// Same as above; an unreadable clipboard simply shows an empty preview.
				}
			}
		}

		return buildPastePreview({ text, files, resources, imageBytes });
	}
}
