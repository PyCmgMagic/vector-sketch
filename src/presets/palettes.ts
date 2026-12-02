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
]
