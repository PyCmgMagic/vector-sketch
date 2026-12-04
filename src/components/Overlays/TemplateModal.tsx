import { ArrowUpRight } from 'lucide-react';
import { useState } from 'react';
import { generateCleanSvg } from '../../core/io/exportSvg';
import type { DiagramTemplate } from '../../core/model/types';
import { DIAGRAM_TEMPLATES } from '../../presets/templates';
import { useEditorStore } from '../../store/useEditorStore';
import { OverlayDialog } from './ShortcutModal';

const categoryCounts = new Map([['全部', DIAGRAM_TEMPLATES.length]]);
for (const { category } of DIAGRAM_TEMPLATES) {
  categoryCounts.set(category, (categoryCounts.get(category) ?? 0) + 1);
}

const previews = new Map<string, string>();

function templatePreview(template: DiagramTemplate): string {
  const cached = previews.get(template.id);
  if (cached) return cached;
  const svg = generateCleanSvg(template.document, [], { scope: 'all', background: 'canvas', padding: 16 });
  const preview = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  previews.set(template.id, preview);
  return preview;
}

function TemplateCard({ template, onLoad }: {
  template: DiagramTemplate;
  onLoad: (template: DiagramTemplate) => void;
}) {
  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-(--border) bg-(--surface)">
      <div className="border-b border-(--border) bg-white p-3">
        <img src={templatePreview(template)} loading="lazy" decoding="async" alt={`${template.name}预览`} className="h-36 w-full object-contain" />
      </div>
      <div className="flex flex-1 flex-col items-start gap-2 p-4">
        <span className="rounded-md border border-(--border) bg-(--chrome) px-2 py-0.5 text-xs font-medium">
          {template.category}
        </span>
        <h3 className="text-base font-semibold">{template.name}</h3>
        <p className="text-sm leading-6 text-(--ink)/75">{template.description}</p>
        <button
          type="button"
          aria-label={`一键载入${template.name}`}
          onClick={() => onLoad(template)}
          className="mt-auto inline-flex min-h-10 items-center gap-2 rounded-lg bg-(--primary) px-3.5 text-sm font-medium text-(--on-primary) hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--primary)"
        >
          一键载入 <ArrowUpRight size={16} aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}

type TemplateModalProps = { onAfterLoad?: () => void };

function TemplateLibrary({ onAfterLoad }: TemplateModalProps) {
  const [category, setCategory] = useState('全部');
  const hasElements = useEditorStore(state => state.document.elements.length > 0);
  const templates = DIAGRAM_TEMPLATES.filter(template => category === '全部' || template.category === category);

  const { loadDocument, setModalOpen } = useEditorStore.getState();
  function loadTemplate(template: DiagramTemplate) {
    loadDocument(structuredClone(template.document));
    if (!useEditorStore.getState().templateModalOpen) onAfterLoad?.();
  }

  return (
    <OverlayDialog title="模板库" onClose={() => setModalOpen('template', false)} className="max-w-5xl">
      <div className="space-y-4 p-4 sm:p-6">
        {hasElements && (
          <p className="rounded-lg border border-(--border) bg-(--chrome) px-3 py-2 text-sm text-(--ink)/80">
            载入模板将替换当前画布，随时可按 Ctrl+Z 撤销恢复
          </p>
        )}
        <div role="group" aria-label="模板分类" className="flex flex-wrap gap-2">
          {Array.from(categoryCounts, ([name, count]) => (
            <button key={name} type="button" aria-pressed={name === category} onClick={() => setCategory(name)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-(--border) px-3 text-sm font-medium hover:bg-(--chrome) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--primary) aria-pressed:border-(--primary) aria-pressed:bg-(--primary)/10 aria-pressed:text-(--primary)">
              {name} <span className="tabular-nums">{count}</span>
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {templates.map(template => (
            <TemplateCard key={template.id} template={template} onLoad={loadTemplate} />
          ))}
        </div>
      </div>
    </OverlayDialog>
  );
}

export function TemplateModal(props: TemplateModalProps = {}) {
  const open = useEditorStore(state => state.templateModalOpen);
  return open ? <TemplateLibrary {...props} /> : null;
}
