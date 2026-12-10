/**
 * 第卅三轮 REQ-024：详情抽屉文本框高度记忆。
 *
 * 默认高度 180px（此前 64~96px 偏小），右下角手柄拖拽调节，
 * 100~420px 夹取，松手后写入 UIPrefs.taHeights[<key>] 持久化（重启保留）。
 *
 * ★V4.9.3：夹取范围与起步高度改为**调用方显式传**（签名默认保持 180/100/420 不变，
 *   故工作台与好奇心两处行为一字未动）。资源卡详情的「我的注解」「使用场景」两块
 *   用户反馈占据空间过大 ⇒ 起步压低、下限放开到 56px、上限放到 640px，
 *   既能收成一行也能拉成半屏。
 */
import { ref } from 'vue'
import { saveUIPrefs } from '@/shared/storage/repository'
import type { UIPrefs } from '@/shared/models'

export function useTaHeight(key: string, ui: UIPrefs | undefined | null, def = 180, min = 100, max = 420) {
  const taH = ref(ui?.taHeights?.[key] ?? def)

  function startTaResize(e: MouseEvent) {
    e.preventDefault()
    const startY = e.clientY
    const startH = taH.value
    const move = (ev: MouseEvent) => {
      taH.value = Math.min(max, Math.max(min, startH + (ev.clientY - startY)))
    }
    const up = () => {
      document.removeEventListener('mousemove', move)
      document.removeEventListener('mouseup', up)
      const taHeights = { ...(ui?.taHeights || {}), [key]: Math.round(taH.value) }
      if (ui) ui.taHeights = taHeights
      saveUIPrefs({ taHeights })
    }
    document.addEventListener('mousemove', move)
    document.addEventListener('mouseup', up)
  }

  return { taH, startTaResize }
}
