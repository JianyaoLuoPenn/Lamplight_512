# Lamplight HANDOFF

- 更新时间：2026-11-30（阶段 2：核心实现完成，本地全部自动检查通过；云端未配置、未部署、未提交）
- 项目路径：/Users/aaronluo/Project/Lamplight_512
- 分支：feature/multiplayer-pwa（从 main@da197fe 创建）
- 当前提交：da197fe —— **本分支没有任何新提交；全部工作只在本地工作区**（用户尚未授权 commit/push）。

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

## 3. 进行中 / 半完成

- 无代码半成品。以下仅在本地验证、未在云端或真机验证：Auth 邮件（需自定义 SMTP）、Web Push 真实送达、Vercel 部署。

## 4. 检查与测试结果（2026-11-30，本机）

通过：
- `pnpm test`：25/25。`pnpm typecheck`（app + SW）：通过。`node scripts/check-assets.mjs`：通过。`vite build`：通过（SW precache 16 项约 825 KiB；地图 PNG 运行时缓存）。
- `pnpm test:db`（本地 Supabase CLI 2.90.0）：16/16。覆盖验收项 2、3、4、5、6、7、8、10（服务端部分）、11、12（去重/结束后停止）；另含 12 人×5 轮抢最后一座、并发创建、交叉换桌无死锁。过期与“已学 N 小时”通过 service role 改时间戳模拟。
- Playwright E2E（iPhone 13 视口，两个独立账号，本地栈，真实邮件验证码经 Mailpit）：注册→昵称→偏好→拉绳→创建（3:00）→B 看到 A 个人灯与“On the way”及两条提示→加入→匹配动画→到达→刷新恢复计时→同账号第二设备恢复学习页→B 断网结束显示“Waiting to sync”→联网自动同步→A 变 “Studying Solo”→学习记录；页面错误 0。
- iPhone SE 视觉检查：五人六座桌详情可滚动、不溢出、5 盏独立灯；第 2 步箭头不再被遮挡。
- Edge Function 本地：错误密钥 403；正确密钥运行；到期提醒被领取、加密并尝试发送、网络失败记为可重试、不重复；pg_cron→pg_net→函数整条链本地跑通（使用本地 Vault 测试值）。

未验证（必须如实说明）：
- 真实 iPhone：安装到主屏、锁屏推送接收、通知点击恢复、锁屏后计时、真实触控手势 —— **未做**。
- 推送服务真实送达（APNs/FCM）—— 未做（本地只能验证到发送尝试）。
- 云端 Supabase、SMTP、Vercel —— 未配置、未部署。
- 两台真实手机跨设备同步 —— 仅用两个浏览器上下文模拟。

## 5. 剩余任务（优先级）

1. 【需用户授权】提交并推送 feature/multiplayer-pwa（只 `git add` 本次文件，见 §8，不要加 zip/fisher/fonts）。
2. 【需用户授权】对云端项目 “LampLight”（ref pcfpxslaatbfurtwbgoi，2026-11-30 创建，状态 ACTIVE_HEALTHY）执行 `supabase link` + `supabase db push`。先确认该项目为空/可用。
3. 配置自定义 SMTP、邮件模板（README §3–4）。
4. VAPID 密钥、函数部署、Vault 两个密钥（README §5）。
5. Vercel 导入、设置 3 个 VITE_ 变量、部署；Supabase Auth URL 配置。
6. 按 README §7 用两台真实 iPhone 验收，尤其推送。
7. 可选改进：小屏 100% 缩放时标记重叠（原版已有）；`expire_stale_reservations` 的 effective_count 子查询在大规模时可优化。

下一步先做：问用户是否授权 commit/push 与云端迁移。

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
- 云端 Supabase 项目 “LampLight”（pcfpxslaatbfurtwbgoi）：**未连接、未执行任何迁移**；Edge Functions/Cron/SMTP/Push/Vault **均未配置**。
- Vercel：**未部署**。GitHub：**未推送**。

## 10. 需要用户完成的配置（只列名称与位置）

- Vercel → Project → Settings → Environment Variables：`VITE_SUPABASE_URL`、`VITE_SUPABASE_PUBLISHABLE_KEY`、`VITE_VAPID_PUBLIC_KEY`（修改后需重新部署）。
- Supabase → Edge Functions → Secrets：`CRON_SECRET`、`VAPID_PUBLIC_KEY`、`VAPID_PRIVATE_KEY`、`VAPID_SUBJECT`。
- Supabase → Vault（SQL）：`lamplight_functions_url`、`lamplight_cron_secret`。
- Supabase → Authentication → Emails → SMTP Settings（自定义 SMTP）；Email Templates（Magic Link、Confirm signup 含 `{{ .Token }}`）；URL Configuration（Site URL、Redirect URLs）；Rate Limits（邮件/小时）。
- Supabase → Database → Extensions：pg_cron、pg_net（若迁移无法自动创建）。

## 11. 下一位助手接手指令

读 docs/REQUIREMENTS.md 与本文件，`git status` 确认在 feature/multiplayer-pwa 且工作区与 §8 一致。运行 `supabase start`、`pnpm test`、`pnpm typecheck`、`pnpm test:db` 确认基线（应为 25/25、通过、16/16）。不要提交 zip/fisher/fonts 的 LFS 差异；不要对云端执行迁移、推送或部署，除非用户已明确授权。下一步见 §5。
