<script setup lang="ts">
/**
 * V4.8.4（E2）：/compass/curation 旧深链兼容壳。
 *
 * 策展模式已并入方向台第三视图（/compass?view=curation）。该路由继续保留，
 * 进入后立即带原 query 落到方向台策展视图；不再维护第二套页面与返回路径。
 */
import { useRoute, useRouter } from 'vue-router'

const route = useRoute()
const router = useRouter()
void router.replace({
  path: '/compass',
  query: { ...route.query, view: 'curation' },
})
</script>

<template>
  <div class="cmp-redirect" role="status">正在进入方向台 · 策展视图…</div>
</template>

<style scoped>
.cmp-redirect {
  min-height: 100vh;
  display: grid;
  place-items: center;
  color: var(--text-3);
  font-size: var(--fs-sub);
}
</style>
