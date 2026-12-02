import type { DocumentSnapshot, HistoryState } from '../model/types';

const defaultMaxDepth = 100;

export function cloneSnapshot({ elements, groups }: DocumentSnapshot): DocumentSnapshot {
  return structuredClone({ elements, groups });
}

export function createHistoryState(maxDepth = defaultMaxDepth): HistoryState {
  return {
    past: [],
    future: [],
    pendingSnapshot: null,
    maxDepth: Number.isFinite(maxDepth) ? Math.max(0, Math.floor(maxDepth)) : defaultMaxDepth,
  };
}

function appendSnapshot(
  stack: DocumentSnapshot[],
  snapshot: DocumentSnapshot,
  maxDepth: number,
): DocumentSnapshot[] {
  if (maxDepth === 0) return [];
  const oldest = Math.max(0, stack.length + 1 - maxDepth);
  return [...stack.slice(oldest), cloneSnapshot(snapshot)];
}

export function pushHistory(history: HistoryState, previous: DocumentSnapshot): HistoryState {
  return {
    ...history,
    past: appendSnapshot(history.past, previous, history.maxDepth),
    future: [],
    pendingSnapshot: null,
  };
}

export function beginHistoryTransaction(history: HistoryState, snapshot: DocumentSnapshot): HistoryState {
  if (history.pendingSnapshot !== null) return history;
  return { ...history, pendingSnapshot: cloneSnapshot(snapshot) };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

// Array order is significant for layers and points. Object field order is not.
function equalContent(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (!isRecord(left) || !isRecord(right)) return false;
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) && left.length === right.length
      && left.every((value: unknown, index) => equalContent(value, right[index]));
  }
  // An omitted optional property (e.g. label) and an undefined one serialize identically.
  const leftKeys = Object.keys(left).filter(key => left[key] !== undefined);
  const rightKeys = Object.keys(right).filter(key => right[key] !== undefined);
  return leftKeys.length === rightKeys.length
    && leftKeys.every(key => Object.hasOwn(right, key) && equalContent(left[key], right[key]));
}

export function commitHistoryTransaction(history: HistoryState, current: DocumentSnapshot): HistoryState {
  const previous = history.pendingSnapshot;
  if (previous === null) return history;
  if (equalContent(previous.elements, current.elements) && equalContent(previous.groups, current.groups)) {
    return { ...history, pendingSnapshot: null };
  }
  return pushHistory(history, previous);
}

export function cancelHistoryTransaction(history: HistoryState): {
  history: HistoryState;
  restoreSnapshot: DocumentSnapshot | null;
} {
  if (history.pendingSnapshot === null) return { history, restoreSnapshot: null };
  return {
    history: { ...history, pendingSnapshot: null },
    restoreSnapshot: cloneSnapshot(history.pendingSnapshot),
  };
}

export function undoHistory(history: HistoryState, current: DocumentSnapshot): {
  history: HistoryState;
  snapshot: DocumentSnapshot | null;
} {
  const committed = commitHistoryTransaction(history, current);
  const previous = committed.past.at(-1);
  if (!previous) return { history: committed, snapshot: null };
  return {
    history: {
      ...committed,
      past: committed.past.slice(0, -1),
      future: appendSnapshot(committed.future, current, committed.maxDepth),
    },
    snapshot: cloneSnapshot(previous),
  };
}

export function redoHistory(history: HistoryState, current: DocumentSnapshot): {
  history: HistoryState;
  snapshot: DocumentSnapshot | null;
} {
  const committed = commitHistoryTransaction(history, current);
  const next = committed.future.at(-1);
  if (!next) return { history: committed, snapshot: null };
  return {
    history: {
      ...committed,
      past: appendSnapshot(committed.past, current, committed.maxDepth),
      future: committed.future.slice(0, -1),
    },
    snapshot: cloneSnapshot(next),
  };
}
