/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { $, addDisposableListener, EventType } from '../../../../base/browser/dom.js';
import { Dialog, DialogContentsAlignment } from '../../../../base/browser/ui/dialog/dialog.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { Disposable } from '../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { localize } from '../../../../nls.js';
import { IHostService } from '../../../services/host/browser/host.js';
import { IKeybindingService } from '../../../../platform/keybinding/common/keybinding.js';
import { ILayoutService } from '../../../../platform/layout/browser/layoutService.js';
import { createWorkbenchDialogOptions } from '../../../browser/parts/dialogs/dialog.js';
import { IPastePreview, PASTE_GUARD_PREVIEW_MAX_CHARS, PastePreviewKind } from '../common/pasteGuard.js';

export type PasteGuardDialogResult = 'continue' | 'cancel';

export class PasteGuardDialog extends Disposable {

	constructor(
		private readonly _preview: IPastePreview,
		@IKeybindingService private readonly _keybindingService: IKeybindingService,
		@ILayoutService private readonly _layoutService: ILayoutService,
		@IHostService private readonly _hostService: IHostService,
	) {
		super();
	}

	async show(): Promise<PasteGuardDialogResult> {
		const continueButton = localize('pasteGuard.dialog.continue', "继续粘贴");
		const cancelButton = localize('pasteGuard.dialog.cancel', "取消");

		const dialog = new Dialog(
			this._layoutService.activeContainer,
			localize('pasteGuard.dialog.title', "粘贴告警"),
			[continueButton, cancelButton],
			createWorkbenchDialogOptions({
				type: 'warning',
				alignment: DialogContentsAlignment.Vertical,
				detail: localize('pasteGuard.dialog.detail', "即将把剪贴板内容粘贴到当前文件。确认这是允许进入工作区的内容。"),
				cancelId: 1,
				extraClasses: ['paste-guard-dialog'],
				renderBody: (parent) => this._renderBody(parent),
			}, this._keybindingService, this._layoutService, this._hostService)
		);

		try {
			const result = await dialog.show();
			return result.button === 0 ? 'continue' : 'cancel';
		} finally {
			dialog.dispose();
			this.dispose();
		}
	}

	private _renderBody(parent: HTMLElement): void {
		const container = parent.appendChild($('.paste-guard-preview'));

		const toggle = container.appendChild($('button.paste-guard-preview-toggle'));
		toggle.setAttribute('aria-expanded', 'false');
		const toggleIcon = toggle.appendChild($('.paste-guard-preview-toggle-icon'));
		toggleIcon.classList.add(...ThemeIcon.asClassNameArray(Codicon.chevronRight));
		const toggleLabel = toggle.appendChild($('span'));
		toggleLabel.textContent = localize('pasteGuard.dialog.showPreview', "查看将要粘贴的内容");

		const content = container.appendChild($('pre.paste-guard-preview-content'));
		content.hidden = true;
		content.tabIndex = 0;
		content.textContent = this._previewText();

		this._register(addDisposableListener(toggle, EventType.CLICK, () => {
			const expanded = content.hidden;
			content.hidden = !expanded;
			toggle.setAttribute('aria-expanded', String(expanded));
			toggleIcon.classList.remove(...ThemeIcon.asClassNameArray(expanded ? Codicon.chevronRight : Codicon.chevronDown));
			toggleIcon.classList.add(...ThemeIcon.asClassNameArray(expanded ? Codicon.chevronDown : Codicon.chevronRight));
		}));
	}

	private _previewText(): string {
		const preview = this._preview;
		switch (preview.kind) {
			case PastePreviewKind.Text:
				return preview.truncated
					? preview.display + '\n\n' + localize('pasteGuard.preview.truncated', "……（内容过长，已截断，仅显示前 {0} 个字符）", PASTE_GUARD_PREVIEW_MAX_CHARS)
					: preview.display;
			case PastePreviewKind.Files: {
				const listed = preview.fileNames.join('\n');
				return preview.totalFileCount > preview.fileNames.length
					? listed + '\n' + localize('pasteGuard.preview.moreFiles', "……（共 {0} 个文件，仅列出前 {1} 个）", preview.totalFileCount, preview.fileNames.length)
					: listed;
			}
			case PastePreviewKind.Image:
			case PastePreviewKind.Empty:
				return preview.display;
		}
	}
}
