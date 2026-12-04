import { useLayoutEffect } from 'react';
import { useCommandPaletteStore } from '../../store/useCommandPaletteStore';

function completePendingClose(restoreFocus: boolean) {
  const state = useCommandPaletteStore.getState();
  if (!state.mounted) return;
  const anchor = state.anchor;
  state.completeClose();
  if (restoreFocus && anchor?.isConnected && !anchor.disabled) anchor.focus({ preventScroll: true });
}

/** Keep opening cancellable before the lazy menu can install its own listeners. */
export function PendingCommandPalette() {
  const closing = useCommandPaletteStore(state => state.closing);

  useLayoutEffect(() => {
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return;
      if (!useCommandPaletteStore.getState().mounted) return;
      event.preventDefault(); event.stopImmediatePropagation();
      completePendingClose(true);
    }
    function outside(event: PointerEvent | FocusEvent) {
      const { anchor } = useCommandPaletteStore.getState();
      if (event.target instanceof Node && !anchor?.contains(event.target)) completePendingClose(false);
    }
    window.addEventListener('keydown', escape, true);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    return () => {
      window.removeEventListener('keydown', escape, true);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside);
    };
  }, []);

  useLayoutEffect(() => {
    const state = useCommandPaletteStore.getState();
    if (closing && state.closing) completePendingClose(state.restoreFocus);
  }, [closing]);

  return null;
}
