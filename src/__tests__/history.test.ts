import { describe, expect, it } from 'vitest';
import {
  beginHistoryTransaction,
  cancelHistoryTransaction,
  cloneSnapshot,
  commitHistoryTransaction,
  createHistoryState,
  pushHistory,
  redoHistory,
  undoHistory,
} from '../core/history/historyStack';
import type { DocumentSnapshot, ElementGroup, FreehandElement } from '../core/model/types';

function snapshot(x: number) {
  const stroke: FreehandElement = {
    id: 'stroke', type: 'freehand', name: '画笔', groupId: 'g',
    x, y: 2, width: 10, height: 8, rotation: 0, locked: false, visible: true,
    style: { stroke: '#334155', fill: 'none', strokeWidth: 2, strokeDash: 'solid', opacity: 1 },
    points: [{ x: 0, y: 0 }, { x: 10, y: 8 }],
  };
  const group: ElementGroup = { id: 'g', name: '实验组', collapsed: false };
  return {
    elements: [stroke],
    groups: { g: group },
  } satisfies DocumentSnapshot;
}

describe('历史快照', () => {
  it('仅保留元素与分组，隔离样式、点列与分组元数据', () => {
    const source = { ...snapshot(1), viewport: { zoom: 2 } };
    const copy = cloneSnapshot(source);
    source.elements[0].points[0].x = 99;
    source.elements[0].style.opacity = 0;
    source.groups.g.name = '已改名';
    expect(copy).toEqual(snapshot(1));
  });

  it('入栈后修改原文档不会污染记录，旧历史状态仍可复用', () => {
    const initial = createHistoryState();
    const source = snapshot(2);
    const saved = pushHistory(initial, source);
    source.elements.length = 0;
    source.groups.g.collapsed = true;
    expect(saved.past).toEqual([snapshot(2)]);
    expect(initial.past).toEqual([]);
  });

  it('默认仅保留最新 100 条记录，并能撤销到最早保留项', () => {
    let history = createHistoryState();
    for (let index = 0; index < 103; index++) {
      history = pushHistory(history, snapshot(index));
    }
    expect(history.maxDepth).toBe(100);
    expect(history.past).toHaveLength(100);
    let current: DocumentSnapshot = snapshot(103);
    for (let index = 102; index >= 3; index--) {
      const result = undoHistory(history, current);
      expect(result.snapshot).toEqual(snapshot(index));
      current = result.snapshot!;
      history = result.history;
    }
    expect(undoHistory(history, current).snapshot).toBeNull();
  });

  it('按指定深度裁剪，深度为零时关闭历史记录', () => {
    const one = pushHistory(pushHistory(createHistoryState(1), snapshot(0)), snapshot(1));
    expect(one.past).toEqual([snapshot(1)]);
    const disabled = commitHistoryTransaction(beginHistoryTransaction(createHistoryState(0), snapshot(0)), snapshot(1));
    expect(disabled.past).toHaveLength(0);
    expect(disabled.pendingSnapshot).toBeNull();
  });
});

describe('撤销与重做', () => {
  it('空栈与未开启的事务都能安全返回', () => {
    const initial = createHistoryState();
    const current = snapshot(1);
    expect(undoHistory(initial, current)).toEqual({ history: initial, snapshot: null });
    expect(redoHistory(initial, current)).toEqual({ history: initial, snapshot: null });
    expect(commitHistoryTransaction(initial, current)).toBe(initial);
    expect(cancelHistoryTransaction(initial)).toEqual({ history: initial, restoreSnapshot: null });
  });

  it('多步撤销和重做按编辑顺序往返，返回的快照与旧栈隔离', () => {
    const saved = pushHistory(pushHistory(createHistoryState(), snapshot(0)), snapshot(1));
    const current = snapshot(2);
    const undoOne = undoHistory(saved, current);
    expect(undoOne.snapshot).toEqual(snapshot(1));
    current.elements[0].x = 77;
    undoOne.snapshot!.elements[0].x = 66;
    expect(saved.past[1]).toEqual(snapshot(1));
    const undoTwo = undoHistory(undoOne.history, snapshot(1));
    expect(undoTwo.snapshot).toEqual(snapshot(0));
    const redoOne = redoHistory(undoTwo.history, snapshot(0));
    expect(redoOne.snapshot).toEqual(snapshot(1));
    const redoTwo = redoHistory(redoOne.history, snapshot(1));
    expect(redoTwo.snapshot).toEqual(snapshot(2));
    redoTwo.snapshot!.groups.g.collapsed = true;
    expect(redoOne.history.future[0]).toEqual(snapshot(2));
    expect(redoTwo.history).toEqual(saved);
  });

  it('撤销后写入新分支立即清空重做栈', () => {
    const saved = pushHistory(createHistoryState(), snapshot(0));
    const undone = undoHistory(saved, snapshot(1));
    const branch = pushHistory(undone.history, snapshot(0));
    expect(branch.future).toEqual([]);
    expect(redoHistory(branch, snapshot(5)).snapshot).toBeNull();
    expect(undone.history.future).toEqual([snapshot(1)]);
  });
});

describe('手势事务', () => {
  it('重复开启保留首次起点，多次移动仅形成一条撤销记录', () => {
    const document = snapshot(0);
    const begun = beginHistoryTransaction(createHistoryState(), document);
    document.elements[0].x = 5;
    const resumed = beginHistoryTransaction(begun, document);
    document.elements[0].x = 10;
    const committed = commitHistoryTransaction(resumed, document);
    expect(committed.past).toEqual([snapshot(0)]);
    expect(committed.pendingSnapshot).toBeNull();
    expect(undoHistory(committed, document).snapshot).toEqual(snapshot(0));
    expect(commitHistoryTransaction(committed, document)).toBe(committed);
  });

  it('属性插入顺序或文档外围设置变化不入栈，保留已有重做分支', () => {
    const current = snapshot(0);
    const origin = { ...current, name: '旧文档' };
    const history = undoHistory(pushHistory(createHistoryState(), current), snapshot(1)).history;
    const begun = beginHistoryTransaction(history, origin);
    const reordered = {
      groups: { g: { collapsed: false, name: '实验组', id: 'g' } },
      elements: cloneSnapshot(current).elements,
      name: '新文档',
    };
    expect(commitHistoryTransaction(begun, reordered)).toEqual(history);
  });

  it('提交仅更新分组的事务后清空已有重做分支', () => {
    const current = snapshot(0);
    const undone = undoHistory(pushHistory(createHistoryState(), current), snapshot(1));
    const begun = beginHistoryTransaction(undone.history, current);
    current.groups.g.collapsed = true;
    const committed = commitHistoryTransaction(begun, current);
    expect(committed.past).toEqual([snapshot(0)]);
    expect(committed.future).toEqual([]);
  });

  it('图层数组或局部点列顺序改变会产生记录', () => {
    const current = snapshot(0);
    current.elements.push({ ...current.elements[0], id: 'other' });
    const begun = beginHistoryTransaction(createHistoryState(), current);
    const reordered = cloneSnapshot(current);
    reordered.elements.reverse();
    expect(commitHistoryTransaction(begun, reordered).past).toEqual([current]);
    current.elements[0].points.reverse();
    expect(commitHistoryTransaction(begun, current).past).toHaveLength(1);
  });

  it('取消返回独立的起始快照，保留原有撤销和重做记录', () => {
    const saved = pushHistory(pushHistory(createHistoryState(), snapshot(0)), snapshot(1));
    const history = undoHistory(saved, snapshot(2)).history;
    const current = snapshot(1);
    const begun = beginHistoryTransaction(history, current);
    current.groups.g.name = '临时名称';
    const canceled = cancelHistoryTransaction(begun);
    expect(canceled.history).toEqual(history);
    expect(canceled.restoreSnapshot).toEqual(snapshot(1));
    canceled.restoreSnapshot!.elements.length = 0;
    expect(begun.pendingSnapshot).toEqual(snapshot(1));
  });

  it('事务进行中撤销也能回到手势起点，再重做可恢复该手势', () => {
    const begun = beginHistoryTransaction(createHistoryState(), snapshot(0));
    const undone = undoHistory(begun, snapshot(8));
    expect(undone.snapshot).toEqual(snapshot(0));
    expect(undone.history.pendingSnapshot).toBeNull();
    expect(redoHistory(undone.history, snapshot(0)).snapshot).toEqual(snapshot(8));
  });
});
