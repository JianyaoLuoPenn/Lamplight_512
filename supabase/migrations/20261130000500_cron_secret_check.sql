-- Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
-- review and testing. See ATTRIBUTIONS.md.
-- Lets the hourly-reminders Edge Function verify the cron caller against the
-- secret stored in Vault, so the secret never has to be copied anywhere.
-- Create it once (it is generated inside the database and never displayed):
--   select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'lamplight_cron_secret');
create function public.check_cron_secret(p_secret text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_secret is not null and char_length(p_secret) >= 32 and exists (
    select 1 from vault.decrypted_secrets
     where name = 'lamplight_cron_secret' and decrypted_secret = p_secret);
$$;
revoke execute on function public.check_cron_secret(text) from public, anon, authenticated;
grant execute on function public.check_cron_secret(text) to service_role;
