import { Check, ClipboardPaste, Copy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useEditorStore } from '../../store/useEditorStore';
import { canCopyStyle, canPasteStyle, copySelectedStyle, pasteSelectedStyle, useStyleClipboardStore } from '../../store/useStyleClipboardStore';
import { IconButton } from '../UI/IconButton';

export function StyleClipboardActions() {
  const state = useEditorStore(useShallow(current => ({ document: current.document, selectedIds: current.selectedIds })));
  const snapshot = useStyleClipboardStore(current => current.snapshot);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => { clearTimeout(timer.current); }, []);
  function copy() {
    if (!copySelectedStyle()) return;
    clearTimeout(timer.current);
    setCopied(true);
    timer.current = setTimeout(() => setCopied(false), 1500);
  }
  if (!state.selectedIds.length) return null;
  return <div role="group" aria-label="样式复用" className="flex shrink-0 items-center gap-0.5">
    <IconButton label="复制样式" icon={copied ? Check : Copy} shortcut="Ctrl/⌘+Alt+C"
      disabled={!canCopyStyle(state)} onClick={copy} className={copied ? 'text-(--primary)' : ''} />
    <IconButton label="粘贴样式" icon={ClipboardPaste} shortcut="Ctrl/⌘+Alt+V"
      disabled={!canPasteStyle(state, snapshot)} onClick={pasteSelectedStyle} />
    <span role="status" aria-label="样式剪贴板" className="sr-only">{snapshot ? `已复制：${snapshot.sourceName}` : ''}</span>
  </div>;
}
