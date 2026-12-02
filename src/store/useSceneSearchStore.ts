import { create } from 'zustand';
import { useEditorStore } from './useEditorStore';

export const useSceneSearchStore = create<{
  query: string; activeId: string | null; focusRequest: number;
  setQuery: (query: string) => void;
  setActiveId: (id: string | null) => void;
}>(set => ({
  query: '', activeId: null, focusRequest: 0,
  setQuery: query => set({ query, activeId: null }),
  setActiveId: activeId => set({ activeId }),
}));

export function openSceneSearch() {
  const state = useEditorStore.getState();
  if (window.matchMedia('(max-width: 767px)').matches) state.setPanelOpen('right', false);
  state.setLeftPanelTab('search');
  state.setPanelOpen('left', true);
  useSceneSearchStore.setState(previous => ({ focusRequest: previous.focusRequest + 1 }));
}

useEditorStore.subscribe((state, previous) => {
  if (state.documentSession !== previous.documentSession) useSceneSearchStore.setState({ query: '', activeId: null });
});
