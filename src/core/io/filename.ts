export function filterFilename(value: string) {
  return value.replace(/[<>:"/\\|?*\p{Cc}]/gu, '');
}

export function filenameForDownload(value: string) {
  const base = filterFilename(value).trim().replace(/[. ]+$/u, '') || '未命名示意图';
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(base) ? '_' + base : base;
}
