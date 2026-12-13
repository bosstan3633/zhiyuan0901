<script setup lang="ts">
/**
 * V5.4.0：对齐 V4.10 经典「今日战报」设计（摘要 + 四格统计 + 24h 时段热力带 + 降序精确时间明细 + 导出），
 * 100% 纯聚焦资源卡与策展台，彻底去除好奇心/任务/选题旧口径。
 */
import { computed, ref, watch } from 'vue'
import type { ResourceCard } from '@/shared/models'
import type { CardEvent } from '@/shared/utils/eventLog'
import { readEventLog } from '@/shared/utils/eventLog'
import { showToast } from '@/shared/components/toast'
import { downloadText } from '@/shared/utils/download'
import Modal from '@/shared/components/Modal.vue'

interface TimelineRow {
  key: string
  ts: number
  hm: string
  hour: number
  kind: 'create' | 'enrich' | 'call' | 'curate' | 'clean'
  badge: string
  title: string
  domain: string
  cardId?: string
  link?: string
  count: number
}

interface PeriodGroup {
  id: string
  label: string
  rows: TimelineRow[]
}

const props = defineProps<{
  open: boolean
  initialDay: string
  currentStreak: number
  liveResources: ResourceCard[]
  curatedIds: Set<string>
}>()

const emit = defineEmits<{
  close: []
  'open-card': [cardId: string]
  'open-link': [card: ResourceCard]
}>()

const activeDay = ref(props.initialDay)
const events = ref<CardEvent[]>([])
const loading = ref(false)

watch(
  () => [props.open, props.initialDay] as const,
  async ([isOpen, day]) => {
    if (!isOpen) return
    activeDay.value = day
    loading.value = true
    try {
      events.value = await readEventLog()
    } catch {
      events.value = []
    } finally {
      loading.value = false
    }
  },
  { immediate: true },
)

function dayKeyOf(ts?: number): string {
  if (!ts || !Number.isFinite(ts)) return ''
  const d = new Date(ts)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function hmOf(ts: number): string {
  const d = new Date(ts)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function weekdayOf(dayStr: string): string {
  const [y, m, d] = dayStr.split('-').map(Number)
  if (!y || !m || !d) return ''
  const names = ['日', '一', '二', '三', '四', '五', '六']
  return `周${names[new Date(y, m - 1, d).getDay()]}`
}

function domainOf(link?: string): string {
  if (!link) return ''
  try {
    return new URL(link).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

function shiftDay(delta: number) {
  const [y, m, d] = activeDay.value.split('-').map(Number)
  if (!y || !m || !d) return
  const next = new Date(y, m - 1, d + delta)
  const k = dayKeyOf(next.getTime())
  if (k <= props.initialDay) activeDay.value = k
}

const cardById = computed(() => new Map(props.liveResources.map(r => [r.id, r])))

/** 汇总当日所有资源卡真实时间点操作（融合 zy_event_log 与卡片时间戳，过滤已下线的旧卡片类型） */
const rawDayRows = computed<TimelineRow[]>(() => {
  const day = activeDay.value
  const list: TimelineRow[] = []
  const seenCreate = new Set<string>()
  const seenCall = new Set<string>()

  for (const ev of events.value) {
    if (ev.kind !== 'resource') continue
    if (dayKeyOf(ev.ts) !== day) continue
    const card = ev.cardId ? cardById.value.get(ev.cardId) : undefined
    const title = card?.title || ev.title || '未命名资源'
    const domain = domainOf(card?.link)
    const hour = new Date(ev.ts).getHours()

    let kind: TimelineRow['kind'] = 'call'
    let badge = '调出复用'
    if (ev.action === 'create') {
      kind = 'create'
      badge = '新入库'
      if (ev.cardId) seenCreate.add(ev.cardId)
    } else if (ev.action === 'call') {
      kind = 'call'
      badge = '调出复用'
      if (ev.cardId) seenCall.add(ev.cardId)
    } else if (ev.action === 'delete' || ev.action === 'purge') {
      kind = 'clean'
      badge = '清理移除'
    } else if (ev.action === 'restore') {
      kind = 'create'
      badge = '回收恢复'
    } else if (ev.action === 'outcome') {
      kind = 'curate'
      badge = '策展沉淀'
    } else {
      continue
    }

    list.push({
      key: `${ev.id || ev.ts}-${kind}-${ev.cardId || title}`,
      ts: ev.ts,
      hm: hmOf(ev.ts),
      hour,
      kind,
      badge,
      title,
      domain,
      cardId: card?.id || ev.cardId,
      link: card?.link,
      count: 1,
    })
  }

  // 补齐当日卡片上的精确时间戳（如 AI 赋能、未写进 eventLog 的入库/调出）
  for (const r of props.liveResources) {
    const domain = domainOf(r.link)
    if (r.createdAt && dayKeyOf(r.createdAt) === day && !seenCreate.has(r.id)) {
      list.push({
        key: `create-${r.id}`,
        ts: r.createdAt,
        hm: hmOf(r.createdAt),
        hour: new Date(r.createdAt).getHours(),
        kind: 'create',
        badge: '新入库',
        title: r.title,
        domain,
        cardId: r.id,
        link: r.link,
        count: 1,
      })
    }
    if (r.aiTouchedAt && dayKeyOf(r.aiTouchedAt) === day) {
      list.push({
        key: `enrich-${r.id}`,
        ts: r.aiTouchedAt,
        hm: hmOf(r.aiTouchedAt),
        hour: new Date(r.aiTouchedAt).getHours(),
        kind: 'enrich',
        badge: 'AI 赋能',
        title: r.title,
        domain,
        cardId: r.id,
        link: r.link,
        count: 1,
      })
    }
    if (r.lastCalledAt && dayKeyOf(r.lastCalledAt) === day && !seenCall.has(r.id)) {
      list.push({
        key: `call-${r.id}`,
        ts: r.lastCalledAt,
        hm: hmOf(r.lastCalledAt),
        hour: new Date(r.lastCalledAt).getHours(),
        kind: 'call',
        badge: '调出复用',
        title: r.title,
        domain,
        cardId: r.id,
        link: r.link,
        count: 1,
      })
    }
  }

  return list.sort((a, b) => b.ts - a.ts)
})

const stats = computed(() => {
  const rows = rawDayRows.value
  const createCount = rows.filter(r => r.kind === 'create').length
  const enrichCount = rows.filter(r => r.kind === 'enrich').length
  const callRows = rows.filter(r => r.kind === 'call')
  const uniqueCallCards = new Set(callRows.map(r => r.cardId || r.title)).size
  const curateOrClean = rows.filter(r => r.kind === 'curate' || r.kind === 'clean').length
  const uniqueAllCards = new Set(rows.map(r => r.cardId || r.title)).size
  const latestHm = rows.length ? rows[0].hm : '--:--'
  return {
    totalOps: rows.length,
    uniqueCards: uniqueAllCards,
    latestHm,
    createCount,
    enrichCount,
    callCount: callRows.length,
    uniqueCallCards,
    curateOrClean,
  }
})

/** 24 小时时段热力带 */
const hourlyHeat = computed(() => {
  const buckets = Array.from({ length: 24 }, (_, h) => ({ hour: h, count: 0 }))
  for (const r of rawDayRows.value) {
    if (r.hour >= 0 && r.hour < 24) buckets[r.hour].count += 1
  }
  const max = Math.max(1, ...buckets.map(b => b.count))
  return buckets.map(b => ({
    ...b,
    level: b.count === 0 ? 0 : Math.min(4, Math.ceil((b.count / max) * 4)),
    label: `${String(b.hour).padStart(2, '0')}:00`,
  }))
})

function periodOfHour(h: number): { id: string; label: string } {
  if (h >= 22) return { id: 'late', label: '深夜（22:00–24:00）' }
  if (h >= 18) return { id: 'evening', label: '晚间（18:00–22:00）' }
  if (h >= 14) return { id: 'afternoon', label: '下午（14:00–18:00）' }
  if (h >= 12) return { id: 'noon', label: '中午（12:00–14:00）' }
  if (h >= 6) return { id: 'morning', label: '上午（06:00–12:00）' }
  return { id: 'dawn', label: '凌晨（00:00–06:00）' }
}

/** 分时段降序时间线（同时段同卡同动作折叠为 ×N） */
const periodGroups = computed<PeriodGroup[]>(() => {
  const groups: PeriodGroup[] = []
  const groupMap = new Map<string, PeriodGroup>()

  for (const r of rawDayRows.value) {
    const p = periodOfHour(r.hour)
    let g = groupMap.get(p.id)
    if (!g) {
      g = { id: p.id, label: p.label, rows: [] }
      groupMap.set(p.id, g)
      groups.push(g)
    }
    const dup = g.rows.find(x => x.kind === r.kind && (x.cardId ? x.cardId === r.cardId : x.title === r.title))
    if (dup) {
      dup.count += 1
    } else {
      g.rows.push({ ...r })
    }
  }
  return groups
})

function onRowClick(row: TimelineRow) {
  if (row.cardId && cardById.value.has(row.cardId)) {
    emit('close')
    emit('open-card', row.cardId)
  } else if (row.link) {
    window.open(row.link, '_blank', 'noopener,noreferrer')
  }
}

function onOpenOrigin(row: TimelineRow) {
  const card = row.cardId ? cardById.value.get(row.cardId) : undefined
  if (card) {
    emit('open-link', card)
  } else if (row.link) {
    window.open(row.link, '_blank', 'noopener,noreferrer')
  }
}

function buildMarkdown(): string {
  const s = stats.value
  const lines = [
    `# 知源今日战报 · ${activeDay.value} ${weekdayOf(activeDay.value)}`,
    '',
    `> 共记录 **${s.totalOps}** 次资源行动，涉及 **${s.uniqueCards}** 张资源卡（连续活跃 ${props.currentStreak} 天 · 最近活跃 ${s.latestHm}）`,
    '',
    `- 新入库资源：${s.createCount} 张`,
    `- AI 自动赋能：${s.enrichCount} 张`,
    `- 调出复用：${s.callCount} 次（去重 ${s.uniqueCallCards} 张）`,
    `- 策展与清理：${s.curateOrClean} 次`,
    '',
    '## 时间明细（降序）',
  ]
  for (const g of periodGroups.value) {
    lines.push('', `### ${g.label}`)
    for (const r of g.rows) {
      const mul = r.count > 1 ? ` ×${r.count}` : ''
      lines.push(`- \`${r.hm}\` [${r.badge}] ${r.title}${mul}${r.domain ? ` (${r.domain})` : ''}`)
    }
  }
  if (!periodGroups.value.length) lines.push('', '暂无当日操作记录。')
  return lines.join('\n')
}

function copyReport() {
  navigator.clipboard?.writeText(buildMarkdown()).then(
    () => showToast('今日战报（含完整时间明细）已复制'),
    () => showToast('复制失败，请检查剪贴板权限'),
  )
}

function exportMd() {
  downloadText(`知源战报_${activeDay.value}.md`, buildMarkdown(), 'md')
}
</script>

<template>
  <Modal :open="open" width="min(740px, 94vw)" @close="emit('close')">
    <template #title>
      <div class="tb-head-bar">
        <span>今日战报 · {{ activeDay }} {{ weekdayOf(activeDay) }}</span>
        <div class="tb-day-nav">
          <button type="button" class="tb-nav-btn" title="前一天" @click="shiftDay(-1)">‹</button>
          <button
            v-if="activeDay !== initialDay"
            type="button"
            class="tb-nav-btn"
            @click="activeDay = initialDay"
          >
            回今天
          </button>
          <button
            type="button"
            class="tb-nav-btn"
            :disabled="activeDay >= initialDay"
            title="后一天"
            @click="shiftDay(1)"
          >
            ›
          </button>
        </div>
      </div>
    </template>

    <div class="tb-body">
      <div class="tb-summary">
        <span>
          这一天完成了 <strong>{{ stats.totalOps }}</strong> 次资源行动，涉及 <strong>{{ stats.uniqueCards }}</strong> 张资源卡
          <template v-if="activeDay === initialDay && currentStreak > 0"> · 当前连续活跃 {{ currentStreak }} 天</template>
        </span>
        <span class="tb-latest">最近操作 {{ stats.latestHm }}</span>
      </div>

      <div class="tb-stats">
        <div class="tb-stat" :class="{ zero: !stats.createCount }">
          <strong>{{ stats.createCount }}</strong>
          <span>新入库资源</span>
        </div>
        <div class="tb-stat" :class="{ zero: !stats.enrichCount }">
          <strong>{{ stats.enrichCount }}</strong>
          <span>AI 自动赋能</span>
        </div>
        <div class="tb-stat" :class="{ zero: !stats.callCount }">
          <strong>{{ stats.callCount }}</strong>
          <span>调出复用（{{ stats.uniqueCallCards }} 张卡）</span>
        </div>
        <div class="tb-stat" :class="{ zero: !stats.curateOrClean }">
          <strong>{{ stats.curateOrClean }}</strong>
          <span>策展与清理</span>
        </div>
      </div>

      <!-- 24 小时时段热力带 -->
      <div class="tb-heat-wrap" aria-label="24小时活跃分布">
        <div class="tb-heat-head">
          <span>24 小时活跃分布</span>
          <span class="tb-heat-legend">00:00 → 23:00</span>
        </div>
        <div class="tb-heat-strip">
          <div
            v-for="b in hourlyHeat"
            :key="b.hour"
            class="tb-heat-cell"
            :class="`lv-${b.level}`"
            :title="`${b.label}：${b.count} 次操作`"
          />
        </div>
        <div class="tb-heat-axis">
          <span>00:00</span>
          <span>06:00</span>
          <span>12:00</span>
          <span>18:00</span>
          <span>23:00</span>
        </div>
      </div>

      <!-- 降序时间明细流 -->
      <div class="tb-timeline">
        <div v-if="loading" class="tb-empty">正在读取事件日志…</div>
        <div v-else-if="!periodGroups.length" class="tb-empty">
          {{ activeDay }} 暂无资源采集、AI 赋能或调出记录。
        </div>
        <div v-else v-for="grp in periodGroups" :key="grp.id" class="tb-period">
          <div class="tb-period-head">{{ grp.label }}</div>
          <div class="tb-rows">
            <div
              v-for="r in grp.rows"
              :key="r.key"
              class="tb-row"
              tabindex="0"
              @click="onRowClick(r)"
              @keydown.enter="onRowClick(r)"
            >
              <span class="tb-time">{{ r.hm }}</span>
              <span class="tb-badge" :class="r.kind">{{ r.badge }}</span>
              <div class="tb-row-main">
                <span class="tb-row-title">{{ r.title }}</span>
                <span v-if="r.domain" class="tb-row-domain">{{ r.domain }}</span>
              </div>
              <span v-if="r.count > 1" class="tb-mul">×{{ r.count }}</span>
              <button
                v-if="r.link"
                type="button"
                class="tb-link-btn"
                title="直达原文链接"
                @click.stop="onOpenOrigin(r)"
              >
                ↗
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <template #footer>
      <div class="tb-foot">
        <span class="tb-source">明细来自本机事件日志（zy_event_log）· 单击查看详情</span>
        <div class="tb-foot-ops">
          <button type="button" class="tb-btn" @click="copyReport">复制战报</button>
          <button type="button" class="tb-btn" @click="exportMd">导出 Markdown</button>
          <button type="button" class="tb-btn primary" @click="emit('close')">关闭</button>
        </div>
      </div>
    </template>
  </Modal>
</template>

<style scoped>
.tb-head-bar {
  display: inline-flex;
  align-items: center;
  gap: 12px;
}
.tb-day-nav {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.tb-nav-btn {
  height: 24px;
  min-width: 24px;
  padding: 0 7px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text-2);
  font-size: 12px;
  cursor: pointer;
}
.tb-nav-btn:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent-ink);
}
.tb-nav-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.tb-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.tb-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 13px;
  color: var(--text-2);
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 10px 14px;
}
.tb-summary strong {
  color: var(--text);
  font-weight: 700;
}
.tb-latest {
  font-size: 12px;
  color: var(--text-3);
  white-space: nowrap;
}
.tb-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}
.tb-stat {
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.tb-stat strong {
  font-size: 22px;
  font-weight: 700;
  color: var(--accent-ink);
}
.tb-stat.zero strong {
  color: var(--text-3);
}
.tb-stat span {
  font-size: 12px;
  color: var(--text-3);
}
.tb-heat-wrap {
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 10px 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.tb-heat-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: var(--text-2);
}
.tb-heat-legend {
  color: var(--text-3);
}
.tb-heat-strip {
  display: grid;
  grid-template-columns: repeat(24, minmax(0, 1fr));
  gap: 3px;
  height: 16px;
}
.tb-heat-cell {
  border-radius: 3px;
  background: var(--heat-0);
}
.tb-heat-cell.lv-1 { background: var(--heat-1); }
.tb-heat-cell.lv-2 { background: var(--heat-2); }
.tb-heat-cell.lv-3 { background: var(--heat-3); }
.tb-heat-cell.lv-4 { background: var(--heat-5); }
.tb-heat-axis {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: var(--text-3);
}
.tb-timeline {
  max-height: 350px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-right: 4px;
}
.tb-period {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.tb-period-head {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-2);
  padding-left: 2px;
}
.tb-rows {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.tb-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 11px;
  border-radius: 9px;
  border: 1px solid var(--border);
  background: var(--surface);
  cursor: pointer;
  transition: border-color var(--dur-fast), background var(--dur-fast);
}
.tb-row:hover {
  border-color: var(--accent);
  background: var(--surface-2);
}
.tb-time {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  color: var(--text-3);
  width: 40px;
  flex-shrink: 0;
}
.tb-badge {
  font-size: 11.5px;
  font-weight: 600;
  padding: 2px 7px;
  border-radius: 999px;
  white-space: nowrap;
  flex-shrink: 0;
  background: var(--surface-2);
  color: var(--text-2);
  border: 1px solid var(--border);
}
.tb-badge.create {
  background: var(--accent-light);
  color: var(--accent-ink);
  border-color: color-mix(in srgb, var(--accent) 28%, transparent);
}
.tb-badge.enrich {
  background: color-mix(in srgb, var(--accent) 14%, var(--surface));
  color: var(--accent-ink);
}
.tb-row-main {
  min-width: 0;
  flex: 1;
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.tb-row-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tb-row-domain {
  font-size: 11.5px;
  color: var(--text-3);
  white-space: nowrap;
  flex-shrink: 0;
}
.tb-mul {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--accent-ink);
  background: var(--accent-light);
  padding: 1px 7px;
  border-radius: 999px;
  flex-shrink: 0;
}
.tb-link-btn {
  width: 24px;
  height: 24px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text-2);
  font-size: 12px;
  cursor: pointer;
  flex-shrink: 0;
}
.tb-link-btn:hover {
  background: var(--accent);
  color: var(--on-accent);
  border-color: var(--accent);
}
.tb-empty {
  text-align: center;
  padding: 28px 12px;
  font-size: 13px;
  color: var(--text-3);
}
.tb-foot {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.tb-source {
  font-size: 12px;
  color: var(--text-3);
}
.tb-foot-ops {
  display: inline-flex;
  gap: 8px;
}
.tb-btn {
  height: 30px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font-size: 12.5px;
  cursor: pointer;
}
.tb-btn:hover {
  background: var(--surface-2);
  border-color: var(--border-strong);
}
.tb-btn.primary {
  background: var(--accent);
  color: var(--on-accent);
  border-color: var(--accent);
  font-weight: 600;
}
</style>
