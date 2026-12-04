import { elementFocusBounds } from '../../commands/canvasNavigation';
import { searchScene } from '../../core/search/sceneSearch';
import { useEditorStore } from '../../store/useEditorStore';
import { useSceneSearchStore } from '../../store/useSceneSearchStore';

export function SearchHighlight() {
  const doc = useEditorStore(state => state.document);
  const tab = useEditorStore(state => state.leftPanelTab);
  const zoom = useEditorStore(state => state.viewport.zoom);
  const query = useSceneSearchStore(state => state.query);
  const id = useSceneSearchStore(state => state.activeId);
  if (tab !== 'search' || !id || !searchScene(doc, query).some(result => result.elementId === id)) return null;
  const element = doc.elements.find(item => item.id === id);
  if (!element) return null;
  const bounds = elementFocusBounds(element, doc.elements);
  const gap = 7 / zoom;
  return <rect data-search-highlight={id} x={bounds.x - gap} y={bounds.y - gap}
    width={bounds.width + gap * 2} height={bounds.height + gap * 2} rx={3 / zoom}
    fill="none" stroke="var(--canvas-accent)" strokeWidth={2 / zoom} strokeDasharray={`${4 / zoom} ${3 / zoom}`} pointerEvents="none" />;
}
