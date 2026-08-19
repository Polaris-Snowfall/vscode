/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import './media/pasteGuard.css';

import { Disposable } from '../../../../base/common/lifecycle.js';
import { localize } from '../../../../nls.js';
import { ConfigurationScope, Extensions as ConfigurationExtensions, IConfigurationRegistry } from '../../../../platform/configuration/common/configurationRegistry.js';
import { Registry } from '../../../../platform/registry/common/platform.js';
import { InstantiationType, registerSingleton } from '../../../../platform/instantiation/common/extensions.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { registerEditorCopyListener, registerEditorPasteInterceptor } from '../../../../editor/contrib/dropOrPasteInto/browser/copyPasteController.js';
import { IPasteGuardService, PasteGuardService } from './pasteGuardService.js';
import { PASTE_GUARD_ENABLED_SETTING } from '../common/pasteGuard.js';

registerSingleton(IPasteGuardService, PasteGuardService, InstantiationType.Delayed);

export class PasteGuardContribution extends Disposable implements IWorkbenchContribution {

	static readonly ID = 'workbench.contrib.pasteGuard';

	constructor(
		@IPasteGuardService pasteGuardService: IPasteGuardService,
	) {
		super();

		this._register(registerEditorCopyListener((editor, e) => pasteGuardService.stampCopy(editor, e)));
		this._register(registerEditorPasteInterceptor((editor, e) => pasteGuardService.guardPaste(editor, e)));
	}
}

registerWorkbenchContribution2(PasteGuardContribution.ID, PasteGuardContribution, WorkbenchPhase.BlockRestore);

Registry.as<IConfigurationRegistry>(ConfigurationExtensions.Configuration).registerConfiguration({
	id: 'enterprise.dlp',
	title: localize('enterpriseDlpConfigurationTitle', "Enterprise DLP"),
	properties: {
		[PASTE_GUARD_ENABLED_SETTING]: {
			type: 'boolean',
			default: true,
			scope: ConfigurationScope.MACHINE,
			markdownDescription: localize('pasteGuard.enabled', "在文本编辑器中粘贴剪贴板内容前弹出确认框。工作区内复制的内容可直接粘贴。关闭后粘贴行为与默认完全一致。"),
		},
	}
});
