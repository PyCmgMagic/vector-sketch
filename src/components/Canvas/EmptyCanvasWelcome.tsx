import { ChevronRight, GitBranch, Layers3, Network } from 'lucide-react';
import type { DiagramTemplate } from '../../core/model/types';
import { DIAGRAM_TEMPLATES } from '../../presets/templates';
import { useEditorStore } from '../../store/useEditorStore';

const featured = [
  { id: 'microservices-arch', Icon: Network },
  { id: 'transformer-arch', Icon: Layers3 },
  { id: 'algorithm-flow', Icon: GitBranch },
].flatMap(({ id, Icon }) => {
  const template = DIAGRAM_TEMPLATES.find(item => item.id === id);
  return template ? [{ template, Icon }] : [];
});

const hints = [['R', '矩形'], ['T', '文字'], ['Space', '平移']];

export function EmptyCanvasWelcome({ size }: { size: { width: number; height: number } }) {
  function load(template: DiagramTemplate) {
    const state = useEditorStore.getState();
    state.loadDocument(template.document);
    state.zoomToFit(size.width, size.height);
  }

  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center px-5">
      <section aria-label="从模板开始绘图"
        className="pointer-events-auto w-80 max-w-full rounded-2xl border border-(--border) bg-(--surface)/90 p-4 text-(--ink) shadow-sm backdrop-blur-sm">
        <h2 className="text-base font-semibold">从模板开始绘图</h2>
        <p className="mt-1 text-xs text-(--ink)/75">图构 · 轻量级矢量绘图与学术示意图编辑器</p>
        <div className="my-3 grid gap-1">
          {featured.map(({ template, Icon }) => (
            <button key={template.id} type="button" aria-label={`载入${template.name}`}
              onClick={() => load(template)}
              className="flex min-h-9 items-center gap-2 rounded-lg px-2 text-left text-sm font-medium hover:bg-(--chrome) focus-visible:outline-2 focus-visible:outline-(--primary)">
              <Icon aria-hidden="true" size={16} className="shrink-0 text-(--primary)" />
              {template.name}
              <ChevronRight aria-hidden="true" size={14} className="ml-auto shrink-0 text-(--ink)/60" />
            </button>
          ))}
        </div>
        <ul aria-label="绘图快捷键" className="flex flex-wrap gap-3 border-t border-(--border) pt-3 text-xs text-(--ink)/75">
          {hints.map(([key, label]) => (
            <li key={key} className="flex items-center gap-1">
              <kbd className="rounded border border-(--border) bg-(--chrome) px-1 font-mono">{key}</kbd>{label}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
