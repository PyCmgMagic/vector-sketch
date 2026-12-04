import { useState } from 'react';
import { flushSync } from 'react-dom';
import { useEditorStore } from '../../store/useEditorStore';
import { OverlayDialog } from './ShortcutModal';
import { fitCanvas } from '../Canvas/fitCanvas';

const example = `flowchart LR
  A(收到申请) --> B{资料齐全？}
  B -->|是| C[(归档)]
  B -->|否| D[补充资料]`;

export function MermaidModal({ getCanvasSize }: { getCanvasSize: () => { width: number; height: number } }) {
  const [source, setSource] = useState('');
  const [error, setError] = useState('');
  const store = useEditorStore.getState;
  const close = () => store().setModalOpen('mermaid', false);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    try {
      // Measure the free canvas area after the newly selected graph's inspector mounts.
      const added = flushSync(() => store().importFlowchart(source));
      const { width, height } = getCanvasSize();
      if (width && height) fitCanvas(width, height, added);
      close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '无法导入流程图');
    }
  }
  return <OverlayDialog title="导入 Mermaid" onClose={close} className="max-w-xl">
    <form className="grid gap-4 p-5" onSubmit={submit}>
      <label className="grid gap-2 text-sm font-medium">
        Mermaid 流程图代码
        <textarea value={source} spellCheck={false} rows={9} placeholder={example}
          aria-invalid={!!error} aria-describedby={error ? 'mermaid-error' : 'mermaid-syntax'}
          onChange={event => { setSource(event.target.value); setError(''); }}
          className="w-full resize-y rounded-lg border border-(--border) bg-(--chrome) p-3 font-mono text-sm" />
      </label>
      <p id="mermaid-syntax" className="text-xs">支持 TD（从上到下）、LR（从左到右）、四种节点以及带标签的箭头。</p>
      {error && <p id="mermaid-error" role="alert" className="text-sm font-medium text-red-600">{error}</p>}
      <div className="flex items-center justify-between gap-3">
        <button type="button" className="text-sm underline" onClick={() => { setSource(example); setError(''); }}>使用示例</button>
        <button type="submit" disabled={!source.trim()} className="rounded-lg bg-(--primary) px-4 py-2 text-sm font-semibold text-(--on-primary) disabled:opacity-50">
          导入到画布
        </button>
      </div>
    </form>
  </OverlayDialog>;
}
