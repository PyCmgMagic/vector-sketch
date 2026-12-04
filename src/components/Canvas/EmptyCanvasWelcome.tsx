import { ChevronRight, GitBranch, Layers3, Network, LayoutTemplate } from 'lucide-react';
import type { DiagramTemplate } from '../../core/model/types';
import { DIAGRAM_TEMPLATES } from '../../presets/templates';
import { useEditorStore } from '../../store/useEditorStore';
import { fitCanvas } from './fitCanvas';

const featured = [
  { id: 'microservices-arch', Icon: Network },
  { id: 'transformer-arch', Icon: Layers3 },
  { id: 'algorithm-flow', Icon: GitBranch },
].flatMap(({ id, Icon }) => {
  const template = DIAGRAM_TEMPLATES.find(item => item.id === id);
  return template ? [{ template, Icon }] : [];
});

export function EmptyCanvasWelcome({ size }: { size: { width: number; height: number } }) {
  function load(template: DiagramTemplate) {
    const state = useEditorStore.getState();
    state.loadDocument(template.document);
    fitCanvas(size.width, size.height);
  }

  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center px-5">
      <section aria-label="从模板开始绘图"
        className="pointer-events-auto w-64 max-w-full text-(--ink)">
        <h2 className="mb-3 px-3 text-xs font-medium text-(--muted)">从模板开始绘图</h2>
        <div className="grid gap-1 rounded-xl bg-(--surface)/95 p-1">
          {featured.map(({ template, Icon }) => (
            <button key={template.id} type="button" aria-label={`载入${template.name}`}
              onClick={() => load(template)}
              className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-left text-sm hover:bg-(--hover) focus-visible:outline-2 focus-visible:outline-(--primary)">
              <Icon aria-hidden="true" size={17} strokeWidth={1.6} className="shrink-0 text-(--muted)" />
              <span className="min-w-0 flex-1 truncate">{template.name}</span>
              <ChevronRight aria-hidden="true" size={14} className="ml-auto shrink-0 text-(--ink)/60" />
            </button>
          ))}
          <button type="button" aria-label="浏览全部模板" onClick={() => useEditorStore.getState().setModalOpen('template', true)}
            className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-left text-sm text-(--muted) hover:bg-(--hover) focus-visible:outline-2 focus-visible:outline-(--primary)">
            <LayoutTemplate size={17} strokeWidth={1.6} aria-hidden="true" />全部模板
          </button>
        </div>
      </section>
    </div>
  );
}
