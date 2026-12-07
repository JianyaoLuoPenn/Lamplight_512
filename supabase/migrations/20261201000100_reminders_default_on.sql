-- Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
-- review and testing. See ATTRIBUTIONS.md.
-- 2026-12-01 user decision: hourly reminders are on by default for new accounts.
-- Existing profiles keep whatever they chose. Lock-screen push still needs the user
-- to tap and allow notifications on each device (iOS requirement).
alter table public.profiles alter column reminders_enabled set default true;
