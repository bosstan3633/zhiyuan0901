/**
 * V4.9.0 · 画像派生索引的统一入口（带记忆层）。
 *
 * 为什么单独一个文件而不是把 `memoIndex` 塞进四个 builder 里：四个 builder 是**纯函数**，
 * 被回归分片、导出、诊断脚本直接调用，行为必须保持「给什么数据算什么结果」；
 * 记忆层只属于视图层，故另开一层，视图侧改用这里，原 builder 一行不动。
 *
 * 收益（实测口径见 `docs/交付说明_V4.9.0_*.md`）：
 * - `useCardAnalysis` 与 `useProfileInsights` 不再各建一份 `buildTaskEvidence`；
 * - 三个详情抽屉不再为取一张卡的 O(1) 数据各重建一次 `buildFocusUsage`；
 * - 脏计数不变时，画像页一次交互的派生重算由「约 22 次全量」降为 0。
 */
import type { AppData } from '@/shared/models'
import { buildCardInventory, type CardInventoryIndex } from './cardInventory'
import { buildFocusUsage, type FocusUsageIndex } from './focusUsage'
import { buildTaskEvidence, type TaskEvidenceIndex } from './taskEvidence'
import { buildTaskOwnership, type TaskOwnershipIndex } from './taskOwnership'
import { memoIndex } from './memo'

export function cardInventoryIndex(data: AppData, now = Date.now()): CardInventoryIndex {
  // `now` 只影响「本月新增 / 近 12 个月活跃」这类按自然月分桶的读数；
  // 同一脏计数周期内跨月瞬间会有一次偏差，故把小时数并进键里，跨小时即重算。
  return memoIndex(`inventory:${Math.floor(now / 3600000)}`, data, d => buildCardInventory(d, now))
}

export function taskOwnershipIndex(data: AppData): TaskOwnershipIndex {
  return memoIndex('ownership', data, buildTaskOwnership)
}

export function taskEvidenceIndex(data: AppData): TaskEvidenceIndex {
  return memoIndex('evidence', data, buildTaskEvidence)
}

export function focusUsageIndex(data: AppData): FocusUsageIndex {
  return memoIndex('focus', data, buildFocusUsage)
}
