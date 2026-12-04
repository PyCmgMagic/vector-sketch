import { expect, it } from 'vitest';
import { filenameForDownload } from '../core/io/filename';

it.each([
  ['架构 / 方案. ', '架构  方案'],
  ['CON', '_CON'],
  ['COM1.会议', '_COM1.会议'],
  ['？😀 v2', '？😀 v2'],
  ['<>...', '未命名示意图'],
])('把 %s 转为跨平台下载文件名', (name, expected) => {
  expect(filenameForDownload(name)).toBe(expected);
});
