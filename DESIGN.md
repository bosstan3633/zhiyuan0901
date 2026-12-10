# 知源调度台设计系统

> 由 `node v2/scripts/gen-design-doc.cjs` 生成。令牌取自 [tokens.css](v2/src/shared/styles/tokens.css)，主题名称取自 [App.vue](v2/src/newtab/App.vue)。

## 视觉与色彩

- `--bg` 是页面画布，`--surface` 到 `--surface-3` 表达容器层次。用 `--border` 和 `--hairline` 表达边界，抽屉和弹窗按各自层级使用阴影。
- `--accent` 用于主要操作和当前态。成功、警告和危险分别使用语义令牌。方向、调度和策展的层级结构使用 `--lv-*`。
- 扩展内界面使用 `var(--…)` 引用现有令牌。改动颜色时，用四套正式主题逐一检查。

## 排版、布局与组件

- `--font-sans` 用于界面，`--font-mono` 用于代码、快捷键等内容。字号与行高按 `--fs-*`、`--lh-*` 配对。表格和指标使用等宽数字。
- 页边距使用 `--page-gutter`，组件间距使用 `--sp-*`。面板、卡片和控件分别使用 `--radius-panel`、`--radius-card` 和 `--radius-control`。
- 复用现有卡片、抽屉、弹窗和 Toast。键盘焦点沿用 `:focus-visible` 的共享焦点环。组件动效沿用 `--dur*` 和 `--ease-*`，并尊重系统的减少动态效果设置。路由切换零动画。

## 共享令牌

| 令牌 | 值 |
| --- | --- |
| `--font-sans` | `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Inter", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif` |
| `--font-mono` | `ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace` |
| `--surface-panel` | `var(--surface)` |
| `--surface-canvas` | `var(--bg)` |
| `--on-accent` | `#FFFFFF` |
| `--line-divider` | `var(--border)` |
| `--shadow-panel` | `none` |
| `--radius-panel` | `var(--radius-lg)` |
| `--radius-card` | `var(--radius-sm)` |
| `--radius-control` | `var(--radius-xs)` |
| `--page-gutter` | `36px` |
| `--fs-micro` | `9px` |
| `--fs-tiny` | `10px` |
| `--fs-caption` | `11px` |
| `--fs-sub` | `12px` |
| `--fs-body` | `13px` |
| `--fs-title` | `15px` |
| `--fs-headline` | `17px` |
| `--fs-display` | `22px` |
| `--fs-work-meta` | `11px` |
| `--fs-work-caption` | `12px` |
| `--fs-work-sub` | `13px` |
| `--fs-work-body` | `14px` |
| `--fs-work-title` | `16px` |
| `--fs-work-focus` | `18px` |
| `--fs-work-content-title` | `22px` |
| `--work-page-gutter` | `var(--sp-6)` |
| `--work-panel-radius` | `var(--radius)` |
| `--work-card-radius` | `var(--radius-sm)` |
| `--work-control-radius` | `var(--radius-xs)` |
| `--work-surface-panel` | `var(--surface)` |
| `--work-surface-subtle` | `var(--surface-2)` |
| `--work-surface-section` | `var(--surface-2)` |
| `--work-surface-interactive` | `var(--surface-3)` |
| `--work-border` | `var(--border)` |
| `--work-border-strong` | `var(--border-strong)` |
| `--work-panel-pad` | `var(--sp-4)` |
| `--work-section-pad` | `var(--sp-3)` |
| `--work-stack-gap` | `var(--sp-3)` |
| `--work-inline-gap` | `var(--sp-2)` |
| `--lh-micro` | `1.4` |
| `--lh-tiny` | `1.45` |
| `--lh-caption` | `1.5` |
| `--lh-sub` | `1.5` |
| `--lh-body` | `1.55` |
| `--lh-title` | `1.35` |
| `--lh-headline` | `1.3` |
| `--lh-display` | `1.2` |
| `--tracking-tight` | `-0.02em` |
| `--tracking-body` | `0.005em` |
| `--tracking-meta` | `0.02em` |
| `--tracking-sm` | `0.04em` |
| `--tracking-kicker` | `0.10em` |
| `--dur-fast` | `120ms` |
| `--dur` | `150ms` |
| `--dur-slow` | `250ms` |
| `--ease-out-soft` | `cubic-bezier(0.2, 0.8, 0.2, 1)` |
| `--ease-emphasis` | `cubic-bezier(0.16, 1, 0.3, 1)` |
| `--ease-spring` | `cubic-bezier(0.34, 1.56, 0.64, 1)` |
| `--opacity-disabled` | `0.5` |
| `--radius-xl` | `24px` |
| `--radius-lg` | `18px` |
| `--radius` | `16px` |
| `--radius-md` | `13px` |
| `--radius-sm` | `10px` |
| `--radius-xs` | `8px` |
| `--radius-full` | `999px` |
| `--hairline` | `1px` |
| `--sp-1` | `4px` |
| `--sp-2` | `8px` |
| `--sp-3` | `12px` |
| `--sp-4` | `16px` |
| `--sp-5` | `24px` |
| `--sp-6` | `32px` |
| `--sp-7` | `48px` |
| `--icon-sm` | `12px` |
| `--icon-md` | `14px` |
| `--icon-lg` | `16px` |
| `--z-sticky` | `100` |
| `--z-batch` | `150` |
| `--z-cover` | `190` |
| `--z-overlay` | `200` |
| `--z-raised` | `240` |
| `--z-modal` | `300` |
| `--z-menu` | `400` |
| `--z-confirm` | `600` |
| `--z-mask-lg` | `640` |
| `--z-popover` | `690` |
| `--z-context` | `800` |
| `--z-picker` | `900` |
| `--z-global` | `1000` |
| `--z-media` | `2900` |
| `--z-media-top` | `3000` |
| `--z-toast` | `9999` |
| `--scrim-modal` | `rgba(0, 0, 0, 0.45)` |
| `--card-pad-vert` | `var(--sp-2)` |
| `--card-pad-horz` | `var(--sp-3)` |
| `--card-gap` | `var(--sp-3)` |
| `--card-min-w` | `260px` |
| `--focus-ring` | `2px solid color-mix(in srgb, var(--accent) 40%, transparent)` |
| `--focus-ring-offset` | `1px` |
| `--lv-green` | `#2d9fd4` |
| `--lv-green-deep` | `#0b668f` |
| `--lv-green-soft` | `#e8f4fa` |
| `--lv-green-faint` | `#f3f9fc` |
| `--lv-mint` | `#bfe2f2` |
| `--lv-rail` | `rgba(45, 159, 212, .22)` |
| `--lv-card-shadow` | `0 1px 2px rgba(24, 48, 61, .05)` |
| `--lv-card-shadow-hover` | `0 10px 30px rgba(45, 159, 212, .10)` |

## 四主题令牌

| 令牌 | 光速黑 `raycast` | 极简白 `apple` | 纸墨白 `notion` | 知源蓝 `oppo` |
| --- | --- | --- | --- | --- |
| `--bg` | `#080A0D` | `#F3F7FA` | `#F7F6F1` | `#F2F7FA` |
| `--surface` | `#11161C` | `#FFFFFF` | `#FFFEFA` | `#FFFFFF` |
| `--surface-2` | `#171D25` | `#EDF4F8` | `#F1EFE7` | `#EAF3F8` |
| `--surface-3` | `#1E2630` | `#E4EDF3` | `#E9E6DC` | `#DFECF3` |
| `--border` | `rgba(205, 228, 255, 0.10)` | `rgba(22, 54, 78, 0.09)` | `rgba(45, 39, 27, 0.10)` | `rgba(17, 50, 65, 0.09)` |
| `--border-strong` | `rgba(211, 234, 255, 0.17)` | `rgba(22, 54, 78, 0.16)` | `rgba(45, 39, 27, 0.17)` | `rgba(17, 50, 65, 0.17)` |
| `--text` | `rgba(245, 250, 255, 0.96)` | `rgba(15, 27, 36, 0.92)` | `rgba(34, 30, 23, 0.92)` | `rgba(13, 28, 36, 0.94)` |
| `--text-2` | `rgba(225, 236, 248, 0.74)` | `rgba(18, 34, 46, 0.65)` | `rgba(40, 35, 26, 0.66)` | `rgba(19, 43, 55, 0.68)` |
| `--text-3` | `rgba(216, 228, 241, 0.53)` | `rgba(20, 36, 47, 0.54)` | `rgba(42, 37, 28, 0.54)` | `rgba(22, 48, 61, 0.56)` |
| `--text-4` | `rgba(216, 228, 241, 0.34)` | `rgba(20, 36, 47, 0.30)` | `rgba(42, 37, 28, 0.30)` | `rgba(22, 48, 61, 0.31)` |
| `--accent` | `#1579AD` | `#0F6F9E` | `#0B668F` | `#0E7AA6` |
| `--accent-2` | `#79C8EF` | `#2AA4D8` | `#249ACB` | `#45AEDA` |
| `--accent-light` | `rgba(21, 121, 173, 0.22)` | `#E7F4FA` | `#E7F2F7` | `#E2F2F8` |
| `--accent-hover` | `#1C90C8` | `#0B5F88` | `#085678` | `#0A678E` |
| `--accent-ink` | `#A8DDF5` | `#0B5F88` | `#085678` | `#085E82` |
| `--accent-glow` | `rgba(32, 145, 200, 0.32)` | `rgba(15, 111, 158, 0.14)` | `rgba(11, 102, 143, 0.14)` | `rgba(14, 122, 166, 0.17)` |
| `--heat-0` | `rgba(21, 121, 173, 0.08)` | `#EFF5F9` | `#F0EDE6` | `#EDF5F8` |
| `--heat-1` | `#1D3341` | `#D2E4F0` | `#CFE1EB` | `#CEE6F0` |
| `--heat-2` | `#24475D` | `#B2D2E7` | `#B9D2E2` | `#AED8E7` |
| `--heat-3` | `#2C5C79` | `#96C3E0` | `#A8C5DA` | `#8AC8DE` |
| `--heat-4` | `#357497` | `#6BA9D1` | `#7FA6C1` | `#5BAECB` |
| `--heat-5` | `#4593BB` | `#3F86B4` | `#5387A7` | `#328AAE` |
| `--heat-ink` | `#A8DDF5` | `#27688F` | `#2E6581` | `#286784` |
| `--heat-ring` | `rgba(69, 147, 187, 0.55)` | `rgba(63, 134, 180, 0.38)` | `rgba(83, 135, 167, 0.38)` | `rgba(50, 138, 174, 0.38)` |
| `--success` | `#43B978` | `#16864B` | `#237A50` | `#16864B` |
| `--warning` | `#D6A442` | `#946600` | `#976A20` | `#8C681B` |
| `--danger` | `#E76666` | `#C63F3F` | `#C0443F` | `#C34444` |
| `--stagnant` | `#D98267` | `#C66B4C` | `#BD6A4B` | `#B56D4C` |
| `--info-blue` | `#68A9D8` | `#347DA8` | `#567C9A` | `#347DA8` |
| `--info-blue-light` | `rgba(104, 169, 216, 0.15)` | `#E9F2F7` | `#EBF0F2` | `#E8F2F7` |
| `--curio-amber` | `#D8B76A` | `#936D18` | `#8F6C27` | `#8A6A1D` |
| `--curio-bg` | `rgba(216, 183, 106, 0.12)` | `#FAF4E5` | `#F7F0DD` | `#F8F2E2` |
| `--violet` | `#A995D9` | `#7257A8` | `#7A638F` | `#725A94` |
| `--tag-warn-bg` | `rgba(214, 164, 66, 0.15)` | `#FBF2DF` | `#F5EAD3` | `#F8F0DB` |
| `--tag-warn-text` | `#F0C36E` | `#7A5700` | `#76531B` | `#755817` |
| `--tag-ok-bg` | `rgba(67, 185, 120, 0.16)` | `#E1F2E8` | `#E5F0E7` | `#DEF1E7` |
| `--tag-ok-text` | `#83DCA8` | `#126C3E` | `#286B47` | `#0E693F` |
| `--tag-danger-bg` | `rgba(231, 102, 102, 0.16)` | `#FAE9E7` | `#F9E9E5` | `#FAE8E6` |
| `--tag-danger-text` | `#FF9A9A` | `#AA3434` | `#A63B36` | `#A73535` |
| `--tag-neutral-bg` | `rgba(205, 228, 255, 0.07)` | `#EDF4F8` | `#F1EFE7` | `#EAF3F8` |
| `--tag-neutral-text` | `rgba(225, 236, 248, 0.56)` | `rgba(20, 36, 47, 0.50)` | `rgba(42, 37, 28, 0.50)` | `rgba(22, 48, 61, 0.52)` |
| `--tag-info-bg` | `rgba(104, 169, 216, 0.16)` | `#E9F2F7` | `#EBF0F2` | `#E8F2F7` |
| `--tag-info-text` | `#A2CEF0` | `#26698F` | `#46687F` | `#26698F` |
| `--success-bg-soft` | `rgba(67, 185, 120, 0.11)` | `rgba(22, 134, 75, 0.08)` | `rgba(35, 122, 80, 0.08)` | `rgba(22, 134, 75, 0.09)` |
| `--success-border` | `rgba(67, 185, 120, 0.40)` | `rgba(22, 134, 75, 0.32)` | `rgba(35, 122, 80, 0.32)` | `rgba(22, 134, 75, 0.34)` |
| `--warning-bg-soft` | `rgba(214, 164, 66, 0.11)` | `rgba(148, 102, 0, 0.09)` | `rgba(151, 106, 32, 0.09)` | `rgba(140, 104, 27, 0.09)` |
| `--warning-border` | `rgba(214, 164, 66, 0.40)` | `rgba(148, 102, 0, 0.32)` | `rgba(151, 106, 32, 0.32)` | `rgba(140, 104, 27, 0.32)` |
| `--danger-bg-soft` | `rgba(231, 102, 102, 0.11)` | `rgba(198, 63, 63, 0.08)` | `rgba(192, 68, 63, 0.08)` | `rgba(195, 68, 68, 0.08)` |
| `--danger-border` | `rgba(231, 102, 102, 0.40)` | `rgba(198, 63, 63, 0.32)` | `rgba(192, 68, 63, 0.32)` | `rgba(195, 68, 68, 0.32)` |
| `--overlay-bg` | `rgba(0, 0, 0, 0.68)` | `rgba(8, 23, 35, 0.30)` | `rgba(25, 22, 17, 0.32)` | `rgba(11, 29, 38, 0.30)` |
| `--shadow-sm` | `0 1px 2px rgba(0, 0, 0, 0.30), 0 4px 14px rgba(0, 0, 0, 0.14)` | `0 2px 8px rgba(22, 54, 78, 0.035)` | `0 2px 8px rgba(55, 46, 31, 0.035)` | `0 2px 8px rgba(15, 43, 58, 0.04)` |
| `--shadow` | `0 10px 30px rgba(0, 0, 0, 0.24)` | `0 10px 30px rgba(22, 54, 78, 0.06)` | `0 10px 30px rgba(55, 46, 31, 0.06)` | `0 10px 30px rgba(15, 43, 58, 0.07)` |
| `--shadow-hover` | `0 16px 42px rgba(0, 0, 0, 0.32)` | `0 16px 40px rgba(22, 54, 78, 0.09)` | `0 16px 40px rgba(55, 46, 31, 0.09)` | `0 16px 40px rgba(15, 43, 58, 0.10)` |
| `--shadow-lg` | `0 24px 64px rgba(0, 0, 0, 0.46)` | `0 24px 64px rgba(22, 54, 78, 0.12)` | `0 24px 64px rgba(55, 46, 31, 0.12)` | `0 24px 64px rgba(15, 43, 58, 0.13)` |
| `--shadow-modal` | `0 2px 10px rgba(0, 0, 0, 0.32), 0 30px 90px rgba(0, 0, 0, 0.62)` | `0 8px 24px rgba(22, 54, 78, 0.08), 0 34px 90px rgba(22, 54, 78, 0.17)` | `0 8px 24px rgba(55, 46, 31, 0.08), 0 34px 90px rgba(55, 46, 31, 0.17)` | `0 8px 24px rgba(15, 43, 58, 0.08), 0 34px 90px rgba(15, 43, 58, 0.18)` |
| `--shadow-focus` | `0 0 0 3px color-mix(in srgb, var(--accent) 32%, transparent)` | `0 0 0 3px color-mix(in srgb, var(--accent) 22%, transparent)` | `0 0 0 3px color-mix(in srgb, var(--accent) 22%, transparent)` | `0 0 0 3px color-mix(in srgb, var(--accent) 22%, transparent)` |
| `--toast-bg` | `#11161C` | `#FFFFFF` | `#FFFEFA` | `#FFFFFF` |
| `--toast-fg` | `#F5FAFF` | `#0C1A23` | `#272219` | `#0D1E28` |
| `--toast-action` | `#A8DDF5` | `#0B5F88` | `#085678` | `#085E82` |

## 条件覆盖

### `@media (max-width: 1100px)` → `:root`

| 令牌 | 覆盖值 |
| --- | --- |
| `--page-gutter` | `var(--sp-5)` |
| `--work-page-gutter` | `var(--sp-5)` |

### `@media (max-width: 960px)` → `:root`

| 令牌 | 覆盖值 |
| --- | --- |
| `--page-gutter` | `var(--sp-4)` |
| `--work-page-gutter` | `var(--sp-4)` |

### `[data-density='compact']`

| 令牌 | 覆盖值 |
| --- | --- |
| `--card-pad-vert` | `var(--sp-2)` |
| `--card-pad-horz` | `var(--sp-3)` |
| `--card-gap` | `var(--sp-2)` |
| `--card-min-w` | `220px` |
| `--work-panel-pad` | `var(--sp-3)` |
| `--work-section-pad` | `var(--sp-2)` |
| `--work-stack-gap` | `var(--sp-2)` |
| `--work-inline-gap` | `var(--sp-1)` |

### `:root:is([data-theme='raycast'])`

| 令牌 | 覆盖值 |
| --- | --- |
| `--lv-green` | `#54c3f0` |
| `--lv-green-deep` | `#8bdbf7` |
| `--lv-green-soft` | `rgba(84, 195, 240, .16)` |
| `--lv-green-faint` | `rgba(84, 195, 240, .09)` |
| `--lv-mint` | `rgba(84, 195, 240, .38)` |
| `--lv-rail` | `rgba(84, 195, 240, .30)` |
| `--lv-card-shadow` | `0 1px 2px rgba(0, 0, 0, .28)` |
| `--lv-card-shadow-hover` | `0 10px 30px rgba(84, 195, 240, .14)` |
