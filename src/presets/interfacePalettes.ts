export type InterfaceAccent = 'iris' | 'blue' | 'plum' | 'ruby' | 'amber' | 'gray';

export interface InterfaceColors {
  primary: string;
  primarySoft: string;
  primaryInk: string;
  onPrimary: string;
}

export interface InterfacePalette {
  id: InterfaceAccent;
  name: string;
  light: InterfaceColors;
  dark: InterfaceColors;
}

export const DEFAULT_INTERFACE_ACCENT: InterfaceAccent = 'iris';

// Original sRGB values from https://www.radix-ui.com/colors.
// Blue, Ruby and Amber use step 11 instead of step 9 to support small button text.
export const INTERFACE_PALETTES: readonly InterfacePalette[] = [
  { id: 'iris', name: '鸢尾',
    light: { primary: '#5B5BD6', primarySoft: '#F0F1FE', primaryInk: '#5753C6', onPrimary: '#FFFFFF' },
    dark: { primary: '#B1A9FF', primarySoft: '#202248', primaryInk: '#B1A9FF', onPrimary: '#272962' } },
  { id: 'blue', name: '晴蓝',
    light: { primary: '#0D74CE', primarySoft: '#E6F4FE', primaryInk: '#113264', onPrimary: '#FFFFFF' },
    dark: { primary: '#70B8FF', primarySoft: '#0D2847', primaryInk: '#70B8FF', onPrimary: '#113264' } },
  { id: 'plum', name: '梅紫',
    light: { primary: '#953EA3', primarySoft: '#FBEBFB', primaryInk: '#953EA3', onPrimary: '#FFFFFF' },
    dark: { primary: '#E796F3', primarySoft: '#351A35', primaryInk: '#E796F3', onPrimary: '#53195D' } },
  { id: 'ruby', name: '绯红',
    light: { primary: '#CA244D', primarySoft: '#FEEAED', primaryInk: '#CA244D', onPrimary: '#FFFFFF' },
    dark: { primary: '#FF949D', primarySoft: '#3A141E', primaryInk: '#FF949D', onPrimary: '#64172B' } },
  { id: 'amber', name: '琥珀',
    light: { primary: '#AB6400', primarySoft: '#FFF7C2', primaryInk: '#4F3422', onPrimary: '#FFFFFF' },
    dark: { primary: '#FFCA16', primarySoft: '#302008', primaryInk: '#FFCA16', onPrimary: '#4F3422' } },
  { id: 'gray', name: '石墨',
    light: { primary: '#202020', primarySoft: '#F0F0F0', primaryInk: '#202020', onPrimary: '#FFFFFF' },
    dark: { primary: '#EEEEEE', primarySoft: '#2A2A2A', primaryInk: '#EEEEEE', onPrimary: '#202020' } },
];

export function isInterfaceAccent(value: unknown): value is InterfaceAccent {
  return typeof value === 'string' && INTERFACE_PALETTES.some(palette => palette.id === value);
}
