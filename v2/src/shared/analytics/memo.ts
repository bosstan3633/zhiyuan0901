/**
 * V4.9.0 · 画像派生索引的共享记忆层。
 *
 * 病根：`useCardAnalysis` 与 `useProfileInsights` 各自把同一份 `store.data` 喂给
 * `buildTaskEvidence` / `buildFocusUsage` / `buildTaskOwnership` / `buildCardInventory`，
 * 注释写着「与卡片分析 / 总览共用同一证据索引」，实际**各建一份、互不共享**；
 * 三个详情抽屉又为取一张卡的 O(1) 数据各重建一次全量索引。画像页一次「点开一张卡」
 * 因此触发约 22 个 computed 全量重算。
 *
 * 口径：失效依据用 `getMutationSeq()`（每次 persist 意图同步 +1），**不用** `getDataVersion()`
 * —— 那个只在写盘成功后自增，防抖窗口内会读到旧值，派生缓存拿它当失效依据会算出过期结果
 * （`repository.ts` 的 `mutationSeq` 注释已记此隐患）。脏计数一变即整表清空，
 * 不存在读到过期索引；也不存在 Map 无界增长。
 *
 * 为什么按 data 对象身份 + 脏计数双键：`store.data` 是 `ref<AppData | null>`，
 * Vue 深层代理会让同一份数据在脏计数不变时仍是同一个对象引用；
 * 外部合并 / 云恢复会换新对象 —— 两者任一变化都必须失效。
 */
import type { AppData } from '@/shared/models'
import { getMutationSeq } from '@/shared/storage/repository'

type Slot<T> = { data: AppData; seq: number; value: T }

/** 每个派生索引一个槽位；调用点少，不需要 LRU。 */
const slots = new Map<string, Slot<unknown>>()
let lastSeq = -1
let lastData: AppData | null = null

/**
 * 取（或建）一个派生索引。`build` 必须是纯函数、只读 `data`。
 *
 * 注意：`buildCardInventory` 带 `now` 参数（按月起点分桶），调用方需保证同一次
 * 脏计数周期内 `now` 的影响可忽略 —— 现状它只用于「本月新增」这类按自然月分桶的读数，
 * 跨月瞬间会有一次重算，不影响正确性。
 */
export function memoIndex<T>(key: string, data: AppData, build: (data: AppData) => T): T {
  const seq = getMutationSeq()
  if (seq !== lastSeq || data !== lastData) {
    // 脏计数或数据身份变了：所有槽位一次作废，避免逐个比对。
    slots.clear()
    lastSeq = seq
    lastData = data
  }
  const hit = slots.get(key)
  if (hit) return hit.value as T
  const value = build(data)
  slots.set(key, { data, seq, value })
  return value
}

/** 测试与诊断用：当前缓存槽位数（0 = 已作废）。 */
export function memoIndexSize(): number {
  return slots.size
}

/** 显式作废（导入 / 云恢复等已经换过 data 对象的边界不必调，仅供防御性清理）。 */
export function clearMemoIndexes(): void {
  slots.clear()
  lastSeq = -1
  lastData = null
}
