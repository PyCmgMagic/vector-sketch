import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_INTERFACE_ACCENT, INTERFACE_PALETTES, type InterfaceAccent } from '../presets/interfacePalettes';
import { APPEARANCE_STORAGE_KEY, loadAppearanceAccent, useAppearanceStore } from '../store/useAppearanceStore';
import { useEditorStore } from '../store/useEditorStore';

afterEach(() => {
  vi.unstubAllGlobals();
  useAppearanceStore.setState({ accent: DEFAULT_INTERFACE_ACCENT });
});

describe('独立界面配色偏好', () => {
  it('即时选择并持久保存，下次打开可恢复', () => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
    });
    useAppearanceStore.getState().setAccent('blue');
    expect(useAppearanceStore.getState().accent).toBe('blue');
    expect(JSON.parse(data.get(APPEARANCE_STORAGE_KEY)!)).toEqual({ accent: 'blue' });
    expect(loadAppearanceAccent()).toBe('blue');
  });

  it.each([null, '{', 'null', '[]', '42', '"blue"', '{"accent":"teal"}', '{"accent":null}', '{"accent":{"id":"blue"}}'])(
    '损坏或未知偏好 %s 回退为默认色，不污染状态', raw => {
      vi.stubGlobal('localStorage', { getItem: () => raw });
      expect(loadAppearanceAccent()).toBe(DEFAULT_INTERFACE_ACCENT);
    });

  it('写入失败仍在当前会话生效，存储不可用仍能打开', () => {
    const denied = () => { throw new Error('storage denied'); };
    vi.stubGlobal('localStorage', { getItem: denied, setItem: denied });
    expect(loadAppearanceAccent()).toBe(DEFAULT_INTERFACE_ACCENT);
    expect(() => useAppearanceStore.getState().setAccent('plum')).not.toThrow();
    expect(useAppearanceStore.getState().accent).toBe('plum');
    vi.stubGlobal('localStorage', undefined);
    expect(loadAppearanceAccent()).toBe(DEFAULT_INTERFACE_ACCENT);
  });

  it('拒绝不在白名单中的运行时写入', () => {
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', { setItem });
    useAppearanceStore.getState().setAccent('unknown' as InterfaceAccent);
    expect(useAppearanceStore.getState().accent).toBe(DEFAULT_INTERFACE_ACCENT);
    expect(setItem).not.toHaveBeenCalled();
  });

  it('配色偏好不会改写文档、主题或撤销历史', () => {
    const before = useEditorStore.getState();
    useAppearanceStore.getState().setAccent('ruby');
    const after = useEditorStore.getState();
    expect(after.document).toBe(before.document);
    expect(after.history).toBe(before.history);
  });
});

describe('深浅界面配色可读性', () => {
  function luminance(hex: string) {
    expect(hex).toMatch(/^#[0-9a-f]{6}$/i);
    const channels = [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16) / 255)
      .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  }
  function contrast(a: string, b: string) {
    const left = luminance(a), right = luminance(b);
    return (Math.max(left, right) + 0.05) / (Math.min(left, right) + 0.05);
  }
  it.each(INTERFACE_PALETTES)('$name 的主按钮和选中态文字均达到 4.5:1', palette => {
    for (const colors of [palette.light, palette.dark]) {
      expect(contrast(colors.primaryInk, colors.primarySoft)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors.onPrimary, colors.primary)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
