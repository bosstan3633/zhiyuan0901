/**
 * R134-F1（批次 F · AI 接入）：AI 配置的独立持久层。
 *
 * ★安全边界：配置存 `zy_ai_v1` 独立键——不挂在 AppData（zy_data_v2）内，
 * 因此天然不进「导出/导入/自动备份/合并环/__wid」任何数据链路，密钥不随备份包外发。
 * 本模块由消费方动态 import（设置页 AI 面板 / AI 抽屉），不进新标签页启动链。
 */
import { computed, ref } from 'vue'
import { K } from '@/shared/storage/keys'

export const AI_STORAGE_KEY = K.AI_CONFIG

export type AiDepth = 'eco' | 'std' | 'deep'

export interface AiPersonaCfg { id: string; enabled: boolean; style: string; /** R142（反馈 #6）：内置专家人设/关注面覆盖（空=用内置默认） */ brief?: string; focus?: string }

/** R137：自建专家（角色库 v1）——名称+简介+关注面三元组，与内置专家同格会诊 */
export interface AiCustomPersona { id: string; name: string; brief: string; focus: string; icon?: string }

export interface AiConfig {
  /** OpenAI 兼容 base（如 https://api.deepseek.com/v1）；也可填完整 /chat/completions 地址，会自动归一 */
  baseUrl: string
  apiKey: string
  model: string
  depth: AiDepth
  /** 「关于我」全局偏好——注入所有场景所有专家（V5 与下方判断依据字段保持兼容同步） */
  aboutMe: string
  /** V5 资源判断依据 #1：长期看重什么？（愿景、原则与选材标准） */
  longTermBasis?: string
  /** V5 资源判断依据 #2：现在在解决什么？（近期重点或正在研究的问题） */
  nowFocusBasis?: string
  /** V5 资源判断依据 #3：补充个人背景片段（可选，如 Obsidian 方向摘要） */
  extraContext?: string
  /** 专家角色本地覆盖（启停 + 风格补充；内置角色的基础提示词不在此处） */
  personas: AiPersonaCfg[]
  /** R137 自建专家列表 */
  customPersonas: AiCustomPersona[]
  /** R138-H1′：采集保存后自动跑 AI 赋能（V5 起免人工审核直接写入，可一键撤销）。 */
  captureEnrich: boolean
  /** V5：打开新标签页自动续跑待赋能队列 */
  autoResumeQueue?: boolean
  /** V5：公开链接与开源 README 自动读取 */
  autoFetchLinks?: boolean
  /** V5：标签直写优先复用词表并保护全部人工标签 */
  protectManualTags?: boolean
  /** V5：批量赋能并发上限（2 / 3 / 5） */
  batchConcurrency?: number
  /** V5：首页「今日值得重用」激活周期 */
  activationCycle?: 'daily' | 'weekly' | 'manual'
  /** V5.4：单次激活推荐张数（5 / 8 / 10，默认 5） */
  activationCount?: number
  /** R141（反馈 #2）：拆解/生成/优化等场景的默认执笔专家 id（'' / 'default' = 场景内置角色） */
  defaultPersona: string
}

const DEFAULTS: AiConfig = {
  baseUrl: '',
  apiKey: '',
  model: '',
  depth: 'std',
  aboutMe: '',
  longTermBasis: '',
  nowFocusBasis: '',
  extraContext: '',
  personas: [],
  customPersonas: [],
  captureEnrich: true,
  autoResumeQueue: true,
  autoFetchLinks: true,
  protectManualTags: true,
  batchConcurrency: 3,
  activationCycle: 'daily',
  activationCount: 5,
  defaultPersona: '',
}

const raw = ref<AiConfig>({ ...DEFAULTS })
const loaded = ref(false)
/** W4（V3.8.4）：captureEnrich 一次性迁移已跑过的戳（存独立键，不进 AppData / 不随备份外发） */
const CAPTURE_ENRICH_MIGRATED_KEY = K.AI_CAPTURE_ENRICH_MIGRATED
const ACTIVATION_COUNT_V54_KEY = 'zy_ai_activation_count_v54_migrated'

export async function loadAiConfig(): Promise<AiConfig> {
  if (loaded.value) return raw.value
  try {
    const res = await chrome.storage.local.get([AI_STORAGE_KEY, ACTIVATION_COUNT_V54_KEY])
    const s = res?.[AI_STORAGE_KEY]
    if (s && typeof s === 'object') {
      raw.value = { ...DEFAULTS, ...s }
      loaded.value = true
      await migrateCaptureEnrichDefault()
      if (!res?.[ACTIVATION_COUNT_V54_KEY]) {
        if (!raw.value.activationCount || raw.value.activationCount < 5) {
          raw.value = { ...raw.value, activationCount: 5 }
          await persistAiConfig()
        }
        await chrome.storage.local.set({ [ACTIVATION_COUNT_V54_KEY]: true })
      }
    }
  } catch { /* 读不到按默认值（本机工具，静默回落），且下次仍会重试 */ }
  return raw.value
}

export const aiConfig = raw

async function migrateCaptureEnrichDefault(): Promise<void> {
  try {
    const stamped = await chrome.storage.local.get(CAPTURE_ENRICH_MIGRATED_KEY)
    if (stamped?.[CAPTURE_ENRICH_MIGRATED_KEY]) return
    if (raw.value.captureEnrich === false) {
      raw.value = { ...raw.value, captureEnrich: true }
      await persistAiConfig()
    }
    await chrome.storage.local.set({ [CAPTURE_ENRICH_MIGRATED_KEY]: true })
  } catch { /* 满盘等异常静默 */ }
}

export function patchAiConfig(p: Partial<AiConfig>) {
  raw.value = { ...raw.value, ...p }
  void persistAiConfig()
}

export async function persistAiConfig() {
  try { await chrome.storage.local.set({ [AI_STORAGE_KEY]: JSON.parse(JSON.stringify(raw.value)) }) } catch { /* 满盘等异常静默 */ }
}

/** 三个必填项齐了才算「已接入」 */
export const aiReady = computed(() => !!(raw.value.baseUrl.trim() && raw.value.apiKey.trim() && raw.value.model.trim()))

/** V5 资源判断依据：统一读取判断依据与补充背景（旧库只有 aboutMe 时自动回落到长期原则） */
export function getResourceJudgeBasis(): { longTerm: string; nowFocus: string; extraContext: string; combined: string } {
  const longTerm = (raw.value.longTermBasis || '').trim() || (raw.value.aboutMe || '').trim()
  const nowFocus = (raw.value.nowFocusBasis || '').trim()
  const extraContext = (raw.value.extraContext || '').trim()
  const parts: string[] = []
  if (longTerm) parts.push(`【长期看重】${longTerm}`)
  if (nowFocus) parts.push(`【当前重点】${nowFocus}`)
  if (extraContext) parts.push(`【背景补充】${extraContext}`)
  return { longTerm, nowFocus, extraContext, combined: parts.join('\n') }
}

/** V5 资源判断依据：保存判断依据并同步回写 aboutMe，保证全站旧 AI 场景无缝继承 */
export function saveResourceJudgeBasis(longTerm: string, nowFocus: string, extraContext?: string): void {
  const lt = longTerm.trim()
  const nf = nowFocus.trim()
  const ex = extraContext !== undefined ? extraContext.trim() : (raw.value.extraContext || '').trim()
  const combined = [
    lt ? `长期看重：${lt}` : '',
    nf ? `当前重点：${nf}` : '',
    ex ? `背景补充：${ex}` : '',
  ].filter(Boolean).join('\n')
  patchAiConfig({ longTermBasis: lt, nowFocusBasis: nf, extraContext: ex, aboutMe: combined })
}
