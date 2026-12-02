import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { captureFragment, cloneFragment, FRAGMENT_TYPE, readClipboardContent, serializeFragment, validateFragment, type VectorFragment } from '../core/fragments/vectorFragment';
import { createDefaultDocument, createElement } from '../core/model/factory';
import type { EditorStoreState } from '../store/editorStoreTypes';

function connectedDocument() {
  return { ...createDefaultDocument(), groups: { g: { id: 'g', name: '流程', collapsed: false } }, elements: [
    createElement('rect', { id: 'a', x: 0, y: 0, groupId: 'g' }),
    createElement('ellipse', { id: 'b', x: 300, y: 0, groupId: 'g' }),
    createElement('arrow', { id: 'edge', x: 120, y: 40, startPoint: { x: 120, y: 40 }, endPoint: { x: 300, y: 40 },
      startBinding: { elementId: 'a', side: 'right' }, endBinding: { elementId: 'b', side: 'left' }, groupId: 'g' }),
  ] };
}

describe('可跨会话交换的矢量片段', () => {
  it('保留内部绑定和分组，解绑选区外目标，同时完全隔离原文档', () => {
    const document = connectedDocument();
    const original = structuredClone(document);
    const fragment = captureFragment(document, ['a', 'edge'])!;
    expect(fragment.elements.find(element => element.type === 'arrow')).toMatchObject({
      startBinding: { elementId: fragment.elements[0].id, side: 'right' }, endBinding: null,
    });
    expect(fragment.elements[0].groupId).not.toBe('g');
    expect(new Set(fragment.elements.map(element => element.groupId)).size).toBe(1);
    fragment.elements[0].style.fill = '#000000';
    expect(document).toEqual(original);
  });

  it('系统纯文本回退可在没有内存剪贴板的新会话还原所有对象', () => {
    const fragment = captureFragment(connectedDocument(), ['a', 'b', 'edge'])!;
    const content = readClipboardContent(serializeFragment(fragment));
    expect(content.kind).toBe('fragment');
    if (content.kind !== 'fragment') throw new Error('Expected vector content');
    const first = cloneFragment(content.fragment, { x: 500, y: 300 });
    const second = cloneFragment(content.fragment, { x: 500, y: 300 });
    expect(new Set([...first.elements, ...second.elements].map(element => element.id)).size).toBe(6);
    expect(first.elements.find(element => element.type === 'arrow')).toMatchObject({
      startBinding: { elementId: first.elements[0].id }, endBinding: { elementId: first.elements[1].id },
    });
  });

  it('保留图片原始比例、标签布局与合法附加数据', () => {
    const document = connectedDocument();
    document.elements[0] = createElement('rect', { id: 'a', x: 0, y: 0, groupId: 'g', label: { text: '步骤', fontSize: 18, fontFamily: 'sans', color: '#000000', padding: 8, maxWidth: 200 } });
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jA1cAAAAASUVORK5CYII=';
    document.elements.push(createElement('image', { id: 'img', x: 10, y: 20, src: png, originalWidth: 640, originalHeight: 480, aspectLocked: true }));
    Object.assign(document.elements[0], { metadata: { tags: ['component'] } });
    const content = readClipboardContent(serializeFragment(captureFragment(document, ['a', 'img'])!));
    expect(content).toMatchObject({ kind: 'fragment', fragment: { elements: [
      { metadata: { tags: ['component'] }, label: { padding: 8, maxWidth: 200 } },
      { type: 'image', src: png, originalWidth: 640, originalHeight: 480, aspectLocked: true },
    ] } });
  });

  it('普通文字、无关 JSON 和空剪贴板不会被当作矢量片段', () => {
    expect(readClipboardContent('外部文字\r\n第二行')).toEqual({ kind: 'text', text: '外部文字\n第二行' });
    expect(readClipboardContent('{"other":true}')).toMatchObject({ kind: 'text' });
    expect(readClipboardContent('  ')).toEqual({ kind: 'empty' });
  });

  it('拒绝损坏、自称片段的不支持版本、危险图片和悬空绑定', () => {
    const fragment = captureFragment(connectedDocument(), ['a', 'b', 'edge'])!;
    expect(readClipboardContent('{"type":"vectordraft-fragment"')).toMatchObject({ kind: 'invalid' });
    expect(readClipboardContent(JSON.stringify({ ...fragment, version: 999 }))).toMatchObject({ kind: 'invalid' });
    expect(readClipboardContent('plain text', true)).toMatchObject({ kind: 'invalid' });
    const edge = fragment.elements.find(element => element.type === 'arrow')!;
    expect(validateFragment({ ...fragment, elements: [edge] }).ok).toBe(false);
    expect(validateFragment({ ...fragment, elements: [{ ...fragment.elements[0], type: 'image', src: 'https://external.invalid/a.png' }] }).ok).toBe(false);
    expect(validateFragment({ ...fragment, elements: [fragment.elements[0], fragment.elements[0]] }).ok).toBe(false);
  });
});

describe('片段插入与系统剪贴板入口', () => {
  let state: () => EditorStoreState;
  beforeEach(async () => {
    vi.useFakeTimers(); vi.resetModules();
    vi.stubGlobal('localStorage', undefined);
    state = (await import('../store/useEditorStore')).useEditorStore.getState;
    vi.stubGlobal('document', { querySelector: () => null });
  });
  afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('插入多元素组件只有一次撤销，源片段与前一文档快照不被改变', () => {
    const fragment = captureFragment(connectedDocument(), ['a', 'b', 'edge'])!;
    const original = structuredClone(fragment);
    const previous = state().document;
    state().insertFragment(fragment, { x: 400, y: 200 });
    expect(state().history.past).toHaveLength(1);
    expect(state().selectedIds).toHaveLength(3);
    expect(previous.elements).toHaveLength(0);
    state().moveSelection(20, 30);
    expect(fragment).toEqual(original);
    state().undo(); state().undo();
    expect(state().document.elements).toHaveLength(0);
    state().redo();
    expect(state().document.elements).toHaveLength(3);
  });

  it('外部普通文本成为可编辑文字，旧内存选区不会被粘贴', async () => {
    state().addElement(createElement('rect', { x: 0, y: 0 })); state().copySelection();
    const { pasteCanvasText } = await import('../hooks/useKeyboardShortcuts');
    expect(pasteCanvasText('来自外部的内容')).toBe(true);
    expect(state().document.elements.map(element => element.type)).toEqual(['rect', 'text']);
    expect(state().document.elements[1]).toMatchObject({ text: '来自外部的内容' });
    expect(pasteCanvasText('')).toBe(false);
    expect(pasteCanvasText('{"type":"vectordraft-fragment","version":2}')).toBe(false);
    expect(state().document.elements).toHaveLength(2);
  });

  it('剪贴板读取失败给出反馈，不使用过期的内存数据', async () => {
    state().addElement(createElement('rect', { x: 0, y: 0 })); state().copySelection();
    vi.stubGlobal('navigator', { clipboard: { readText: vi.fn().mockRejectedValue(new Error('Denied')) } });
    const { pasteCanvasClipboard } = await import('../hooks/useKeyboardShortcuts');
    await pasteCanvasClipboard();
    expect(state().document.elements).toHaveLength(1);
    expect(state().toasts.at(-1)).toMatchObject({ type: 'error', message: expect.stringContaining('Ctrl/⌘+V') });
  });

  it('异步剪贴板读取期间切换文档会放弃粘贴', async () => {
    let resolve!: (text: string) => void;
    vi.stubGlobal('navigator', { clipboard: { readText: () => new Promise<string>(done => { resolve = done; }) } });
    const { pasteCanvasClipboard } = await import('../hooks/useKeyboardShortcuts');
    const pending = pasteCanvasClipboard();
    state().newDocument(); resolve('来自旧文档的异步粘贴'); await pending;
    expect(state().document.elements).toHaveLength(0);
  });

  it('插入独立于未完成的拖拽事务，两个操作能分别撤销', () => {
    state().addElement(createElement('rect', { id: 'existing', x: 0, y: 0 }));
    state().beginTransaction(); state().moveSelection(20, 30);
    const fragment: VectorFragment = { type: FRAGMENT_TYPE, version: 1, elements: [createElement('ellipse', { x: 200, y: 0 })], groups: {} };
    state().insertFragment(fragment);
    state().undo(); expect(state().document.elements).toMatchObject([{ id: 'existing', x: 20, y: 30 }]);
    state().undo(); expect(state().document.elements).toMatchObject([{ id: 'existing', x: 0, y: 0 }]);
  });
});
