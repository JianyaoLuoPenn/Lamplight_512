# Lamplight HANDOFF

- 更新时间：2026-11-30（阶段 5：Vercel 生产已部署并核验；云端推送函数已部署、密钥已设置、cron→函数链路云端跑通；剩余真机验收）
- 项目路径：/Users/aaronluo/Project/Lamplight_512
- 分支：feature/multiplayer-pwa（从 main@da197fe 创建）
- 当前提交：07fbce5（已推送到 origin/feature/multiplayer-pwa，用户 2026-11-30 授权）；本 HANDOFF 更新在其后的提交中。main 未改动、未合并。

## 1. 差距报告（阶段 0，保留供参考）

main@da197fe 是纯前端模拟：`session.ts` 的 createWorld/worldReducer 在内存生成模拟成员；有 DemoControls；LIBRARIES 含 Van Pelt/Biotech 并套用 Fisher 坐标；Just me 会关闭整桌；换桌直接“到达”；无后端/登录/持久化/占位/记录/提醒/PWA/Vercel 配置/README。以上均已在本分支处理（见 §2）。

## 2. 已完成（文件）

数据库与云端（文件已写，**仅在本地 Supabase 执行过**）
- `supabase/migrations/20261130000100_core_schema.sql`：libraries/floors/study_tables/table_activity/profiles/preference_versions（不可变触发器）/study_groups（每桌一个活跃组的部分唯一索引）/group_members（每账号一个有效成员关系的部分唯一索引、公开快照列）/study_records/push_subscriptions/reminder_deliveries；private.request_log（幂等）；RLS（仅本人可读私有行，客户端无写权限）；Realtime 发布 table_activity + group_members。
- `..._0200_rpc.sql`：set_nickname、set_reminders、save_preferences（相同内容不重复建历史）、adopt_preference_version、claim_seat（加入/创建/换桌，单事务）、confirm_arrival、end_study（离线结束时间裁剪、幂等）、get_my_state、get_library_state（只返回活跃成员公开快照，无邮箱/用户 id）、get_preference_history、get_study_records、upsert/remove_push_subscription；service_role 专用：claim_due_reminders、reminder_still_due、record_reminder_result、run_maintenance；private.expire_stale_reservations。所有函数 SECURITY DEFINER + `search_path=''` + 显式 grant。
- `..._0300_seed_fisher.sql`：67 张 Fisher 桌子（由 `scripts/generate-fisher-seed.ts` 从 `src/fisher.ts` 生成；无成员）。
- `..._0400_cron.sql`：pg_cron 每分钟过期占位；每分钟若有到期提醒则经 pg_net 调用 Edge Function（URL/密钥从 Vault 读）；每日清理幂等日志。
- `supabase/functions/hourly-reminders/index.ts`：web-push 发送，CRON_SECRET 头校验；`supabase/config.toml` 中 verify_jwt=false。
- `supabase/config.toml`、`supabase/templates/*.html`（含 `{{ .Token }}`）。

前端
- `src/lib/rules.ts`（纯规则）、`api.ts`（RPC + 瞬时错误重试）、`supabase.ts`、`storage.ts`（按账号隔离缓存，退出清空）、`push.ts`、`useLamplight.ts`（权威刷新、Realtime 信号、20s 轮询、前台/联网重读、离线结束同步）。
- `src/App.tsx` 重写为服务器状态驱动（保留入口/前台三步表单/拉绳/地图/动画）；新增 `src/AuthScreens.tsx`、`src/AccountPanel.tsx`（偏好历史、学习记录、提醒、退出）、`src/UpdatePrompt.tsx`、`src/sw.ts`（precache + push 合一）、`src/multiplayer.css`、`src/places.ts`。
- `src/StudyScreens.tsx`：删除 DemoControls/WaitingRoom，计时由 arrived_at + 时钟偏移计算。`src/session.ts`：删除 createWorld。`src/data.ts`：仅 Fisher，删除模拟占用。
- PWA：`vite.config.ts`（vite-plugin-pwa injectManifest）、`index.html`（viewport-fit=cover，未禁止缩放，apple 元信息）、`public/icons/*`（由 `scripts/generate-icons.mjs` 渲染真实 PNG）、`public/.gitattributes`（icons 不走 LFS）。`.figma/make/site.json` 增加 title。
- 部署/文档：`vercel.json`、`scripts/check-assets.mjs`（阻止 LFS 指针/损坏素材/缺 env 发布）、`.env.example`、`README.md`、`.gitignore`（放行 .env.example）、`tsconfig.sw.json`。

测试
- `tests/rules.test.ts`（新）；`tests/study-modes.test.ts`（删去依赖模拟世界的用例）；删除 `tests/session.test.ts`（全部基于 createWorld，规则已被新需求取代：Just me 不再关桌、换桌需重新到达、无模拟用户 —— 由 rules.test.ts 与 DB 测试覆盖）。
- `tests/db/helpers.ts`、`tests/db/lamplight.db.test.ts`（真实本地数据库）。
- `tests/e2e/e2e.mjs`、`tests/e2e/visual.mjs`（手动 Playwright 脚本，不在 pnpm test 中）。

## 2b. 阶段 4 变更（用户确认的需求变更，见 REQUIREMENTS 变更记录）

- 登录：用户名 + 密码。用户名映射到 `<username>@users.lamplight.invalid`（src/lib/rules.ts `usernameToAuthEmail`），用户不可见、不收信；用户名私密、不可改；昵称公开可改。忘记密码由管理员用 SQL 重置（README §4，已本地验证）。已登录可改密码（AccountPanel → Change password）。
- 改动文件：src/lib/rules.ts、src/lib/useLamplight.ts（signUp/signIn/changePassword，返回 username 不再返回 email）、src/AuthScreens.tsx、src/AccountPanel.tsx、src/App.tsx（文案）、src/multiplayer.css、supabase/config.toml（minimum_password_length=8）、tests/db/helpers.ts（测试账号改为真实用户名密码注册）、tests/db/lamplight.db.test.ts（OTP 测试替换为账号测试）、tests/rules.test.ts、tests/e2e/e2e.mjs、README.md、docs/REQUIREMENTS.md。
- 2026-11-30 用户决定：暂不做 Sign in with Apple（需 Apple Developer Program 99 美元/年、OAuth 密钥每 6 个月需更新、iOS 主屏 PWA 中 OAuth 跳转有不回到 App 的风险）。以后若要做，先记入 REQUIREMENTS 并做真机跳转验证。
- 推送调用方校验：新迁移 20261130000500_cron_secret_check.sql，Edge Function 用 `check_cron_secret` 对比 Vault 中的 lamplight_cron_secret（生产无需 CRON_SECRET 环境变量；本地仍可用 CRON_SECRET）。
- 生产 VAPID 密钥已生成在 `supabase/.env.production`（gitignored，权限 600；VAPID_SUBJECT = https://lamplight-plum.vercel.app，不用个人邮箱）。公钥已给用户用于 Vercel。

## 2c. uu-dev 分支：地图亮桌 / 暗桌（2026-12-02，用户确认的需求变更）

- 分支 `uu-dev` 从 origin/feature/multiplayer-pwa@9977ec9 创建（组员 csmasteruu 的个人分支）。未合并到 feature/multiplayer-pwa 或 main，未部署。
- 删除地图上“同专业 / 空桌”的金色方框（v2.css 中 major-match / empty-highlight / table-unavailable 规则）。
- 新规则 `src/lib/rules.ts` `tableAccess(table, 我的伙伴偏好)`：只看空位与伙伴偏好，不看专业、讨论程度。空桌对所有人开放、满桌对所有人关闭；Just me 只开放空桌；One study partner 另开放“只有 1 人且此人也选 One”的桌；Multiple 另开放“所有成员都选 Multiple”的桌。`tableToPlace` 新增必填 `myPreference`，返回 `openToMe` / `closedReason`；离线不会把桌子变暗（只禁用按钮）。
- 地图（`src/App.tsx` TableMarker / Discovery / MapAccessKey，新文件 `src/map-access.css`，在 main.tsx 最后引入）：用户选定“夜间图书馆”风格——地图底图轻微压暗（brightness .87；2026-12-02 用户改回 B 原版 .74 / saturate .88，见 2j），开放桌 = 柔和暖色光晕 + 亮灯；不开放桌 = 柔和深色阴影 + 灰色熄灯（多段渐变 + 3px 模糊，边缘不生硬）。仍可点开暗桌看详情，详情里按钮显示 “Not open to you” 并说明原因。地图上方新增图例与当前偏好说明（偏好说明那一行已于 2026-12-02 按用户要求删除，见 2o）。
- 灯亮度改为取最先开启该桌者（members[0]，服务端按 reserved_at 排序）的讨论程度，原为全桌平均（`src/data.ts` tableLampAppearance）。5 档：光晕大小/不透明度和灯的发光随档位递增；1 档仍保留彩色灯罩、亮灯条和暖色光晕，与暗桌明显区分。
- Field guide 文案同步更新。
- **服务端未改**：`claim_seat` 仍只校验物理空位，新规则目前只在前端执行（按钮禁用）。如需强制，需要新迁移 + 本地 `pnpm test:db` + 用户授权后再上云。
- 检查：`pnpm test` 等价命令 32/32 通过（tests/rules.test.ts 新增 6 条规则用例并替换原 “Just me does not make a table unjoinable”；study-modes 灯亮度用例改为“首位成员决定”）。本环境没有 node_modules，未跑完整 `pnpm typecheck` / `pnpm build`；用 React 类型桩对 App.tsx / rules.ts / data.ts 做了前后对比，无新增类型错误。用模拟数据在无头 Chrome 渲染了 1F 地图（三种偏好 + 五档亮度 + 详情弹窗）检查明暗对比。未在真机 / 真实后端验证。

## 2d. uu-dev 分支：拉灯页前台入口（2026-12-02，用户确认）

- 拉灯页（填完偏好后、学习结束点 Back to the Library 后都会到这里）背景里画的前台改为可点：馆员头上新增对话气泡 “Change your preferences?”（用户在 A 铭牌 / B 木牌 / C 气泡三个手机预览中选了 C）。点气泡或画里的前台 → `editPreferences("lamp")` → 前台三步表单（预填当前偏好）→ 确认后回到拉灯页（沿用原有 editingFrom 流程，未改逻辑）。
- 新文件 `src/FrontDesk.tsx`（FrontDeskBubble + 透明的 FrontDeskHitArea，后者 tabIndex=-1，键盘/读屏走气泡）和 `src/front-desk.css`（main.tsx 最后引入）。气泡用 `.lamp-art-stage` 的容器单位跟随画里前台的位置，并限制在屏幕内、停在大台灯左侧不遮挡；拉灯动画进行时隐藏。
- 按用户要求删除页眉的 “Front desk” 文字按钮（App.tsx 与 refinements.css `.lamp-front-desk`）。学习结束页的 “Front Desk · change preferences” 链接保留。组员原有但未使用的 `BackgroundFrontDesk` 组件未改动。
- 检查：单测 32/32；类型桩对比无新增错误；用真实组件在 iPhone 13 / iPhone SE / Pixel 7 / iPad / 桌面五种尺寸渲染：气泡均完整在屏幕内、不与台灯重叠、高度 ≥ 44px，点气泡和点前台都会触发。完整流程（前台表单 → 回到拉灯页）需真实后端，未在本环境跑。

## 2e. uu-dev 分支：前台三步偏好表单（2026-12-02，用户确认）

- 只能点箭头翻页：去掉第 1 页滑块提交后自动跳页、第 2 页选专业后自动跳页；删掉箭头中间的 “Choose, or use the arrows”（第 3 页保留 “Confirm & continue to your lamp”）。
- 第 1 页：删 “How much discussion?”、滑块上方的当前档位大字（PixelSlider 新增 `showValue`，第 1 页传 false）、每档解释、“Find your study rhythm” 板块；副标题改为 “Quieter study, dimmer lamp. More discussion, brighter lamp.”
- 第 2 页：副标题改为 “Every major has its own colour; majors in the same school share one colour family.”；删 MajorAutocomplete 的 “Type any Penn major or your own program.” 及其 aria-describedby。
- 第 3 页：删副标题 “Your discussion level still comes first.” 与三档解释（其中 Just me 的旧解释与新亮桌规则矛盾）。滑块上方 “Multiple study partners 3 / 3” 大字按用户要求保留。
- 每页不滚动：新文件 `src/preferences-fit.css`（main.tsx 最后引入）。前台馆员画仍按固定比例占高度，三页在同一设备上大小一致；矮屏上比例减小（≤820px 高、≤700px、≤660px 三档）。宽屏（>760px）学院按钮 4 列、Major 与 Course 同一行；手机压缩字号与间距；第 1 页五个档位名在手机上改 14px，修复 “Light/Active Discussion” 互相挤在一起的原有问题。去掉 multiplayer.css 里底部箭头的 sticky 负边距（内容已放得下）；对话框 overflow:auto 仅作极端小屏兜底。
- 检查：单测 32/32；类型桩对比无新增错误；用真实 PreferenceForm 在 9 种尺寸（iPhone SE 主屏/浏览器、13 mini、iPhone 13 Safari/主屏、Pixel 7、iPad、1366×768、1440×900）× 三页 × 普通/最坏情况（学院与专业不一致时出现 “Use …” 提示）测量：对话框与整页滚动量全部为 0，三页馆员画高度一致；脚本确认点档位、拖滑块、选专业都不再跳页，箭头与确认正常。

## 2f. uu-dev 分支：前台偏好改为两步（2026-12-02，用户确认；取代 2e 的三页结构）

- `PreferenceForm` 改为两步：第 1 步 “Your study style”（小标题 Discussion level + 说明 “Quieter study, dimmer lamp. More discussion, brighter lamp.”、Study company、Open to connecting later?），第 2 步 “Your school & major”（Choose your school 下方说明 “Every major has its own colour; …”）。两个滑块都不显示当前档位大字、不显示每档解释；“Step x of 2” 与 “Past preferences” 叠放在标题右侧；箭头中间不放文字（仅保存中显示 “Saving your preferences…”）；最后一步右箭头 aria-label 为 “Confirm preferences”。
- `src/preferences-fit.css` 重写：两步长度相近（学院按钮放大：宽屏 62px、手机 46px、iPhone SE 42px；出现 “Use …” 提示时手机按钮自动缩 4px）；宽屏两个滑块并排、学院 4 列、Major 与 Course 同行；馆员画两步同高，矮屏缩小（≤820 / ≤700 / ≤660px 高三档）。“Use …” 链接改为与 “Penn reference lists” 相同的深棕色 #746541、同字号。
- 同步：`tests/e2e/e2e.mjs`、`tests/e2e/visual.mjs` 按两步流程修改（未在本环境运行，需本地 Supabase）；README 验收脚本 “3 steps” → “2 steps”；REQUIREMENTS 第二节与变更记录。
- 检查：单测 32/32；类型桩对比无新增错误；真实 PreferenceForm 在 9 种尺寸 × 正常/特殊情况 共 18 组：两步对话框与整页滚动均为 0，两步馆员画同高，底部箭头在屏内，确认可触发；两步内容高度正常情况相差 ≤2%，特殊情况第 2 步长 3–9%。行为脚本确认点档位/拖滑块/选专业都不跳页，所有删除的文字均不再出现。

## 2g. uu-dev 分支：地图页放大（2026-12-02，用户确认第四版预览）

- 去掉地图的 − / + 按钮和缩放百分比（`src/FisherMap.tsx` 删除 `.fisher-map-tools`）；缩放改为双指捏合、滚轮/触控板，键盘 + / − / 0 / 方向键保留；读屏提示同步更新。
- 地图框铺满页面剩余空间（长方形）；100% 时整张楼层图（含标题、指南针）被拉伸铺满地图框，不裁切、可变形：`src/map-geometry.ts` 新增 `mapFillSize`，FisherMap 改用它（原 `mapFitSize` 保留未删）。导航页也用同一组件，因此导航页的楼层图同样按地图框拉伸（框为正方形时 2F 会横向拉宽）。
- 新文件 `src/map-page.css`（main.tsx 最后引入）：缩小馆名、可用性提示、楼层按钮、“Your lamp”、图例；去掉原 “100dvh - 400px” 的地图尺寸上限；宽屏（≥900px）地图在左、“Your lamp”+图例在右栏；地图背景改 #0d1a18；楼层图 `image-rendering: pixelated`。
- 拉伸倍数（相对原比例）：iPhone 13 1F 纵向 1.45×，Pixel 7 1F 纵向 1.55×，笔记本 1366×768 1F 横向 1.59×、2F 横向 2.12×（用户看过预览后选择此方案）。
- 检查：单测 33/33（`tests/map-geometry.test.ts` 新增 “fills the camera and is never cropped”）；类型桩无新增错误；真实组件在 8 种尺寸 × 5 层：楼层图四边与地图框重合（铺满且不裁切）、所有桌子在画面内、页面不滚动、无缩放按钮/百分比，键盘与滚轮缩放可用；与用户确认的预览逐像素一致。双指缩放逻辑未改，未在真机测。

## 2h. uu-dev 分支：楼层标题和指南针不拉伸、五层统一（2026-12-02，用户确认预览）

- 问题：2g 之后楼层图整张拉伸，图里自带的标题和指南针也跟着变形；而且五层原图的标题/指南针样式、位置各不相同（Ground 有两个指南针，2F 底部多一个标签，3F 标题在底部）。
- 楼层 PNG 是 Git LFS 文件，不改。新文件 `src/fisher-art-covers.ts`：每层原图上标题、指南针（含 2F/3F 底部标签、Ground 左侧第二个指南针）的位置（% 坐标）和周围背景色，用同色块盖住；2F/3F 底部标签后面穿过的装饰线在色块里重画（`line`）。色块与原图一起拉伸，并用与原图相同的滤镜（见 `src/fisher-floor-labels.css`，须与 map-access.css 的 `.fisher-map-layer > img` 保持一致）。
- 新文件 `src/FisherFloorLabels.tsx`：统一标题框（“Fisher Fine Arts Library” + 楼层名）和指南针（N + 向上箭头），位置固定为楼层图左上 7.5% / 5%、右上 8.5% / 5%；大小用 em，基准字号 `--map-label` 由 `src/map-geometry.ts` 新增的 `mapLabelSize(地图框宽, 高)` 给出（宽×2.75%、高×3.6% 取小，9–24px），只取决于地图框，五层一样大、等比缩放不变形；放大地图时跟着地图移动、不变大。用户确认不放校徽/建筑小图标（手机左上角空间只有约 120px）。
- `src/FisherMap.tsx`：图层上设 `--map-label`，在原图和桌子之间渲染遮盖块、标题、指南针（aria-hidden，读屏仍读图片 alt 和地图 aria-label）。导航页用同一组件，同样生效。
- 检查：单测 35/35（`tests/map-geometry.test.ts` 新增标题字号与遮盖块两条）；类型桩无新增错误；真实组件在 6 种尺寸 × 5 层：标题/指南针五层位置、大小相同，不压住桌子，页面不滚动；与用户确认的预览逐像素一致。

## 2i. uu-dev 分支：Past preferences 点一条自动填表（2026-12-02，用户确认预览）

- `src/AccountPanel.tsx` 的 `PreferenceHistory`：每条历史整块是一个按钮（日期、Current/Reused 标记、偏好摘要、箭头），去掉 “Use these again” 按钮；说明改为 “Tap one to fill in your answers. Nothing is saved until you confirm.”；属性由 `onAdopted` 改为 `onPick`。新文件 `src/preference-history.css`（main.tsx 最后引入）。
- `src/App.tsx` 新增 `pickPastPreference`：只把这条历史填进前台表单（第 1 步讨论程度、学习伙伴人数、是否愿意之后交流；第 2 步学院、专业、课程），关掉列表，不保存、不翻页；仍要按箭头翻页，最后一个箭头确认时才保存（`save_preferences`，与最新一条相同则不重复建历史）。从右上角头像菜单打开时，先进入前台（在地图或有座位时确认后回地图，否则回拉灯页）。
- 不再调用 `adoptPreference`（`api.ts`、`useLamplight.ts`、数据库函数 `adopt_preference_version` 保留未删）；以后新建的历史不会再有 “Reused” 标记，旧记录照常显示。
- 检查：真实组件在 iPhone 13 / SE 上与用户确认的预览逐像素一致；点一条后表单填好、停在第 1 步、未触发保存，按箭头到第 2 步学院/专业/课程已填；单测 35/35；类型桩无新增错误。

## 2j. uu-dev 分支：地图调回 B 原版暗度 + 演示数据（2026-12-02，用户确认预览）

- 用户觉得暗桌不够暗，指定要最早的 B 方案效果：`src/map-access.css` 楼层图滤镜由 brightness .87 / saturate .94 改回 .74 / .88；`src/fisher-floor-labels.css` 里遮盖块用同一滤镜（两处必须一致，否则遮盖块会露出来）。亮桌、灯、暗桌样式不变。
- 演示数据（不在仓库里，作为文件给了用户，只在其个人测试项目 lsgcsaynbdcjmyllacvb 用）：`lamplight-demo-data.sql` 在 1F 放 17 个演示用户 / 9 张桌（以 Multiple 视角：5 张亮桌讨论程度 1–5、不同学院专业颜色；暗桌 = Just me 一张、坐满一张、两个 One 一张、一个 One 一张），`lamplight-demo-cleanup.sql` 清除。演示账号邮箱 `@demo.lamplight.invalid`、无密码；演示成员 status=arrived 不会自动离开；脚本可重复运行，已有人坐的桌跳过；清除时真人加入的桌保留。两个脚本在本地模拟库（Supabase 对象用桩）验证过。
- 检查：真实代码渲染与用户确认的预览逐像素一致；单测 35/35。

## 2k. uu-dev 分支：删除 “No active seat right now” 页面（2026-12-02，用户要求）

- `src/App.tsx` 删除 `EmptyState` 组件。原来它在“导航页没有座位”或“学习页没有已到达的座位”时出现（例如 3 分钟占座过期、离开占座、结束学习的一瞬间），唯一按钮是 Back to map。现在这些情况直接回地图（新 effect：`seatless` 时 `setScene("map")`，自己正在结束时由原流程处理）；占座过期仍有原来的提示。
- 结束学习时：新增 `endingTarget`，在 0.8 秒结束动画期间学习页继续显示刚结束的那次学习（`studyMembership`），之后照旧进入完成页，不再闪出空页面。
- 检查：类型桩无新增错误，单测 35/35；App 级流程（过期、离开、结束）只做了代码走查，未在真实账号上跑。

## 2l. uu-dev 分支：桌灯颜色只跟开桌的人（2026-12-02，用户确认）

- `src/data.ts` 的 `tableLampAppearance`：灯的颜色（学院+专业）和亮度（讨论程度）都只取第一个成员（开桌的人）；原来颜色是全桌每人一段的多色灯。成员按加入时间排序，开桌的人离开后灯交给下一个最早加入的人。只影响地图上的桌灯；学习页里每个人自己的灯、开放/不开放规则不变；点开桌子详情仍列出每个人的专业。
- Field guide 文案同步：“A group’s lamp — its colour and brightness — follows the person who started the table; if they leave, it passes to whoever joined next.”
- `tests/study-modes.test.ts`：原“mixed tables keep each distinct shade”改为“a group lamp takes colour and brightness only from the person who started the table”（含开桌人离开后交接）。单测 35/35；类型桩无新增错误；演示数据渲染确认地图上没有多色灯。

## 2m. uu-dev 分支：地图页“回到前台”按钮换成前台馆员图标（2026-12-02，用户选方案 B）

- `src/PixelArt.tsx` 的 `PixelIcon` 新增 `frontDesk`：16×16 像素图，馆员（深棕头发、金色眼镜、绿毛衣）坐在前台后面，桌上一张纸，颜色取自 `src/art.ts` 的前台画（`frontDesk` / `person`）。
- `src/App.tsx` 地图页 `.edit-preferences` 按钮由书本图标改为 `frontDesk`；文字（电脑上 “Your preferences ↗”、读屏 “Your preferences”）不变。Field guide、Past preferences 的书本图标不变。
- 检查：真实代码渲染的按钮与用户确认的预览逐像素一致（手机、电脑）；单测 35/35；类型桩无新增错误。

## 2n. uu-dev 分支：修复手机上双指缩放地图（2026-12-02，用户反馈 iPhone 上不能缩放）

- 原因（推断）：去掉 − / + 按钮后，手机上只能靠双指缩放；iPhone Safari 遇到双指手势会自己缩放整页，`touch-action: none` 挡不住。另外手指若落在桌子（按钮）上，原代码完全不记录这根手指，于是在桌子附近捏合也不生效。
- `src/FisherMap.tsx`：在地图元素上加非被动的 `touchmove`（`preventDefault`）和 Safari 的 `gesturestart/gesturechange/gestureend`（`preventDefault`），挡住整页缩放/滚动，交给原来的指针逻辑缩放和拖动地图；点按（包括点桌子）不受影响。落在桌子上的手指现在也计入双指捏合，但单指从桌子开始拖动仍不平移（保持点桌子可用）；每次新手势开始（`isPrimary`）清空记录，避免残留手指。导航页用同一组件，同样生效。
- 检查（Chrome 手机模拟 + CDP 触控）：空白处双指放大/缩小、一根手指在桌子上的双指放大、放大后单指拖动、点桌子选中、电脑滚轮缩放与鼠标拖动都正常；类型桩无新增错误；单测 35/35。**iPhone Safari 本身无法在这里模拟，需要真机确认。**

## 2o. uu-dev 分支：删除图例下的偏好说明（2026-12-02，用户确认）

- `src/App.tsx`：`MapAccessKey` 只保留 “Lit: open to you / Dark: full or not open” 图例，删掉下面那行 “You chose “…”: Empty tables …”（三种偏好的说明 `ACCESS_HINTS` 一起删除，组件不再接收 preference）。`src/map-access.css`、`src/map-page.css` 删掉对应的 `.key-rule` 样式。
- 不变：点开暗桌时的 “Not open to you” 和原因、Field guide 说明。
- 检查：8 种尺寸页面都不滚动，手机上地图因此变高（iPhone 13：531 → 562px）；类型桩无新增错误；单测 35/35。

## 3. 进行中 / 半完成

- 无代码半成品。未在真机验证：Web Push 真实送达、主屏安装后的完整流程。

## 4. 检查与测试结果（2026-11-30，本机）

通过：
- `pnpm test`：25/25。`pnpm typecheck`（app + SW）：通过。`node scripts/check-assets.mjs`：通过。`vite build`：通过（SW precache 16 项约 825 KiB；地图 PNG 运行时缓存）。
- `pnpm test:db`（本地 Supabase CLI 2.90.0）：16/16。覆盖验收项 2、3、4、5、6、7、8、10（服务端部分）、11、12（去重/结束后停止）；另含 12 人×5 轮抢最后一座、并发创建、交叉换桌无死锁。过期与“已学 N 小时”通过 service role 改时间戳模拟。
- Playwright E2E（iPhone 13 视口，两个独立账号，本地栈，真实邮件验证码经 Mailpit）：注册→昵称→偏好→拉绳→创建（3:00）→B 看到 A 个人灯与“On the way”及两条提示→加入→匹配动画→到达→刷新恢复计时→同账号第二设备恢复学习页→B 断网结束显示“Waiting to sync”→联网自动同步→A 变 “Studying Solo”→学习记录；页面错误 0。
- iPhone SE 视觉检查：五人六座桌详情可滚动、不溢出、5 盏独立灯；第 2 步箭头不再被遮挡。
- Edge Function 本地：错误密钥 403；正确密钥运行；到期提醒被领取、加密并尝试发送、网络失败记为可重试、不重复；pg_cron→pg_net→函数整条链本地跑通（使用本地 Vault 测试值）。
- 生产冒烟（https://lamplight-plum.vercel.app ，提交 b8ce05a 的构建）：图标/字体/地图 PNG 均 200 且为真实文件（非 LFS 指针）；深链接 SPA 回退正常；sw.js no-cache；manifest 正确；bundle 只含 Supabase URL、publishable key、VAPID 公钥（“sb_secret_” 命中是 supabase-js 库内前缀检查，误报）；Playwright（iPhone 13 视口）SW active、登录页显示、错误账号显示 “Username or password is incorrect.”、断网刷新仍可打开、页面错误 0。未注册任何账号。
- 云端推送函数：见 §9 阶段 5。

未验证（必须如实说明）：
- 真实 iPhone：安装到主屏、注册、占座/到达、锁屏推送接收 —— 用户已做；通知点击恢复、锁屏后计时、两台手机互看 —— 未确认。
- 推送真实送达：APNs（iPhone）已验证；FCM/桌面浏览器未验证。
- 云端完整用户流程（注册/占座/提醒）—— 未在生产跑（没有在生产创建测试账号）；只做了下方生产冒烟。
- 两台真实手机跨设备同步 —— 仅用两个浏览器上下文模拟。

## 5. 剩余任务（优先级）

- 2026-11-30 真机反馈“没收到推送”：云端查得 push_subscriptions=0、两个账号 reminders_enabled=false（会话侧正常）。原因是 UI：开关和“允许锁屏通知”是两步，且权限已 granted 但无订阅时按钮被隐藏。已修：AccountPanel ReminderSettings 打开开关即在同一次点击中请求权限并订阅，再设 reminders_enabled；状态按真实订阅（push.ts `hasPushSubscription`）显示，未订阅时给“为本设备开启”按钮。typecheck/26 单测/build 通过；真机未验证。

- 2026-11-30 真机反馈“更新提示点 Refresh 没反应”：UpdatePrompt 改为直接向 registration.waiting 发 SKIP_WAITING、监听 controllerchange 后刷新、3 秒兜底刷新；sw.ts 在 activate 时 clients.claim()。本地 Playwright 模拟更新：点击后刷新、无 waiting、提示消失、无错误。iOS 真机未验证（旧版页面上的按钮无法远程修复，用户需在多任务里关掉 App 再打开来拿到新版）。

- 2026-12-01 用户要求：数字（尤其 5）在马赛克字体下不清晰。新增 `public/fonts/lamplight-digits.ttf`（2.2 KB，由 `scripts/generate-digit-font.py` 从 Pixelify Sans 派生，5×7 像素网格、同字宽；需 fonttools + skia-pathops），在 `src/index.css` 以同名 "Pixelify Sans" + `unicode-range: U+0030-0039` 覆盖 0–9，字母不变；VT323 数字本身清晰未改。该字体不走 LFS（public/.gitattributes），已加入 check-assets 必需列表，SW 已预缓存。Chromium 渲染对比已看；iPhone 真机未看。
- 2026-12-01 阶段 6（用户要求）：
  - 提醒默认开启：迁移 `20261201000100_reminders_default_on.sql`（profiles.reminders_enabled 默认 true；已有账号不变）。学习页新增 `src/PushNudge.tsx` 卡片，请用户点一下授权锁屏通知（iOS 要求手势），可“Not now”（按账号本地记住）。
  - 每人自设提醒间隔（mins）：迁移 `20261201000200_reminder_interval_minutes.sql`（profiles.reminder_interval_minutes 默认 60、1–240；`set_reminder_interval`；get_my_state 返回该字段；reminders_due 与新函数 claim_due_study_reminders 按每人间隔）。Edge Function 文案改为 “You've studied for N mins”。AccountPanel 新增 “Every [ ] mins”。应用内提醒同步改为按间隔。
  - 页眉账号入口改为像素头像 `src/PixelAvatar.tsx`（昵称首字母 + 本人台灯颜色）。
  - 本地：typecheck 通过；单测 27/27；test:db 17/17（改名后重跑仍 17/17）；Playwright（本地栈 iPhone 13 视口）新账号提醒默认 On、学习页出现授权卡片、Not now 后刷新不再出现、间隔改为 15 保存成功、页眉头像正确、无页面错误。
  - 云端（用户批准后）：0100、0200 均已执行并对齐版本号（20261201000100/0200）。MCP 确认会拒绝含 drop 的迁移，所以 0200 不删除任何对象：新增 `claim_due_study_reminders`（返回 interval_minutes），旧 `claim_due_reminders` 与 0600 的 `private.settings`/`private.reminder_interval_seconds` 保留但不再使用（本地已对齐为同样状态）。已重新部署 hourly-reminders；用 Vault 密钥经 pg_net 调用 → 200。权限核验：set_reminder_interval 仅 authenticated；claim_due_study_reminders 仅 service_role。真机未验证自定义间隔推送。
- ✅ 2026-12-01 00:03 UTC 真机锁屏推送验证成功（用户确认收到）：云端 push_subscriptions 1 条（web.push.apple.com），函数返回 claimed 1 / sent 1，reminder_deliveries 记录 sent_count=1。测试结束后云端提醒间隔**已恢复为 3600 秒**。

0. 用户：Supabase Auth → URL Configuration 设 Site URL/Redirect URLs（不影响用户名密码登录，未核验是否已设）。然后按 README §7 真机验收（用户自己的真实账号，两台 iPhone 或 iPhone + 另一设备），重点锁屏推送。
1. ✅ 已完成：提交并推送（07fbce5）。
2. ✅ 已完成：云端迁移（见 §9）。
3. ~~SMTP~~ 不再需要（改为用户名密码）。
4. ✅ 已完成：VAPID 函数密钥、函数部署、Vault（见 §9）。
5. ✅ 已完成：Vercel 部署（见 §9）；Auth URL 待用户。
6. 按 README §7 用两台真实 iPhone 验收，尤其推送。
7. 可选改进：小屏 100% 缩放时标记重叠（原版已有）；`expire_stale_reservations` 的 effective_count 子查询在大规模时可优化。

下一步先做：真机验收（§5 第 0 项）。可选：为 6 个未建索引的外键加索引的新迁移。

## 6. 关键决定

用户已确认：docs/REQUIREMENTS.md 全部规则；架构 Vercel + Supabase、无独立后端。

实现时选择（可调整）：
- 所有写操作走 SECURITY DEFINER RPC；客户端表权限只有 SELECT（本人行）。原因：容量/权限/时间必须由数据库裁决。
- 锁顺序：用户 advisory lock → study_tables 行按 id 升序 → 成员行；清理任务只锁桌（SKIP LOCKED）。客户端对 40P01/40001 用同一 request id 重试。
- 有效成员 = arrived 或 (reserved 且未过期)；所有容量查询即时排除过期占位，cron 只是清理。
- 到达判定用 `clock_timestamp()`（持锁后的服务器时间）。
- 未到达就换桌/离开不写学习记录（没有学习时长）。
- 偏好确认内容与最新版本完全相同时不新增历史（避免重复）；采用旧版本总是新建一条。
- 公开快照存在 group_members 上；成员结束后 get_library_state 不再返回。
- 提醒只发“当前完成的小时”，跳过错过的小时，防轰炸；transient 失败最多 3 次。
- 推送订阅 endpoint 唯一；同一设备换账号登录时 upsert 会转给新账号；退出时删除并 unsubscribe。
- Realtime 只作“有变化”信号（table_activity 无个人数据），随后读取权威 RPC；另有 20s 轮询。
- 地图标记悬浮预览只显示人数/空位，个人偏好只在详情弹窗显示。
- 预置桌子在迁移中（生产也需要），supabase/seed.sql 不存在（不预置任何成员）。
- 前台三步表单：每次进入都预填最新偏好并需确认（确保“当次确认的最新偏好”）。

## 7. 已知问题 / 尝试过的方案

- 原版已有：iPhone 13/SE 上第 2 步 Major 输入框盖住底部箭头 → 已修（`src/multiplayer.css` 让对话框滚动、箭头 sticky）。
- 原版已有：小屏 100% 缩放时相邻桌子标记重叠，需放大点选；已把手机端地图高度放大，但未改标记尺寸。
- 构建初次失败：vite-plugin-pwa 的 react 注册需要 `workbox-window` → 已加入 devDependencies。
- 本机 Playwright 1.57 需要 chromium-1200，缓存只有 1243 → 通过 executablePath 使用 1243（脚本支持 CHROMIUM_PATH）。
- 本地 `supabase status` 显示的是 CLI 默认本地开发密钥，不是秘密，也不可用于生产。

## 8. 未提交 / 未跟踪文件

原有用户改动（**不要提交、重置或覆盖**）：`Lamplight-V2-*.zip`（4 个）、`public/fisher/*.png`（10 个）、`public/fonts/*.ttf`（2 个）显示为 M —— 仅因 `.gitattributes` 的 LFS 过滤与 HEAD 中的普通二进制不一致，内容相同。

本次工作：§2 所列全部文件，以及修改：`.figma/make/site.json`、`.gitignore`、`AGENTS.md`、`index.html`、`package.json`、`pnpm-lock.yaml`、`public/.gitattributes`、`src/*`、`tests/*`、`tsconfig.json`、`vite.config.ts`；删除 `tests/session.test.ts`。

本地私有文件（已 gitignore，不要提交）：`.env.local`、`supabase/functions/.env`（本地测试 VAPID 与 CRON_SECRET，仅本地用途）。

## 9. 外部环境状态

- 本地 Supabase（Docker）：运行中；4 个迁移已执行；本地 Vault 已写入 lamplight_functions_url=http://kong:8000/functions/v1 与本地测试 cron secret；本地 cron 每分钟运行。
- 仍在运行的本地进程：`supabase start` 栈、`supabase functions serve`、`vite`（8443）。可用 `supabase stop` 与结束 vite/functions serve 进程停止；不影响任何云端。
- 新迁移 `20261130000600_reminder_interval_setting.sql`：`private.settings`（reminder_interval_seconds，默认 3600）+ `private.reminder_interval_seconds()`；reminders_due / claim_due_reminders 改用该间隔。本地已执行，`test:db` 16/16；云端已经 MCP 执行并对齐版本号，当前值 3600（30 秒测试已结束）。
- 云端 Supabase 项目 “LampLight”（pcfpxslaatbfurtwbgoi）：2026-11-30 经 Supabase MCP（apply_migration）执行了全部 4 个迁移（执行前确认项目为空、无迁移历史）。之后把 supabase_migrations.schema_migrations 的版本号改为与仓库文件名一致（20261130000100/0200/0300/0400），以后用 CLI `supabase db push` 不会重复执行。
  - 核验：云端与本地的函数定义、RLS 策略、表授权、函数执行权限 md5 完全一致；33 个函数、67 张桌子/292 座、3 个 cron 任务、Realtime 发布 2 张表、public 表全部启用 RLS。
  - Advisors：安全 13 个 WARN 均为有意开放给 authenticated 的 API 函数（service 专用函数未出现在列表，anon 无权限）；2 个 INFO（study_groups/reminder_deliveries 有 RLS 无策略，有意）。性能 INFO：6 个外键无索引、新库未用索引。
  - 18:54 UTC 已确认云端 cron 两个每分钟任务运行成功。
  - 阶段 4：已对云端执行 20261130000500_cron_secret_check（版本号已对齐）；已在云端 Vault 创建 lamplight_functions_url 与 lamplight_cron_secret（后者在数据库内随机生成，未经过任何人）。
  - 阶段 5（用户 supabase login 后）：`supabase secrets set --env-file supabase/.env.production` 设置 VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY/VAPID_SUBJECT（值未显示）；`supabase functions deploy hourly-reminders --no-verify-jwt` 已部署。核验：无密钥/错误密钥 POST 均 403；在数据库内用 Vault 两个值经 pg_net 调用函数 → 200 `{"claimed":0,"sent":0,...}`（无到期提醒时的正确结果）；3 个 cron 任务 active。
  - 云端无任何测试数据（未在云端跑测试、未建测试账号）。APNs/FCM 真实送达未验证。
- Vercel：项目 `lamplight`（jianyaoluopenns-projects，Hobby），生产网址 https://lamplight-plum.vercel.app ；Production Branch = feature/multiplayer-pwa；3 个 VITE_ 变量已由用户设置。`lamplight.vercel.app` 属于别人（402），不要使用。
- Supabase Auth（经公开 /auth/v1/settings 核验）：Email 启用、Confirm email 关闭、允许注册。
- uu-dev 个人测试环境（2026-12-02，csmasteruu 自建，与组员正式环境完全分开，数据不互通）：
  - Vercel（csmasteruu 个人 Hobby）：https://lamplight-wenqing.vercel.app ；代码来自 GitHub 仓库 csmasteruu/lamplight-wenqing 的 main（本地 remote 名 mine）（= 本仓库 uu-dev，用 `git push --no-verify mine uu-dev:main` 更新）；只设了 VITE_SUPABASE_URL、VITE_SUPABASE_PUBLISHABLE_KEY，未设 VAPID。
  - Supabase（csmasteruu 个人 Free）：项目 lsgcsaynbdcjmyllacvb。8 个 migration 原样合成一个事务在 SQL Editor 运行一次（未用 CLI，schema_migrations 无记录；以后用 CLI 推送需先对齐版本号）；运行时 RLS 提示选了开启（public 表本已开启，另给 private.request_log / private.settings 开启，函数为表主人不受影响）；核验 67 桌 / 292 座 / 3 个 cron。Auth：Email 启用、Confirm email 关闭、允许注册（已经 /auth/v1/settings 核验）。未部署 hourly-reminders 函数、未建 Vault 密钥 → 无锁屏推送（App 内提醒照常，提醒派发为空操作）。
  - 2026-12-02 冒烟：页面加载无报错；bundle 只含新项目 URL（不含 pcfpxslaatbfurtwbgoi）；地图 PNG 为真实文件（1.8MB）。
- GitHub：已推送 feature/multiplayer-pwa。

## 10. 需要用户完成的配置（只列名称与位置）

- Vercel：导入仓库；Environment Variables：`VITE_SUPABASE_URL`、`VITE_SUPABASE_PUBLISHABLE_KEY`、`VITE_VAPID_PUBLIC_KEY`；Settings → Git → Production Branch = `feature/multiplayer-pwa`（用户已获告知：生产将运行开发分支，main 不变）。完成后把生产网址告诉助手。
- Supabase → Authentication → Sign In / Providers → Email：保持启用、**关闭 Confirm email**、Minimum password length = 8。（关闭前注册会提示被邮箱确认阻挡。）
- Supabase → Authentication → URL Configuration：Site URL、Redirect URLs（等 Vercel 网址）。
- 推送：✅ 已完成（用户已 supabase login；CLI 2.90.0，本机已登录）。以后改函数后重新部署用同一命令：`supabase functions deploy hourly-reminders --no-verify-jwt --project-ref pcfpxslaatbfurtwbgoi`。
- 不再需要：SMTP、邮件模板、Vault 手动写入（已完成）。

## 11. 下一位助手接手指令

读 docs/REQUIREMENTS.md 与本文件，`git status` 确认在 feature/multiplayer-pwa 且工作区与 §8 一致。运行 `supabase start`、`pnpm test`、`pnpm typecheck`、`pnpm test:db` 确认基线（应为 25/25、通过、16/16）。不要提交 zip/fisher/fonts 的 LFS 差异；不要对云端执行迁移、推送或部署，除非用户已明确授权。下一步见 §5。

## 2026-12-02 feature/soft-study-company（基于 uu-dev + 最新 feature/multiplayer-pwa；已快进合并到 feature/multiplayer-pwa 并上线）

- 用户决定：不在 uu-dev 上改，另开本分支测试队友 PR #1。
- 人数偏好改为软规则：不匹配的桌子变暗但有空位仍可加入；加入或换桌前弹出醒目提醒（`.company-notice`，标题如 “Someone here prefers a smaller study group”，逐个列出谁选了什么）；只有满桌不能加入。`claim_seat` 本来就只查空位，所以前后端一致，无需改函数。
- 地图判断亮暗改用已保存的最新偏好（`lp.me.latest_preference`），与 `claim_seat` 一致，不再受未保存的表单影响。
- 桌子按画面家具类型统一座位：carrel/单人桌 1、双人桌 2、小桌 4，长桌按画上的椅子数 5–8（`src/fisher.ts` 的 `TableType` 和每张长桌的 seats），并补上漏掉的 36 张桌子，共 103 张（30×1、22×2、30×4、3×5、5×6、9×7、4×8）；台灯和箭头已逐张对准桌面。新迁移 `20261202000100_fisher_tables_by_furniture.sql`（upsert study_tables + table_activity，只改数据），由 `scripts/generate-fisher-tables.ts` 生成。**只在本地执行过，云端未执行。**
- 测试（本地 Supabase 栈）：单测 36/36；typecheck、build 通过；test:db 18/18（新增：数据库 99 张桌与代码一致、同类桌容量一致、carrel 只坐 1 人）；Playwright e2e 通过（Bram 加入 Ada 的 Just me 桌看到提醒并 Join anyway），页面错误 0。
- 沿用 uu-dev：桌灯颜色/亮度只跟开桌的人，用户已确认接受。
- 已上线（用户授权“测试成功的话就上线到主页”）：云端经 MCP 执行 `20261202000100_fisher_tables_by_furniture` 并把版本号对齐为 20261202000100，云端 103 张桌、容量分布与代码一致；`feature/multiplayer-pwa` 快进到 6fcdf32 并推送，Vercel 生产部署 READY，线上 JS 含新提醒文案，/hello_styles 仍 200。PR #1（uu-dev）因此显示为已合并。线上未注册测试账号。
- 演示数据：`scripts/seed-demo.ts`。本地默认（密码 lamplight-demo，会先清空本地座位）；线上模式 `LAMPLIGHT_DEMO_TARGET=production`，只用公开 URL + publishable key，随机密码不入库，从不结束他人座位，遇真实用户占用的桌子跳过；`--leave` 只结束演示用户的座位。
- 弹窗布局：`src/modal-layout.css`（最后加载）让所有 `.modal-backdrop` 从顶部栏下方开始。
- 2026-12-02 线上已加入 35 个演示用户（18 张桌，全部 arrived），密码在本机未入库的 `.env.demo-accounts`；真实用户 anvi（fisher-4-9）未受影响。Supabase 注册有频率限制，脚本可重复运行。弹窗布局已在线上用 iPhone 18 Pro / iPad Pro 11 尺寸验证。
- 2026-12-03 布局：`src/app-shell.css` 让整个应用固定一屏不滚动（弹窗与小屏登录卡片内部可滚动）；导航页重做（全高地图、以自己的桌为中心放大、底部操作卡片）；配对页按剩余高度缩放画面、隐藏页脚；学习页换桌入口改名为 “Map · Change table”。检查方法：Playwright 遍历所有页面，找出被裁掉或超出屏幕的按钮和标题（整页不滚动后不能再用 scrollHeight 判断）。
- 2026-12-03 学习记录同伴 + 联系方式 + 头像上传（用户确认，见 REQUIREMENTS 变更记录）：
  - 迁移 `20261203000100_study_companions_contact_cards.sql`：`contact_cards` 表（无客户端权限）；`get_study_records` 每条记录带 `companions`；`get_companion_card`（重新核对“同桌且时间重叠”，联系方式只在对方那次选 Connect later: Yes 时返回）；`get_my_contact` / `set_my_contact`（清空即删除）。
  - 迁移 `20261203000200_profile_avatars.sql`：`profiles.avatar_path`；公开读取的 `avatars` 桶（256 KB、只收 image/jpeg）；storage.objects 策略只允许上传/查看/删除自己的文件，未使用文件上限 3（`private.stray_avatar_count`，为此给 authenticated 开了 private schema 的 usage）；`set_avatar` 只接受自己上传的文件并返回旧文件名供前端删除；`get_my_state`、`public_members`、companions、名片都带 `avatar_path`。
  - 前端：`src/AvatarEditor.tsx`（取景：拖动、双指、滚轮、滑杆、方向键）、`src/lib/avatar.ts`、`PixelAvatar` 支持照片（加载失败回退首字母）；账户卡片可点头像修改，新增 Contact details；Study log 人名按钮与名片弹窗（Esc 先关名片）。
  - 测试：单测 37/37；test:db 20/20（新增同伴/联系方式隐私、头像权限）；Playwright：联系方式、名片、取景后保存的图片像素与取景一致、别人在桌子详情看到照片、删除后回到首字母；e2e 和全页面裁切检查（iPhone 18 Pro / SE / iPad 横屏）均 0 错误。
  - 已上线（用户回复“上线”授权）：云端经 MCP 执行两个迁移，版本号对齐为 20261203000100 / 20261203000200；`avatars` 桶与 3 条策略就位，authenticated 不能直接读 contact_cards。推送 8b48654，Vercel 生产 READY。线上用演示账号 mia_s / jack_d 验证：上传头像、Jack 在桌子详情看到 Mia 的照片、学习记录正常加载、删除头像；之后线上 avatars 桶 0 个文件、0 个头像，演示座位未动，未注册测试账号。
- 2026-12-07 AI 与代码来源标注（课程提交要求）：新增 `ATTRIBUTIONS.md`（AI 工具、每个文件的来源、素材与字体许可、第三方库）；README 和 hello-world/README 新增 “AI use and attributions”；82 个源文件开头加了一行 `Attribution:` 注释（只加注释，不改代码）。检查：typecheck 通过，单测 37/37，test:db 20/20，主应用和 hello-world 构建通过。
- 2026-12-07 署名更新：队友 Wenqing Zhao（csmasteruu）的 uu-dev 提交写明用 Claude Code 完成；地图为 ChatGPT 依 Penn Libraries 官方平面图生成（附链接）；加入团队成员、项目简介链接；各文件开头署名已按此重新生成。
