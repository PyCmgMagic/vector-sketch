import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { elementInsideFrame, expandFrameSelection, getEditableSelection, getFrameContentIds, normalizeFrameOrder } from '../core/frames/membership';
import { captureFragment } from '../core/fragments/vectorFragment';
import { generateCleanSvg } from '../core/io/exportSvg';
import { cloneElementsWithOffset, createDefaultDocument, createElement } from '../core/model/factory';
import type { CanvasElement, FrameElement } from '../core/model/types';
import { validateDocument } from '../core/model/validator';
import type { EditorStoreState } from '../store/editorStoreTypes';

const node = (id: string, x = 60, frameId?: string): CanvasElement => createElement('rect', {
  id, x, y: 60, width: 60, height: 40, ...(frameId === undefined ? {} : { frameId }),
});
const frame = (id = 'frame'): FrameElement => ({
  ...createElement('frame', { id, x: 0, y: 0, width: 300, height: 200 }), type: 'frame', cornerRadius: 12,
});
const doc = (...elements: CanvasElement[]) => ({ ...createDefaultDocument(), elements });

describe('Frame 数据与片段契约', () => {
  it('旧文件无成员字段保持兼容，合法成员和标签偏移可往返', () => {
    const old = doc(frame(), node('member'));
    expect(validateDocument(old)).toEqual({ ok: true, data: old });
    const arrow = createElement('arrow', { id: 'arrow', x: 0, y: 0, frameId: 'frame', labelOffset: { x: -12, y: 30 } });
    const original = doc(node('member', 60, 'frame'), arrow, frame());
    expect(validateDocument(original)).toEqual({ ok: true, data: original });
    const copies = cloneElementsWithOffset(original.elements, {}).elements;
    const copiedFrame = copies.find(el => el.type === 'frame')!;
    expect(copies[0].frameId).toBe(copiedFrame.id);
    expect(copies.find(el => el.type === 'arrow')).toMatchObject({ frameId: copiedFrame.id, labelOffset: { x: -12, y: 30 } });
    expect(validateDocument(doc(...copies)).ok).toBe(true);
  });

  it('拒绝悬空、非容器、自指和嵌套关系，以及非法偏移', () => {
    for (const elements of [
      [node('member', 60, 'missing')],
      [node('other'), node('member', 60, 'other')],
      [{ ...frame(), frameId: 'frame' }],
      [frame('parent'), { ...frame(), frameId: 'parent' }],
      [{ ...node('member'), frameId: 42 }],
    ]) expect(validateDocument({ ...createDefaultDocument(), elements }).ok).toBe(false);
    for (const labelOffset of [{ x: Infinity, y: 0 }, { x: 10 }, null]) {
      expect(validateDocument(doc({ ...createElement('arrow', { x: 0, y: 0 }), labelOffset } as CanvasElement)).ok).toBe(false);
    }
  });

  it('Frame 捕获包含隐藏/锁定成员；单独复制成员解绑容器', () => {
    const original = doc(node('member', 60, 'frame'), { ...node('hidden', 150, 'frame'), visible: false, locked: true }, frame(), node('outside', 500));
    expect(expandFrameSelection(original.elements, ['frame'])).toEqual(['member', 'hidden', 'frame']);
    expect(getFrameContentIds(original.elements, 'frame', false)).toEqual(['member', 'hidden']);
    const fragment = captureFragment(original, ['frame'])!;
    expect(fragment.elements).toHaveLength(3);
    expect(validateDocument(doc(...fragment.elements)).ok).toBe(true);
    const solo = captureFragment(original, ['member'])!;
    expect(solo.elements[0].frameId).toBeNull();
    expect(original.elements[0].frameId).toBe('frame');
  });

  it('框内纳入按旋转边框的实际区域判断，不能纳入其他Frame', () => {
    const rotated = { ...frame(), width: 200, height: 100, rotation: 90 };
    expect(elementInsideFrame({ ...node('inside'), x: 70, y: 0, width: 40, height: 40 }, rotated)).toBe(true);
    expect(elementInsideFrame({ ...node('outside'), x: 0, y: 10, width: 20, height: 20 }, rotated)).toBe(false);
    expect(elementInsideFrame(frame('inner'), frame())).toBe(false);
  });

  it('规范化边框层次只移动边框，保留其它对象相对顺序且幂等', () => {
    const original = [node('a', 60, 'one'), node('outside'), node('b', 100, 'two'), frame('two'), frame('one')];
    const ordered = normalizeFrameOrder(original);
    expect(ordered.map(el => el.id)).toEqual(['one', 'a', 'outside', 'two', 'b']);
    expect(original.map(el => el.id)).toEqual(['a', 'outside', 'b', 'two', 'one']);
    expect(normalizeFrameOrder(ordered)).toBe(ordered);
  });

  it('编辑选区仅展开可编辑边框，锁定或隐藏边框的成员仍可独立选中', () => {
    const member = node('member', 60, 'frame');
    const locked = { ...node('locked', 150, 'frame'), locked: true };
    const hidden = { ...node('hidden', 200, 'frame'), visible: false };
    const outside = node('outside', 500);
    const ids = (parent: FrameElement, selection: string[]) => getEditableSelection(
      [parent, member, locked, hidden, outside], selection,
    ).map(element => element.id);
    expect(ids(frame(), ['frame', 'outside'])).toEqual(['frame', 'member', 'outside']);
    for (const parent of [{ ...frame(), locked: true }, { ...frame(), visible: false }]) {
      expect(ids(parent, ['frame', 'outside'])).toEqual(['outside']);
      expect(ids(parent, ['frame', 'member', 'locked', 'hidden', 'outside'])).toEqual(['member', 'outside']);
      expect(ids(parent, ['member'])).toEqual(['member']);
    }
  });

  it('直接导出乱序文件先绘制边框，选中容器包含锁定成员且不继承可见性', () => {
    const parent = { ...frame(), locked: true, style: { ...frame().style, fill: '#112233' } };
    const member = { ...node('member', 60, 'frame'), locked: true, style: { ...node('style').style, fill: '#223344' } };
    const outside = { ...node('outside', 500), style: { ...node('style').style, fill: '#334455' } };
    const hidden = { ...node('hidden', 150, 'frame'), visible: false, style: { ...node('style').style, fill: '#445566' } };
    // Export is also a standalone API: the document has not passed through store.loadDocument.
    const original = doc(member, outside, hidden, parent);
    const options = { background: 'transparent', padding: 0 } as const;
    const all = generateCleanSvg(original, [], { ...options, scope: 'all' });
    expect(all.indexOf('fill="#112233"')).toBeGreaterThan(-1);
    expect(all.indexOf('fill="#112233"')).toBeLessThan(all.indexOf('fill="#223344"'));
    expect(all.indexOf('fill="#223344"')).toBeLessThan(all.indexOf('fill="#334455"'));
    expect(all).not.toContain('fill="#445566"');

    const selection = generateCleanSvg(original, ['frame'], { ...options, scope: 'selection' });
    expect(selection).toContain('fill="#112233"');
    expect(selection.indexOf('fill="#112233"')).toBeLessThan(selection.indexOf('fill="#223344"'));
    expect(selection).toContain('fill="#223344"');
    expect(selection).not.toContain('fill="#334455"');
    expect(selection).not.toContain('fill="#445566"');
    const invisibleBoundary = generateCleanSvg(doc(member, { ...parent, visible: false }), ['frame'], { ...options, scope: 'selection' });
    expect(invisibleBoundary).toContain('fill="#223344"');
    expect(invisibleBoundary).not.toContain('fill="#112233"');
    expect(original.elements).toEqual([member, outside, hidden, parent]);
  });
});

describe('Frame 编辑事务', () => {
  let state: () => EditorStoreState;
  const find = (id: string) => state().document.elements.find(el => el.id === id)!;
  beforeEach(async () => {
    vi.useFakeTimers(); vi.resetModules(); vi.stubGlobal('localStorage', undefined);
    state = (await import('../store/useEditorStore')).useEditorStore.getState;
  });
  afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('显式纳入与移出可撤销，并把边框放到成员下方且不扰动其他层次', () => {
    state().loadDocument(doc(node('first'), node('outside', 500), node('second', 150), frame()), { silent: true });
    state().setSelectedIds(['first', 'second']);
    state().assignSelectionToFrame('frame');
    expect(state().document.elements.map(el => el.id)).toEqual(['frame', 'first', 'outside', 'second']);
    expect(find('first').frameId).toBe('frame');
    expect(find('second').frameId).toBe('frame');
    expect(state().history.past).toHaveLength(1);
    state().undo(); expect(find('first').frameId).toBeUndefined();
    state().redo(); state().assignSelectionToFrame(null);
    expect(find('first').frameId).toBeNull();
    state().undo(); expect(find('first').frameId).toBe('frame');
  });

  it('导入和图层排序均保持边框低于成员，受限的置顶不产生无效撤销', () => {
    state().loadDocument(doc(node('member', 60, 'frame'), node('outside', 500), frame()), { silent: true });
    expect(state().document.elements.map(el => el.id)).toEqual(['frame', 'member', 'outside']);
    state().reorderElement('frame', 'front');
    expect(state().document.elements.map(el => el.id)).toEqual(['frame', 'member', 'outside']);
    expect(state().history.past).toHaveLength(0);
    state().reorderElement('member', 'front');
    expect(state().document.elements.map(el => el.id)).toEqual(['frame', 'outside', 'member']);
    state().undo(); expect(state().document.elements.map(el => el.id)).toEqual(['frame', 'member', 'outside']);
    state().redo(); expect(state().document.elements.map(el => el.id)).toEqual(['frame', 'outside', 'member']);
  });

  it('自动纳入只处理框内可见未锁定的自由对象，成员选择可包含边框', () => {
    state().loadDocument(doc(node('free'), { ...node('locked', 130), locked: true }, { ...node('hidden', 190), visible: false },
      node('owned', 80, 'other-frame'), node('outside', 500), frame('other-frame'), frame()), { silent: true });
    state().collectFrameMembers('frame');
    expect(find('free').frameId).toBe('frame');
    expect(find('locked').frameId).toBeUndefined();
    expect(find('hidden').frameId).toBeUndefined();
    expect(find('owned').frameId).toBe('other-frame');
    expect(find('outside').frameId).toBeUndefined();
    expect(find('other-frame').frameId).toBeUndefined();
    state().selectFrameContent('frame', false); expect(state().selectedIds).toEqual(['free']);
    state().selectFrameContent('frame'); expect(state().selectedIds).toEqual(['frame', 'free']);
  });

  it('移动Frame和显式成员只平移一次，隐藏成员跟随，锁定成员保持原位', () => {
    state().loadDocument(doc(frame(), node('member', 60, 'frame'), { ...node('hidden', 140, 'frame'), visible: false },
      { ...node('locked', 200, 'frame'), locked: true }), { silent: true });
    state().setSelectedIds(['frame', 'member']);
    state().moveSelection(30, -10);
    expect(find('frame')).toMatchObject({ x: 30, y: -10 });
    expect(find('member')).toMatchObject({ x: 90, y: 50 });
    expect(find('hidden')).toMatchObject({ x: 170, y: 50 });
    expect(find('locked')).toMatchObject({ x: 200, y: 60 });
    state().undo(); expect(find('member').x).toBe(60);
  });

  it('锁定Frame不能间接移动成员，但成员仍可以单独编辑', () => {
    state().loadDocument(doc({ ...frame(), locked: true }, node('member', 60, 'frame')), { silent: true });
    state().setSelectedIds(['frame']); state().moveSelection(20, 20);
    expect(find('member').x).toBe(60);
    state().setSelectedIds(['member']); state().moveSelection(20, 20);
    expect(find('member')).toMatchObject({ x: 80, y: 80 });
  });

  it('修改Frame坐标携带成员，改变边框尺寸/角度或显式禁止携带则不改成员', () => {
    state().loadDocument(doc(frame(), node('member', 60, 'frame')), { silent: true });
    state().updateElements(['frame'], el => ({ ...el, x: 20 }));
    expect(find('member').x).toBe(80);
    state().updateElements(['frame'], el => ({ ...el, x: 10, width: 320 }));
    expect(find('member').x).toBe(80);
    state().updateElements(['frame'], el => ({ ...el, rotation: 30 }));
    expect(find('member').rotation).toBe(0);
    state().updateElements(['frame'], el => ({ ...el, x: 11 }), { carryFrameMembers: false });
    expect(find('member').x).toBe(80);
  });

  it('连续拖动和对齐同样携带成员，并保持单次撤销', () => {
    state().loadDocument(doc(frame(), node('member', 60, 'frame'), node('outside', -80)), { silent: true });
    state().setSelectedIds(['frame']); state().beginTransaction();
    state().moveSelection(10, 5, { recordHistory: false }); state().moveSelection(10, 5, { recordHistory: false });
    state().commitTransaction(); expect(state().history.past).toHaveLength(1);
    state().undo(); expect(find('member')).toMatchObject({ x: 60, y: 60 });
    state().setSelectedIds(['frame', 'outside']); state().alignSelection('left');
    expect(find('frame').x).toBe(-80); expect(find('member').x).toBe(-20);
    state().undo(); expect(find('member').x).toBe(60);
  });

  it('删除Frame释放全部成员而保留图形及其选择，撤销恢复归属', () => {
    state().loadDocument(doc(frame(), node('member', 60, 'frame'), { ...node('locked', 140, 'frame'), locked: true }), { silent: true });
    state().setSelectedIds(['frame', 'member']);
    state().deleteElements(['frame']);
    expect(state().document.elements.map(el => el.id)).toEqual(['member', 'locked']);
    expect(find('member').frameId).toBeNull(); expect(find('locked').frameId).toBeNull();
    expect(state().selectedIds).toEqual(['member']);
    expect(validateDocument(state().document).ok).toBe(true);
    state().undo(); expect(find('member').frameId).toBe('frame'); expect(find('locked').frameId).toBe('frame');
  });

  it('复刻Frame以及内部剪贴板均包含成员，ID关系独立并可整体撤销', () => {
    state().loadDocument(doc(frame(), node('member', 60, 'frame')), { silent: true });
    state().setSelectedIds(['frame']); state().copySelection(); state().pasteClipboard();
    expect(state().document.elements).toHaveLength(4);
    const copiedFrame = state().document.elements.find(el => el.type === 'frame' && el.id !== 'frame')!;
    expect(state().document.elements.find(el => el.id !== 'member' && el.type === 'rect')?.frameId).toBe(copiedFrame.id);
    state().undo(); expect(state().document.elements).toHaveLength(2);
    state().setSelectedIds(['frame']); state().duplicateSelection();
    expect(state().document.elements).toHaveLength(4);
    expect(validateDocument(state().document).ok).toBe(true);
  });

  it('带成员移动后连接端点仍绑定到对应节点', () => {
    const arrow = createElement('arrow', { id: 'edge', frameId: 'frame', x: 120, y: 80,
      startPoint: { x: 120, y: 80 }, endPoint: { x: 500, y: 80 },
      startBinding: { elementId: 'member', side: 'right' }, endBinding: { elementId: 'outside', side: 'left' } });
    state().loadDocument(doc(frame(), node('member', 60, 'frame'), node('outside', 500), arrow), { silent: true });
    state().setSelectedIds(['frame']); state().moveSelection(30, 10);
    expect(find('edge')).toMatchObject({ startPoint: { x: 150, y: 90 }, endPoint: { x: 500, y: 80 },
      startBinding: { elementId: 'member' }, endBinding: { elementId: 'outside' } });
  });
});
