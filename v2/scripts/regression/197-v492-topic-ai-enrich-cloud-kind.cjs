/**
 * V4.9.2 · 选题卡 AI 补全 · 好奇心零 AI 口径 · 事件流水 card_kind 补 aiInsight
 *
 * 为什么单独成片：196 守洞察卡三视图；本片守用户 2026-12-09 点名的三件事——
 *   ① 选题卡补「AI 补全」，且必须与任务卡同纪律：**只补缺、不覆盖**；
 *   ② 好奇心卡保持零 AI 入口，但把「为什么没有」写进用户可见处（负锚防回流）；
 *   ③ `account_events.card_kind` 服务端枚举补 `aiInsight`，否则洞察卡事件上传被服务端拒绝。
 *
 * ★负锚是本片的重点：AI 补全最危险的回归不是「入口没了」，而是某天有人把
 *   `if (!live.description?.trim())` 去掉，变成无条件覆盖用户已写的说明。
 */
const fs = require('fs')
const path = require('path')
const { check, read, codeOnly, SCRIPTS_DIR } = require('./helpers.cjs')

console.log('【V4.9.2 · 选题卡 AI 补全 / 好奇心零 AI / card_kind 云枚举】')

const ENRICH = read('/shared/ai/topicEnrich.ts')
const ENRICH_CODE = codeOnly(ENRICH)
const DRAWER = read('/newtab/components/compass/TopicDetailDrawer.vue')
const REGISTRY = read('/shared/ai/jobs/registry.ts')
const CURIO = read('/newtab/components/compass/CuriosityPanel.vue')
const CURIO_CODE = codeOnly(CURIO)
const CLIENT = read('/shared/cloud/client.ts')
/** schema.sql 不在 src/ 下，`read()` 的 base 够不到，必须按仓库相对路径直读。 */
const SCHEMA = fs.readFileSync(
  path.resolve(SCRIPTS_DIR, '..', 'supabase', 'schema.sql'), 'utf8')

/* ═══════════ ① 选题补全工厂：只补缺、不覆盖 ═══════════ */

check('V492-TE1 ★topicEnrich.ts 存在，且与任务卡同形状：promptScope `enrich:topic` / promptObject 选题 id', () =>
  ENRICH_CODE.includes("promptScope: 'enrich:topic'")
  && ENRICH_CODE.includes('promptObject: topic.id')
  && ENRICH_CODE.includes('export function buildTopicEnrichJob'))

check('V492-TE2 ★说明写入必须带空值守卫：全文件只有一处 `live.description =`，且紧跟在「说明为空」判据之后（不得无条件覆盖）', () => {
  const writes = (ENRICH_CODE.match(/live\.description\s*=/g) || []).length
  return writes === 1
    && /if \(s\.description && !live\.description\?\.trim\(\)\) \{\s*live\.description =/.test(ENRICH_CODE)
})

check('V492-TE3 ★越界字段一律不写：标题 / 状态 / 计划日期 / 成果 / 资源关联不在本 job 作用域', () =>
  !/live\.(title|statusId|dueDate|outcome|link)\s*=/.test(ENRICH_CODE)
  && !ENRICH_CODE.includes('topicResourceLinks')
  && !ENRICH_CODE.includes('addTopicResourceLink'))

check('V492-TE4 ★标签只补不重复：走 canonicalTagsOf 去重，已打标签先排除', () =>
  ENRICH_CODE.includes('canonicalTagsOf(d,')
  && ENRICH_CODE.includes('.filter(t => !haveTags.includes(t))'))

check('V492-TE5 ★归属建议 optIn 默认不勾，且目标必须真实存在未软删（liveTarget 校验）', () =>
  ENRICH_CODE.includes('optIn: true')
  && ENRICH_CODE.includes('liveTarget(d, s.projectId, s.metricId)')
  && ENRICH_CODE.includes('attachTopicToMetric(d, live, s.projectId, s.metricId || undefined)')
  && ENRICH_CODE.includes('!x.deletedAt'))

/* ═══════════ ② 选题抽屉入口：dynamic import，启动链零 AI ═══════════ */

check('V492-TE6 ★TopicDetailDrawer 有「AI 补全」次级入口，且工厂走 dynamic import（不得静态引 shared/ai/**）', () => {
  /* 静态 import 只允许 `import type`（类型擦除，不进入口 chunk）；值导入一律必须懒加载。 */
  const staticAi = DRAWER.match(/^import (?!type\b)[^\n]*'@\/shared\/ai\/[^']*'/gm) || []
  return DRAWER.includes('AI 补全')
    && DRAWER.includes("await import('@/shared/ai/topicEnrich')")
    && staticAi.length === 0
})

check('V492-TE7 ★入口沿用既有 aiBusy 锁与 AiEntryButton inline 样式，不另造按钮体系', () =>
  DRAWER.includes('label="AI 补全"')
  && DRAWER.includes(':disabled="aiBusy"')
  && DRAWER.includes('variant="inline"'))

/* ═══════════ ③ 注册表声明：entry-matrix 双向对账的真源 ═══════════ */

check('V492-TE8 ★registry 声明 topic-enrich：job / proactive，factoryFile 与宿主、caps 齐全', () => {
  const block = REGISTRY.slice(
    REGISTRY.indexOf("id: 'topic-enrich'"),
    REGISTRY.indexOf("id: 'weekly-review'"))
  return REGISTRY.includes("id: 'topic-enrich'")
    && block.includes("title: 'AI 补全选题'")
    && block.includes("family: 'proactive'")
    && block.includes("kind: 'job'")
    && block.includes("factory: 'buildTopicEnrichJob'")
    && block.includes("factoryFile: 'shared/ai/topicEnrich.ts'")
    && block.includes('newtab/components/compass/TopicDetailDrawer.vue')
    && block.includes("promptScope: 'enrich:topic'")
    && block.includes('apply: true')
    && block.includes('before: true')
})

/* ═══════════ ④ 好奇心零研判：负锚防回流 + 用户可见口径 ═══════════ */

/* ★V4.9.2 重指（带备案）：用户 2026-12-09 拍板「四类卡都要能 AI 优化」，
   好奇心抽屉新增**只补客观缺项**的 AI 补全（来源标题 + 体系内标签）。
   守的判据从「零 AI 入口」改为「零研判入口」：不得出现 aiTriage / verdict / 判词，
   AI 入口只允许补全这一枚，且工厂必须走 dynamic import（启动链零 AI）。 */
check('V492-TE9 ★好奇心面板零研判入口（R167-8 负锚不破）：无 aiTriage / verdict / 判词，AI 入口仅「补全」一枚', () =>
  !CURIO_CODE.includes('aiTriage')
  && !CURIO_CODE.includes('verdict')
  && !CURIO_CODE.includes('判词')
  && (CURIO_CODE.match(/<AiEntryButton/g) || []).length === 1
  && CURIO_CODE.includes('label="AI 补全"')
  && CURIO_CODE.includes("import('@/shared/ai/curiosityEnrich')"))

check('V492-TE10 ★好奇心面板把「为什么不做 AI 研判」写进用户可见文案，且只加说明不加研判按钮', () =>
  CURIO.includes('好奇心卡不做 AI 预判：它记录的是你自己的问题，AI 替你下判断会污染这条线索。')
  /* 口径只能落在说明位：不得挂点击、不得包装成可触发研判的入口 */
  && !/ds-noai-note[^>]*@click/.test(CURIO)
  && !CURIO.includes('AI 研判</button>'))

/* ═══════════ ⑤ 服务端枚举：check 约束 + 幂等迁移 ═══════════ */

check('V492-TE11 ★schema.sql 的 card_kind check 含 aiInsight（建表与迁移两处同口径）', () => {
  const checks = SCHEMA.match(/check \(card_kind in \([^)]*\)\)/g) || []
  return checks.length >= 2
    && checks.every(c => c.includes("'aiInsight'"))
    && SCHEMA.includes("'resource', 'task', 'curiosity', 'topic', 'aiInsight', 'system'")
})

check('V492-TE12 ★schema.sql 带幂等迁移：先 drop constraint if exists 再 add 命名约束（原表匿名约束）', () =>
  SCHEMA.includes('alter table public.account_events drop constraint if exists account_events_card_kind_check;')
  && /alter table public\.account_events add constraint account_events_card_kind_check\s+check \(card_kind in \(/.test(SCHEMA))

check('V492-TE13 ★client.ts 的 listAccountEvents 返回类型同步含 aiInsight；上传侧仍透传 string', () =>
  /card_kind:\s*'resource'\s*\|\s*'task'\s*\|\s*'curiosity'\s*\|\s*'topic'\s*\|\s*'aiInsight'\s*\|\s*'system'/.test(CLIENT)
  && /card_kind:\s*string/.test(CLIENT))
