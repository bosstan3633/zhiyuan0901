import { createRouter, createWebHashHistory } from 'vue-router'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      name: 'home',
      component: () => import('./views/ResourceLibraryHome.vue'),
      meta: { title: '知源调度台 · 资源池' }
    },
    {
      path: '/curiosity',
      name: 'curiosity',
      component: () => import('./views/CuriosityHub.vue'),
      meta: { title: '知源调度台 · 好奇心' }
    },
    {
      path: '/deck/curiosity',
      redirect: '/curiosity'
    },
    {
      // V5 瘦身版：其余旧卡片池深链统一回到资源库首页
      path: '/deck/:kind(task|topic|resource)',
      redirect: to => ({
        path: '/',
        query: to.query,
      }),
      meta: { title: '知源调度台 · 资源库' }
    },
    {
      path: '/deck/inbox',
      redirect: '/'
    },
    {
      path: '/compass/actions',
      redirect: '/'
    },
    {
      // V5 瘦身版：方向台（含项目/任务卡/选题卡/好奇心卡）整体退役；
      // 底层 AppData 历史数据完整保留，旧深链温和落回资源库首页。
      path: '/compass',
      name: 'compass',
      redirect: '/'
    },
    {
      path: '/compass/tree',
      redirect: '/'
    },
    {
      path: '/compass/projects',
      name: 'compass-projects',
      redirect: '/'
    },
    {
      path: '/compass/curation',
      name: 'compass-curation',
      redirect: '/'
    },
    {
      path: '/workspace/:id',
      name: 'workspace',
      component: () => import('./views/Workspace.vue'),
      meta: { title: '策展台' }
    },
    {
      path: '/curation',
      name: 'curation',
      redirect: () => ({ path: '/' }),
      meta: { title: '知源调度台 · 资源库' }
    },
    {
      // V5 瘦身版：画像洞察页收敛聚焦为「资源盘点」
      path: '/profile',
      name: 'profile',
      component: () => import('./views/ProfileInsights.vue'),
      meta: { title: '知源调度台 · 资源盘点' }
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => import('./views/GlobalSettings.vue'),
      meta: { title: '全局设置' }
    },
    {
      path: '/recycle',
      redirect: { path: '/settings', query: { page: 'recycle' } }
    },
    {
      path: '/manual',
      name: 'manual',
      component: () => import('./views/ManualPage.vue'),
      meta: { title: '使用手册' }
    },
    {
      // V5 兜底：任何未知或已退役深链温和落回资源库首页
      path: '/:pathMatch(.*)*',
      redirect: '/'
    }
  ]
})

export default router
