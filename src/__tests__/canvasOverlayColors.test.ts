import { afterEach, describe, expect, it, vi } from 'vitest';
import { getCanvasOverlayColors } from '../components/Canvas/canvasOverlayColors';
import { INTERFACE_PALETTES } from '../presets/interfacePalettes';
import { useEditorStore } from '../store/useEditorStore';

function luminance(color: string) {
  const [red, green, blue] = color.match(/[a-f\d]{2}/gi)!.map(channel => parseInt(channel, 16) / 255)
    .map(value => value > 0.04045 ? ((value + 0.055) / 1.055) ** 2.4 : value / 12.92);
  return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}
function contrast(a: string, b: string) {
  const values = [luminance(a), luminance(b)].sort((left, right) => left - right);
  return (values[1] + 0.05) / (values[0] + 0.05);
}

afterEach(() => vi.unstubAllGlobals());

describe('画布覆盖层独立于 UI 主题', () => {
  it.each(INTERFACE_PALETTES)('$name 在深浅 UI 的白纸、深纸及中间灰纸上都达到 3:1', palette => {
    for (const theme of ['light', 'dark'] as const) {
      for (const paper of ['#FFFFFF', '#111111', '#000000', '#777777', '#AAAAAA']) {
        const colors = getCanvasOverlayColors(paper, theme, palette.id);
        expect(contrast(colors.accent, paper), `${palette.id}/${theme}/${paper}`).toBeGreaterThanOrEqual(3);
        expect(contrast(colors.guide, paper)).toBeGreaterThanOrEqual(3);
        expect(contrast(colors.ink, colors.surface), 'HUD text contrast').toBeGreaterThanOrEqual(4.5);
        expect(colors.surface).toBe(paper);
      }
    }
  });

  it('同一张不透明纸不随 UI 深浅主题切换选区色', () => {
    expect(getCanvasOverlayColors('#FFFFFF', 'dark', 'gray')).toEqual(getCanvasOverlayColors('#FFFFFF', 'light', 'gray'));
    expect(getCanvasOverlayColors('#FFFFFF', 'dark', 'gray').accent).toBe('#202020');
    expect(getCanvasOverlayColors('#111111', 'light', 'gray').accent).toBe('#EEEEEE');
  });

  it('透明纸先合成到主题底色，支持短 HEX、alpha HEX 与 RGB 百分比', () => {
    expect(getCanvasOverlayColors('rgba(255, 255, 255, 0.5)', 'dark', 'blue').surface).toBe('#888888');
    expect(getCanvasOverlayColors('rgb(100% 100% 100% / 50%)', 'dark', 'blue').surface).toBe('#888888');
    expect(getCanvasOverlayColors('#0008', 'light', 'iris').surface).toBe('#777777');
    expect(getCanvasOverlayColors('#FFFFFF00', 'dark', 'iris').surface).toBe('#111111');
    expect(getCanvasOverlayColors('transparent', 'light', 'iris').surface).toBe('#FFFFFF');
    expect(getCanvasOverlayColors('currentColor', 'dark', 'iris').surface).toBe('#EEEEEE');
  });

  it('灰度预览按最终纸色计算，但不把操作轮廓一起转灰', () => {
    const colors = getCanvasOverlayColors('#00FF00', 'light', 'iris', true);
    expect(colors.surface).toBe('#B6B6B6');
    expect(contrast(colors.accent, colors.surface)).toBeGreaterThanOrEqual(3);
    expect(colors.accent).not.toBe(colors.surface);
  });

  it('Node 或浏览器禁用 Canvas 时仍有可靠回退', () => {
    vi.stubGlobal('document', undefined);
    expect(getCanvasOverlayColors('white', 'dark', 'ruby').surface).toBe('#FFFFFF');
    vi.stubGlobal('document', { createElement: () => { throw new Error('canvas blocked'); } });
    expect(getCanvasOverlayColors('rgb(17,17,17)', 'light', 'ruby').surface).toBe('#111111');
    expect(getCanvasOverlayColors('invalid color', 'dark', 'ruby').surface).toBe('#111111');
  });

  it('计算不会修改作品、主题、选区或撤销历史', () => {
    const before = useEditorStore.getState();
    const document = JSON.stringify(before.document);
    for (const palette of INTERFACE_PALETTES) getCanvasOverlayColors('#F1F5F980', 'dark', palette.id);
    const after = useEditorStore.getState();
    expect(after.document).toBe(before.document);
    expect(JSON.stringify(after.document)).toBe(document);
    expect(after.history).toBe(before.history);
    expect(after.selectedIds).toBe(before.selectedIds);
  });
});
