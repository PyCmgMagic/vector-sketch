import { useLayoutEffect, useMemo, useRef } from 'react';
import { ChevronDown, ChevronUp, EyeOff, LockKeyhole, Search, X } from 'lucide-react';
import { focusCanvasElement } from '../../commands/canvasNavigation';
import { searchScene, type SearchResult } from '../../core/search/sceneSearch';
import { useEditorStore } from '../../store/useEditorStore';
import { useSceneSearchStore } from '../../store/useSceneSearchStore';

function MatchText({ result }: { result: SearchResult }) {
  const start = Math.max(0, result.matchStart - 20);
  const end = Math.min(result.text.length, result.matchStart + result.matchLength + 45);
  return <span className="break-words whitespace-pre-wrap">{start > 0 && '…'}{result.text.slice(start, result.matchStart)}
    <mark className="rounded-sm bg-(--primary)/15 text-(--primary)">{result.text.slice(result.matchStart, result.matchStart + result.matchLength)}</mark>
    {result.text.slice(result.matchStart + result.matchLength, end)}{end < result.text.length && '…'}</span>;
}

export function SceneSearchPanel() {
  const doc = useEditorStore(state => state.document);
  const query = useSceneSearchStore(state => state.query);
  const activeId = useSceneSearchStore(state => state.activeId);
  const focusRequest = useSceneSearchStore(state => state.focusRequest);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const results = useMemo(() => searchScene(doc, query), [doc, query]);
  const active = results.findIndex(result => result.elementId === activeId);
  useLayoutEffect(() => { input.current?.focus({ preventScroll: true }); }, [focusRequest]);
  useLayoutEffect(() => {
    list.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  function locate(result: SearchResult) {
    useSceneSearchStore.getState().setActiveId(result.elementId);
    focusCanvasElement(result.elementId);
  }
  function step(direction: number) {
    if (!results.length) return;
    const next = active < 0 ? (direction > 0 ? 0 : results.length - 1)
      : (active + direction + results.length) % results.length;
    locate(results[next]);
  }
  return <div className="flex min-h-0 flex-1 flex-col" onKeyDown={event => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === 'Escape') {
      event.preventDefault(); event.stopPropagation();
      useSceneSearchStore.getState().setActiveId(null);
      document.querySelector<SVGSVGElement>('[aria-label="矢量绘图画布"]')?.focus();
    }
  }}>
    <div className="space-y-2 border-b border-(--border) px-3 pb-3">
      <label className="flex min-h-9 items-center gap-2 rounded-md border border-(--border) bg-(--surface) px-2 focus-within:border-(--primary)">
        <Search size={14} aria-hidden="true" className="shrink-0 opacity-65" />
        <input ref={input} type="search" aria-label="查找画布内容" placeholder="查找画布内容" value={query}
          className="min-w-0 flex-1 bg-transparent outline-none" onChange={event => useSceneSearchStore.getState().setQuery(event.target.value)}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === 'Enter' || event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault(); event.stopPropagation();
              step(event.key === 'ArrowUp' || (event.key === 'Enter' && event.shiftKey) ? -1 : 1);
            }
          }} />
        {query && <button type="button" aria-label="清空查找" className="grid size-7 shrink-0 place-items-center rounded hover:bg-(--chrome) focus-visible:outline-2 focus-visible:outline-(--primary)"
          onClick={() => { useSceneSearchStore.getState().setQuery(''); input.current?.focus(); }}><X size={14} /></button>}
      </label>
      <div className="flex items-center justify-between gap-2">
        <span role="status" aria-live="polite">{query.trim() ? `${results.length} 个结果${active >= 0 ? ` · ${active + 1}/${results.length}` : ''}` : '输入文字查找'}</span>
        <div className="flex gap-1">
          {([{ direction: -1, name: '上一个结果', Icon: ChevronUp }, { direction: 1, name: '下一个结果', Icon: ChevronDown }]).map(({ direction, name, Icon }) =>
            <button key={name} type="button" aria-label={name} title={name} disabled={!results.length} onClick={() => step(direction)}
              className="grid size-8 place-items-center rounded border border-(--border) bg-(--surface) hover:bg-(--chrome) focus-visible:outline-2 focus-visible:outline-(--primary) disabled:opacity-35"><Icon size={15} /></button>)}
        </div>
      </div>
    </div>
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
      <ul ref={list} aria-label="画布查找结果" className="space-y-1">
        {results.map(result => <li key={result.elementId}>
          <button type="button" aria-label={`定位 ${result.name}`} aria-pressed={activeId === result.elementId} data-search-result={result.elementId}
            className="grid w-full gap-1 rounded-lg border border-transparent p-2.5 text-left hover:bg-(--surface) focus-visible:outline-2 focus-visible:outline-(--primary) aria-pressed:border-(--primary)/40 aria-pressed:bg-(--surface)"
            onClick={() => locate(result)}>
            <span className="flex items-center gap-1.5 font-medium"><span className="min-w-0 flex-1 truncate">{result.name}</span>
              {!result.visible && <span className="inline-flex items-center gap-1 text-[11px] font-normal"><EyeOff size={12} />隐藏</span>}
              {result.locked && <span className="inline-flex items-center gap-1 text-[11px] font-normal"><LockKeyhole size={12} />锁定</span>}
            </span>
            <span className="text-[11px] opacity-65">{result.fieldLabel}{result.frameName ? ` · ${result.frameName}` : ''}</span>
            <MatchText result={result} />
          </button>
        </li>)}
      </ul>
      {query.trim() && !results.length && <p className="py-5 text-center opacity-65">无匹配内容</p>}
    </div>
  </div>;
}
