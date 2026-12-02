import { AnchoredPopover, type AnchoredPopoverProps } from '../Overlays/AnchoredPopover';

export function LibraryPopover(props: Omit<AnchoredPopoverProps, 'className' | 'role' | 'label' | 'id'>) {
  return <AnchoredPopover {...props} />;
}
