import { ClipboardPaste, Copy } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useEditorStore } from '../../store/useEditorStore';
import { canCopyStyle, canPasteStyle, copySelectedStyle, pasteSelectedStyle, useStyleClipboardStore } from '../../store/useStyleClipboardStore';
import { button, Section } from './Fields';

export function StyleClipboardActions() {
  const state = useEditorStore(useShallow(current => ({ document: current.document, selectedIds: current.selectedIds })));
  const snapshot = useStyleClipboardStore(current => current.snapshot);
  if (!state.selectedIds.length) return null;
  return <Section title="样式复用">
    <div className="grid grid-cols-2 gap-2">
      <button type="button" className={button} disabled={!canCopyStyle(state)} onClick={copySelectedStyle}>
        <Copy size={14} aria-hidden="true" />复制样式
      </button>
      <button type="button" className={button} disabled={!canPasteStyle(state, snapshot)} onClick={pasteSelectedStyle}>
        <ClipboardPaste size={14} aria-hidden="true" />粘贴样式
      </button>
    </div>
    <p role="status" aria-label="样式剪贴板" className={snapshot ? 'truncate text-xs opacity-75' : 'sr-only'}
      title={snapshot ? `已复制：${snapshot.sourceName}` : undefined}>{snapshot ? `已复制：${snapshot.sourceName}` : ''}</p>
  </Section>;
}
