import { ArrowUpRight } from 'lucide-react';
import { useMemo } from 'react';
import { generateCleanSvg } from '../../core/io/exportSvg';
import type { DiagramTemplate } from '../../core/model/types';
import { DIAGRAM_TEMPLATES } from '../../presets/templates';
import { useEditorStore } from '../../store/useEditorStore';
import { OverlayDialog } from './ShortcutModal';

function TemplateCard({ template, onLoad }: {
  template: DiagramTemplate;
  onLoad: (template: DiagramTemplate) => void;
}) {
  const preview = useMemo(() => {
    const svg = generateCleanSvg(template.document, [], {
      scope: 'all', background: 'canvas', padding: 16,
    });
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }, [template]);

  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-(--border) bg-(--surface)">
      <div className="border-b border-(--border) p-3" style={{ backgroundColor: template.document.canvas.background }}>
        <img src={preview} alt={`${template.name}预览`} className="h-36 w-full object-contain" />
      </div>
      <div className="flex flex-1 flex-col items-start gap-2 p-4">
        <span className="rounded-md border border-(--border) bg-(--chrome) px-2 py-0.5 text-xs font-medium">
          {template.category}
        </span>
        <h3 className="text-base font-semibold">{template.name}</h3>
        <p className="flex-1 text-sm leading-6 text-(--ink)/75">{template.description}</p>
        <button
          type="button"
          aria-label={`一键载入${template.name}`}
          onClick={() => onLoad(template)}
          className="mt-2 inline-flex min-h-10 items-center gap-2 rounded-md bg-blue-700 px-3.5 text-sm font-medium text-white hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--primary)"
        >
          一键载入 <ArrowUpRight size={16} aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}

export function TemplateModal({ onAfterLoad }: { onAfterLoad?: () => void } = {}) {
  const open = useEditorStore(state => state.templateModalOpen);
  const hasElements = useEditorStore(state => state.document.elements.length > 0);
  if (!open) return null;

  const { loadDocument, setModalOpen, pushToast } = useEditorStore.getState();
  function loadTemplate(template: DiagramTemplate) {
    loadDocument(structuredClone(template.document), { silent: true });
    setModalOpen('template', false);
    onAfterLoad?.();
    pushToast('success', `已载入「${template.name}」`);
  }

  return (
    <OverlayDialog title="模板库" onClose={() => setModalOpen('template', false)} className="max-w-5xl">
      <div className="space-y-4 p-4 sm:p-6">
        {hasElements && (
          <p className="text-sm text-(--ink)/75">载入模板会替换当前文档。如需保留，请先保存。</p>
        )}
        <div className="grid gap-4 md:grid-cols-3">
          {DIAGRAM_TEMPLATES.map(template => (
            <TemplateCard key={template.id} template={template} onLoad={loadTemplate} />
          ))}
        </div>
      </div>
    </OverlayDialog>
  );
}
