import type { ColorPalette } from '../core/model/types'

export const COLOR_PALETTES: ColorPalette[] = [
  {
    id: 'academic-slate',
    name: '论文蓝灰（Academic Slate）',
    description: '学位论文、系统架构图',
    swatches: [
      { name: '靛蓝', stroke: '#1E3A8A', fill: '#DBEAFE', textColor: '#172554' },
      { name: '石板灰', stroke: '#334155', fill: '#F1F5F9', textColor: '#1E293B' },
      { name: '青绿', stroke: '#0F766E', fill: '#CCFBF1', textColor: '#134E4A' },
      { name: '琥珀', stroke: '#B45309', fill: '#FEF3C7', textColor: '#78350F' },
    ],
  },
  {
    id: 'nature-vivid',
    name: '科研高对比（Nature Vivid）',
    description: '实验原理、模块对比',
    swatches: [
      { name: '钴蓝', stroke: '#2563EB', fill: '#EFF6FF', textColor: '#1E3A8A' },
      { name: '朱红', stroke: '#DC2626', fill: '#FEF2F2', textColor: '#991B1B' },
      { name: '祖母绿', stroke: '#059669', fill: '#ECFDF5', textColor: '#065F46' },
      { name: '紫罗兰', stroke: '#7C3AED', fill: '#F5F3FF', textColor: '#5B21B6' },
    ],
  },
  {
    id: 'minimal-ink',
    name: '极简墨线（Minimal Ink）',
    description: '黑白打印、算法流程',
    swatches: [
      { name: '白纸墨线', stroke: '#0F172A', fill: '#FFFFFF', textColor: '#0F172A' },
      { name: '浅灰', stroke: '#334155', fill: '#F8FAFC', textColor: '#1E293B' },
      { name: '冷灰', stroke: '#475569', fill: '#E2E8F0', textColor: '#0F172A' },
      { name: '空心墨线', stroke: '#0F172A', fill: 'none', textColor: '#0F172A' },
    ],
  },
  {
    id: 'pastel-studio',
    name: '柔和演示（Pastel Studio）',
    description: '课程答辩、PPT 插图',
    swatches: [
      { name: '淡紫', stroke: '#4F46E5', fill: '#EEF2FF', textColor: '#3730A3' },
      { name: '蔷薇', stroke: '#DB2777', fill: '#FDF2F8', textColor: '#9D174D' },
      { name: '蜂蜜', stroke: '#D97706', fill: '#FFFBEB', textColor: '#78350F' },
      { name: '湖蓝', stroke: '#0891B2', fill: '#ECFEFF', textColor: '#155E75' },
    ],
  },
  {
    id: 'radix-studio',
    name: '鸢尾灰（Radix Studio）',
    description: '取自 Radix Colors 的 Iris、Gray、Plum、Violet 色阶，组合适配工程图',
    swatches: [
      { name: '鸢尾', stroke: '#5B5BD6', fill: '#F0F1FE', textColor: '#272962' },
      { name: '灰墨', stroke: '#646464', fill: '#F0F0F0', textColor: '#202020' },
      { name: '梅紫', stroke: '#953EA3', fill: '#FBEBFB', textColor: '#53195D' },
      { name: '雾紫', stroke: '#6550B9', fill: '#F4F0FE', textColor: '#2F265F' },
    ],
  },
  {
    id: 'happy-hues-12',
    name: '午夜玫瑰（Happy Hues 12）',
    description: '取自 Happy Hues 第 12 套色卡，原始色值重新配对用于报告插图',
    swatches: [
      { name: '雾紫蓝', stroke: '#232946', fill: '#B8C1EC', textColor: '#232946' },
      { name: '玫瑰粉', stroke: '#232946', fill: '#EEBBC3', textColor: '#232946' },
      { name: '午夜蓝', stroke: '#121629', fill: '#232946', textColor: '#FFFFFE' },
      { name: '瓷白', stroke: '#232946', fill: '#FFFFFE', textColor: '#232946' },
    ],
  },
  {
    id: 'radix-blueprint',
    name: '晴蓝工程（Radix Blueprint）',
    description: 'Radix Blue、Indigo 与 Gray 原始色阶，适合系统结构与技术文档',
    swatches: [
      { name: '晴蓝', stroke: '#0D74CE', fill: '#E6F4FE', textColor: '#113264' },
      { name: '靛青蓝', stroke: '#3A5BC7', fill: '#EDF2FE', textColor: '#1F2D5C' },
      { name: '雾白', stroke: '#646464', fill: '#F9F9F9', textColor: '#202020' },
      { name: '深蓝', stroke: '#113264', fill: '#113264', textColor: '#FFFFFF' },
    ],
  },
  {
    id: 'radix-signal',
    name: '蓝红对照（Radix Signal）',
    description: 'Radix Blue、Ruby、Amber 与 Gray 原始色阶，适合方案对比与状态分组',
    swatches: [
      { name: '蓝色', stroke: '#0D74CE', fill: '#E6F4FE', textColor: '#113264' },
      { name: '绯红', stroke: '#CA244D', fill: '#FEEAED', textColor: '#64172B' },
      { name: '琥珀', stroke: '#AB6400', fill: '#FFF7C2', textColor: '#4F3422' },
      { name: '中性灰', stroke: '#646464', fill: '#F0F0F0', textColor: '#202020' },
    ],
  },
  {
    id: 'radix-editorial',
    name: '琥珀纸稿（Radix Editorial）',
    description: 'Radix Amber、Gray 与 Ruby 原始色阶，适合汇报重点与黑白层级',
    swatches: [
      { name: '炭黑', stroke: '#202020', fill: '#202020', textColor: '#FFFFFF' },
      { name: '纸白', stroke: '#646464', fill: '#FCFCFC', textColor: '#202020' },
      { name: '琥珀纸', stroke: '#AB6400', fill: '#FFF7C2', textColor: '#4F3422' },
      { name: '浅玫瑰', stroke: '#CA244D', fill: '#FFF7F8', textColor: '#64172B' },
    ],
  },
]
