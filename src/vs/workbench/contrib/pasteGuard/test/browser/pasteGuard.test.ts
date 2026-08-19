/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../../base/test/common/utils.js';
import { URI } from '../../../../../base/common/uri.js';
import {
	buildPastePreview,
	classifyCopyOrigin,
	PasteGuardOrigin,
	PastePreviewKind,
	PASTE_GUARD_PREVIEW_MAX_CHARS,
	PASTE_GUARD_PREVIEW_MAX_FILES,
	shouldConfirmPaste,
} from '../../common/pasteGuard.js';

suite('PasteGuard', () => {

	ensureNoDisposablesAreLeakedInTestSuite();

	suite('shouldConfirmPaste', () => {

		test('合法区内标记且文本一致时不弹窗', () => {
			assert.strictEqual(shouldConfirmPaste({
				enabled: true,
				stamp: { text: 'hello', origin: PasteGuardOrigin.Workspace, workspaceId: 'ws-1' },
				pastedText: 'hello',
				currentWorkspaceId: 'ws-1',
			}), false);
		});

		test('无标记时弹窗', () => {
			assert.strictEqual(shouldConfirmPaste({
				enabled: true,
				stamp: undefined,
				pastedText: 'hello',
				currentWorkspaceId: 'ws-1',
			}), true);
		});

		test('标记文本与粘贴文本不符时弹窗', () => {
			assert.strictEqual(shouldConfirmPaste({
				enabled: true,
				stamp: { text: 'hello', origin: PasteGuardOrigin.Workspace, workspaceId: 'ws-1' },
				pastedText: 'HELLO',
				currentWorkspaceId: 'ws-1',
			}), true);
		});

		test('标记的 workspaceId 与当前不符时弹窗', () => {
			assert.strictEqual(shouldConfirmPaste({
				enabled: true,
				stamp: { text: 'hello', origin: PasteGuardOrigin.Workspace, workspaceId: 'ws-1' },
				pastedText: 'hello',
				currentWorkspaceId: 'ws-2',
			}), true);
		});

		test('untitled 来源在同一窗口内不弹窗', () => {
			assert.strictEqual(shouldConfirmPaste({
				enabled: true,
				stamp: { text: 'draft', origin: PasteGuardOrigin.InternalUntitled, workspaceId: 'ws-1' },
				pastedText: 'draft',
				currentWorkspaceId: 'ws-2',
			}), false);
		});

		test('设置关闭时不弹窗', () => {
			assert.strictEqual(shouldConfirmPaste({
				enabled: false,
				stamp: undefined,
				pastedText: 'hello',
				currentWorkspaceId: 'ws-1',
			}), false);
		});
	});

	suite('classifyCopyOrigin', () => {

		test('untitled 编辑器', () => {
			assert.strictEqual(classifyCopyOrigin(URI.parse('untitled:Untitled-1'), false), PasteGuardOrigin.InternalUntitled);
		});

		test('工作区内文件', () => {
			assert.strictEqual(classifyCopyOrigin(URI.file('/repo/a.ts'), true), PasteGuardOrigin.Workspace);
		});

		test('工作区外文件不打标', () => {
			assert.strictEqual(classifyCopyOrigin(URI.file('/etc/hosts'), false), undefined);
		});
	});

	suite('buildPastePreview', () => {

		test('普通文本原文展示', () => {
			const preview = buildPastePreview({ text: 'hello world', files: [], resources: [], imageBytes: 0 });
			assert.strictEqual(preview.kind, PastePreviewKind.Text);
			assert.strictEqual(preview.display, 'hello world');
			assert.strictEqual(preview.truncated, false);
		});

		test('超长文本只保留前 50_000 字符并带截断标记', () => {
			const text = 'a'.repeat(PASTE_GUARD_PREVIEW_MAX_CHARS + 100);
			const preview = buildPastePreview({ text, files: [], resources: [], imageBytes: 0 });
			assert.strictEqual(preview.kind, PastePreviewKind.Text);
			assert.strictEqual(preview.display.length, PASTE_GUARD_PREVIEW_MAX_CHARS);
			assert.strictEqual(preview.truncated, true);
		});

		test('纯空白文本显示空内容', () => {
			const preview = buildPastePreview({ text: '  \n\t ', files: [], resources: [], imageBytes: 0 });
			assert.strictEqual(preview.kind, PastePreviewKind.Empty);
			assert.strictEqual(preview.display, '（空内容）');
		});

		test('无文本但有文件时列出文件名且最多 20 个', () => {
			const files = Array.from({ length: 25 }, (_, i) => ({ name: `file-${i}.txt`, type: 'text/plain', size: 1 }));
			const preview = buildPastePreview({ text: '', files, resources: [], imageBytes: 0 });
			assert.strictEqual(preview.kind, PastePreviewKind.Files);
			assert.strictEqual(preview.fileNames.length, PASTE_GUARD_PREVIEW_MAX_FILES);
			assert.strictEqual(preview.fileNames[0], 'file-0.txt');
			assert.strictEqual(preview.totalFileCount, 25);
		});

		test('全部为图片文件时显示图片字节数', () => {
			const preview = buildPastePreview({ text: '', files: [{ name: 'image.png', type: 'image/png', size: 1234 }], resources: [], imageBytes: 0 });
			assert.strictEqual(preview.kind, PastePreviewKind.Image);
			assert.strictEqual(preview.imageBytes, 1234);
			assert.ok(preview.display.includes('1234'));
		});

		test('无文本无文件时回退到资源列表', () => {
			const preview = buildPastePreview({ text: '', files: [], resources: ['a.ts', 'b.ts'], imageBytes: 0 });
			assert.strictEqual(preview.kind, PastePreviewKind.Files);
			assert.deepStrictEqual(preview.fileNames, ['a.ts', 'b.ts']);
		});

		test('只有图片字节时显示图片信息', () => {
			const preview = buildPastePreview({ text: '', files: [], resources: [], imageBytes: 512 });
			assert.strictEqual(preview.kind, PastePreviewKind.Image);
			assert.strictEqual(preview.imageBytes, 512);
		});

		test('完全无内容时显示空内容', () => {
			const preview = buildPastePreview({ text: '', files: [], resources: [], imageBytes: 0 });
			assert.strictEqual(preview.kind, PastePreviewKind.Empty);
			assert.strictEqual(preview.display, '（空内容）');
		});
	});
});
