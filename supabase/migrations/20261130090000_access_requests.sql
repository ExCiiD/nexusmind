-- Beta access requests from the showcase site (user decision 29/11 in docs/DECISIONS.md, finding S-2 of
-- docs/audits/ui-review-site-web-29-11/REVUE_UIUX_SITE_WEB.md): the form replaces the mailto to a personal mailbox.
--
-- Who writes: only the site Worker (site/accessHandler.ts), through public.submit_access_request() with the
-- PUBLISHABLE key plus a form token kept as a Worker secret (Cyber M1, 29/11: no service_role key in the site
-- Worker). The function compares sha256(token) with private.access_form_secret, so a leaked token only lets
-- someone send access requests, still bound by every guard below. The Worker checks the form, drops the honeypot
-- and sends an HMAC of the caller's IP (the /64 for IPv6), never the IP itself.
-- Who reads: only the service role (Supabase dashboard, the Discord bot that posts each new request once).
-- anon and authenticated get nothing on the table: RLS on, no policy, every privilege revoked.
--
-- Abuse guards here, even if the Worker is bypassed:
--   - CHECK constraints on every field (lengths, Riot ID shape, region, role, contact kind)
--   - the trigger refuses a 4th request from the same IP hash within 1 hour, a 6th within 24 hours,
--     the same Riot ID twice within 24 hours, and more than 300 requests in 24 hours in total.
--     It takes a transaction advisory lock first, so concurrent inserts cannot slip past the counters (Cyber L3).
-- Retention: the IP hash is cleared after 2 days (it only serves the rate limit), every request is deleted
-- 180 days after it was sent (daily pg_cron job, run as postgres), once the bot has deleted its Discord post
-- (from day 175, hard stop at day 200). All stated in the privacy policy.
-- Size: one row is under 2 KB, 300 a day at most is 0.6 MB a day, deleted after 180 days, about 100 MB at the very
-- worst against the 8 GB of the Pro plan. Real traffic is a few rows a week.
--
-- After applying, store the token's sha256 once (SQL editor). The token itself only goes to the Worker secret
-- ACCESS_FORM_TOKEN, the hash is computed on the user's PC (docs/prod/FORMULAIRE_ACCES.md)
--   insert into private.access_form_secret (id, token_sha256) values (true, '<64 hex characters>')
--   on conflict (id) do update set token_sha256 = excluded.token_sha256
-- Until then every call is refused.
--
-- Re-runnable. No semicolon inside a comment. Rollback: supabase/rollback/20261130090000_rollback.sql

create table if not exists public.access_requests (
  id            uuid primary key default gen_random_uuid(),
  riot_id       text not null check (riot_id ~ '^[^#]{3,16}#[^#[:space:]]{2,5}$'),
  region        text not null check (region in ('euw', 'eune', 'na', 'kr', 'br', 'lan', 'las', 'oce', 'tr', 'ru', 'jp', 'me', 'sea', 'tw', 'vn')),
  main_role     text not null check (main_role in ('top', 'jungle', 'mid', 'adc', 'support', 'fill')),
  contact_kind  text not null check (contact_kind in ('discord', 'email')),
  contact       text not null check (
                  (contact_kind = 'discord' and contact ~ '^[A-Za-z0-9_.]{2,32}(#[0-9]{4})?$')
               or (contact_kind = 'email' and length(contact) <= 254 and contact ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')
                ),
  message       text check (message is null or length(message) between 1 and 1000),
  lang          text not null check (lang in ('fr', 'en')),
  consent_at    timestamptz not null,
  ip_hash       text check (ip_hash is null or ip_hash ~ '^[0-9a-f]{64}$'),
  status        text not null default 'new' check (status in ('new', 'invited', 'declined', 'spam')),
  notified_at   timestamptz,
  -- The bot's Discord post for this request, so the bot deletes it itself before the row goes (Chief, 29/11).
  discord_message_id text check (discord_message_id is null or discord_message_id ~ '^[0-9]{15,22}$'),
  created_at    timestamptz not null default now()
);
create index if not exists access_requests_created_idx on public.access_requests (created_at desc);
create index if not exists access_requests_ip_idx on public.access_requests (ip_hash, created_at desc) where ip_hash is not null;
create index if not exists access_requests_pending_idx on public.access_requests (created_at) where notified_at is null;
create index if not exists access_requests_posted_idx on public.access_requests (created_at) where discord_message_id is not null;

alter table public.access_requests enable row level security;
revoke all on table public.access_requests from public, anon, authenticated;
grant select, insert, update, delete on table public.access_requests to service_role;

-- One row at most: the sha256 (hex) of the Worker's form token.
create table if not exists private.access_form_secret (
  id            boolean primary key default true check (id),
  token_sha256  text not null check (token_sha256 ~ '^[0-9a-f]{64}$')
);
revoke all on table private.access_form_secret from public, anon, authenticated, service_role;

create or replace function private.access_requests_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- One insert at a time, so the counters below cannot be raced (traffic is a few rows a week).
  perform pg_advisory_xact_lock(hashtext('public.access_requests'));
  -- Server-side values, whatever the caller sent.
  new.status := 'new';
  new.notified_at := null;
  new.discord_message_id := null;
  new.created_at := now();
  if new.ip_hash is not null then
    if (select count(*) from public.access_requests
        where ip_hash = new.ip_hash and created_at > now() - interval '1 hour') >= 3
    or (select count(*) from public.access_requests
        where ip_hash = new.ip_hash and created_at > now() - interval '24 hours') >= 5 then
      raise exception 'access_rate_limit' using errcode = 'P0001';
    end if;
  end if;
  if exists (select 1 from public.access_requests
             where lower(riot_id) = lower(new.riot_id) and created_at > now() - interval '24 hours') then
    raise exception 'access_duplicate' using errcode = 'P0001';
  end if;
  if (select count(*) from public.access_requests where created_at > now() - interval '24 hours') >= 300 then
    raise exception 'access_rate_limit' using errcode = 'P0001';
  end if;
  return new;
end
$$;
revoke all on function private.access_requests_guard() from public, anon, authenticated;

drop trigger if exists access_requests_guard on public.access_requests;
create trigger access_requests_guard before insert on public.access_requests
  for each row execute function private.access_requests_guard();

-- The only way in for the site. Returns nothing, raises access_forbidden on a wrong or missing token, and the
-- trigger's access_rate_limit / access_duplicate, or a check violation on a bad field.
create or replace function public.submit_access_request(
  p_token text,
  p_riot_id text,
  p_region text,
  p_main_role text,
  p_contact_kind text,
  p_contact text,
  p_message text,
  p_lang text,
  p_ip_hash text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  expected text;
begin
  select token_sha256 into expected from private.access_form_secret where id;
  if expected is null or p_token is null or length(p_token) < 32
     or encode(sha256(convert_to(p_token, 'UTF8')), 'hex') <> expected then
    raise exception 'access_forbidden' using errcode = 'P0001';
  end if;
  insert into public.access_requests (riot_id, region, main_role, contact_kind, contact, message, lang, consent_at, ip_hash)
  values (p_riot_id, p_region, p_main_role, p_contact_kind, p_contact, nullif(p_message, ''), p_lang, now(), p_ip_hash);
end
$$;
revoke all on function public.submit_access_request(text, text, text, text, text, text, text, text, text) from public, authenticated;
grant execute on function public.submit_access_request(text, text, text, text, text, text, text, text, text) to anon;

-- Retention, run daily by pg_cron (as postgres). Returns the number of rows deleted.
create or replace function private.purge_access_requests()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  n bigint;
begin
  update public.access_requests set ip_hash = null
  where ip_hash is not null and created_at < now() - interval '2 days';
  -- The bot deletes its Discord post from day 175 and clears discord_message_id. A row whose post is still there
  -- waits for it, up to day 200 (Discord unreachable for weeks), so the post never outlives its row unnoticed.
  delete from public.access_requests
  where created_at < now() - interval '180 days'
    and (discord_message_id is null or created_at < now() - interval '200 days');
  get diagnostics n = row_count;
  return n;
end
$$;
revoke all on function private.purge_access_requests() from public, anon, authenticated, service_role;

select cron.unschedule('access-requests-purge') where exists (select 1 from cron.job where jobname = 'access-requests-purge');
select cron.schedule('access-requests-purge', '40 3 * * *', 'select private.purge_access_requests()');
