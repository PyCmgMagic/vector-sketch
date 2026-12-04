import { Download, MousePointer2, PackagePlus, Ungroup } from 'lucide-react';
import { elementInsideFrame, getFrameContentIds } from '../../core/frames/membership';
import type { CanvasElement } from '../../core/model/types';
import { useEditorStore } from '../../store/useEditorStore';
import { openSelectionExport } from '../../store/exportModalScope';
import { button, Disclosure, SelectField } from './Fields';

export function FrameProperties({ selected }: { selected: CanvasElement[] }) {
  const elements = useEditorStore(state => state.document.elements);
  const actions = useEditorStore.getState();
  const single = selected.length === 1 ? selected[0] : undefined;
  if (single?.type === 'frame') {
    const members = getFrameContentIds(elements, single.id, false);
    const selectable = elements.some(el => members.includes(el.id) && el.visible && !el.locked);
    const candidates = elements.filter(el => el.visible && !el.locked && el.frameId == null && elementInsideFrame(el, single));
    return <Disclosure title="容器成员">
      <div className="flex items-center justify-between"><span>成员</span><span className="font-mono tabular-nums">{members.length}</span></div>
      <button type="button" className={button + ' w-full'} disabled={single.locked || !candidates.length}
        onClick={() => actions.collectFrameMembers(single.id)}><PackagePlus size={14} aria-hidden="true" />纳入框内对象</button>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={button} disabled={!selectable} onClick={() => actions.selectFrameContent(single.id, false)}>
          <MousePointer2 size={14} aria-hidden="true" />选择成员</button>
        <button type="button" className={button} onClick={() => actions.selectFrameContent(single.id)}>选择整体</button>
      </div>
      <button type="button" className={button + ' w-full'} onClick={() => {
        actions.setSelectedIds([single.id]); openSelectionExport();
      }}><Download size={14} aria-hidden="true" />导出容器</button>
    </Disclosure>;
  }
  const members = selected.filter(el => el.type !== 'frame');
  const frames = elements.filter(el => el.type === 'frame');
  if (!members.length || (!frames.length && !members.some(el => el.frameId != null))) return null;
  const current = members[0].frameId ?? null;
  const mixed = members.some(el => (el.frameId ?? null) !== current);
  return <Disclosure title="所属容器">
    <label className="grid gap-2">容器
      <SelectField aria-label="所属容器" value={mixed ? 'mixed' : current === null ? 'none' : `frame:${current}`}
        disabled={members.every(el => el.locked)}
        onChange={event => actions.assignSelectionToFrame(event.currentTarget.value === 'none' ? null : event.currentTarget.value.slice(6))}>
        {mixed && <option value="mixed" disabled>多个容器</option>}
        <option value="none">无</option>
        {frames.map(frame => <option key={frame.id} value={`frame:${frame.id}`} disabled={frame.locked}>{frame.name}</option>)}
      </SelectField>
    </label>
    <button type="button" className={button + ' w-full'} disabled={!members.some(el => !el.locked && el.frameId != null)}
      onClick={() => actions.assignSelectionToFrame(null)}><Ungroup size={14} aria-hidden="true" />移出容器</button>
  </Disclosure>;
}
