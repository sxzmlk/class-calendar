-- ============================================================================
-- 班级事务日历 · Supabase PostgreSQL 后端架构（含严格 RLS + 服务端密码鉴权）
-- 使用方法：
--   1. 打开 Supabase 控制台 → SQL Editor → New query
--   2. 将下方 'admin123456' 改为你自己的管理员密码（登录后台后也可随时在线修改）
--   3. 粘贴全文并点击 Run 执行一次即可完成初始化
-- ============================================================================

create extension if not exists pgcrypto with schema extensions;

-- 1. 日历元信息表（单行 id = 1，同学只读）
create table if not exists public.calendar_meta (
  id integer primary key check (id = 1),
  title text not null default '班级事务日历',
  subtitle text not null default '通知截止日期与提交途径汇总',
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

insert into public.calendar_meta (id, title, subtitle)
values (1, '班级事务日历', '通知截止日期与提交途径汇总')
on conflict (id) do nothing;

-- 2. 事务条目表（同学只读，禁止未鉴权直写）
create table if not exists public.calendar_events (
  id text primary key,
  title text not null,
  course text,
  category text not null default 'other'
    check (category in ('homework', 'exam', 'admin', 'activity', 'other')),
  deadline_date text not null default '',
  deadline_time text,
  start_date text,
  start_time text,
  channel text not null default '见通知原文',
  url text,
  target text,
  naming_format text,
  requirements jsonb not null default '[]'::jsonb,
  priority text not null default 'normal'
    check (priority in ('high', 'normal')),
  raw_notice text,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create index if not exists idx_calendar_events_deadline
  on public.calendar_events (deadline_date, deadline_time);

-- 3. 管理员密码哈希表（完全隔离，不暴露给 anon / authenticated）
create table if not exists public.calendar_admin_secrets (
  id integer primary key check (id = 1),
  password_hash text not null,
  updated_at timestamptz not null default now()
);

-- 修改下方初始管理员密码后再执行（建议至少 6 位，支持登录后在线修改）
insert into public.calendar_admin_secrets (id, password_hash)
values (1, extensions.crypt('admin123456', extensions.gen_salt('bf', 10)))
on conflict (id) do nothing;

-- 4. 管理员会话令牌表（只存 SHA-256 摘要，7 天过期，支持退出注销）
create table if not exists public.calendar_admin_sessions (
  token_hash text primary key,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 开启 Row Level Security（行级安全策略）
-- ============================================================================
alter table public.calendar_meta enable row level security;
alter table public.calendar_events enable row level security;
alter table public.calendar_admin_secrets enable row level security;
alter table public.calendar_admin_sessions enable row level security;

-- 撤销私密表的直接访问权限
revoke all on table public.calendar_admin_secrets from anon, authenticated;
revoke all on table public.calendar_admin_sessions from anon, authenticated;

-- 公开表仅授予 anon / authenticated 查询（SELECT）权限，拒绝直接增删改
revoke insert, update, delete on table public.calendar_meta from anon, authenticated;
revoke insert, update, delete on table public.calendar_events from anon, authenticated;
grant select on table public.calendar_meta to anon, authenticated;
grant select on table public.calendar_events to anon, authenticated;

drop policy if exists "public_read_calendar_meta" on public.calendar_meta;
create policy "public_read_calendar_meta"
  on public.calendar_meta
  for select
  to anon, authenticated
  using (true);

drop policy if exists "public_read_calendar_events" on public.calendar_events;
create policy "public_read_calendar_events"
  on public.calendar_events
  for select
  to anon, authenticated
  using (true);

-- ============================================================================
-- 内部会话校验函数
-- ============================================================================
create or replace function public._assert_admin_session(p_token text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_hash text;
  v_valid boolean;
begin
  if p_token is null or length(trim(p_token)) < 16 then
    raise exception 'ADMIN_UNAUTHORIZED: 管理员会话无效，请重新登录';
  end if;

  v_hash := encode(extensions.digest(convert_to(p_token, 'utf8'), 'sha256'), 'hex');

  select exists(
    select 1
    from public.calendar_admin_sessions
    where token_hash = v_hash
      and expires_at > now()
  ) into v_valid;

  if not v_valid then
    raise exception 'ADMIN_UNAUTHORIZED: 管理员会话已过期，请重新登录';
  end if;
end;
$$;

revoke all on function public._assert_admin_session(text) from public, anon, authenticated;

-- ============================================================================
-- 管理员鉴权与写入 RPC 接口（全部由数据库服务端校验后执行）
-- ============================================================================

-- 1) 管理员密码登录 -> 返回 7 天有效会话令牌
create or replace function public.admin_login(p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_stored_hash text;
  v_token text;
  v_token_hash text;
  v_expires timestamptz;
begin
  select password_hash into v_stored_hash
  from public.calendar_admin_secrets
  where id = 1;

  if v_stored_hash is null or p_password is null
     or extensions.crypt(p_password, v_stored_hash) <> v_stored_hash then
    return jsonb_build_object('ok', false, 'error', '密码错误，请重新输入');
  end if;

  delete from public.calendar_admin_sessions where expires_at <= now();

  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  v_token_hash := encode(extensions.digest(convert_to(v_token, 'utf8'), 'sha256'), 'hex');
  v_expires := now() + interval '7 days';

  insert into public.calendar_admin_sessions (token_hash, expires_at)
  values (v_token_hash, v_expires);

  return jsonb_build_object(
    'ok', true,
    'token', v_token,
    'expiresAt', (extract(epoch from v_expires) * 1000)::bigint
  );
end;
$$;

-- 2) 检查现有会话是否有效
create or replace function public.admin_check_session(p_token text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_hash text;
begin
  if p_token is null or length(trim(p_token)) < 16 then
    return false;
  end if;
  v_hash := encode(extensions.digest(convert_to(p_token, 'utf8'), 'sha256'), 'hex');
  return exists(
    select 1
    from public.calendar_admin_sessions
    where token_hash = v_hash
      and expires_at > now()
  );
end;
$$;

-- 3) 退出登录（吊销当前会话令牌）
create or replace function public.admin_logout(p_token text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_hash text;
begin
  if p_token is null or length(trim(p_token)) < 16 then
    return;
  end if;
  v_hash := encode(extensions.digest(convert_to(p_token, 'utf8'), 'sha256'), 'hex');
  delete from public.calendar_admin_sessions where token_hash = v_hash;
end;
$$;

-- 4) 修改管理员密码（需验证旧密码 + 有效会话，并清空其他历史会话）
create or replace function public.admin_change_password(
  p_token text,
  p_old_password text,
  p_new_password text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_stored_hash text;
  v_current_hash text;
begin
  perform public._assert_admin_session(p_token);

  if p_new_password is null or length(trim(p_new_password)) < 6 then
    return jsonb_build_object('ok', false, 'error', '新密码长度至少为 6 位');
  end if;

  select password_hash into v_stored_hash
  from public.calendar_admin_secrets
  where id = 1;

  if extensions.crypt(p_old_password, v_stored_hash) <> v_stored_hash then
    return jsonb_build_object('ok', false, 'error', '原密码不正确');
  end if;

  update public.calendar_admin_secrets
  set password_hash = extensions.crypt(p_new_password, extensions.gen_salt('bf', 10)),
      updated_at = now()
  where id = 1;

  v_current_hash := encode(extensions.digest(convert_to(p_token, 'utf8'), 'sha256'), 'hex');
  delete from public.calendar_admin_sessions where token_hash <> v_current_hash;

  return jsonb_build_object('ok', true);
end;
$$;

-- 5) 新增或更新单条/多条事务
create or replace function public.admin_upsert_events(p_token text, p_events jsonb)
returns bigint
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_item jsonb;
  v_now bigint := (extract(epoch from now()) * 1000)::bigint;
begin
  perform public._assert_admin_session(p_token);

  if p_events is null or jsonb_typeof(p_events) <> 'array' then
    raise exception 'INVALID_PAYLOAD: p_events must be a JSON array';
  end if;

  for v_item in select * from jsonb_array_elements(p_events)
  loop
    insert into public.calendar_events (
      id, title, course, category,
      deadline_date, deadline_time, start_date, start_time,
      channel, url, target, naming_format, requirements,
      priority, raw_notice, created_at, updated_at
    )
    values (
      coalesce(nullif(v_item->>'id', ''), encode(extensions.gen_random_bytes(4), 'hex')),
      coalesce(nullif(v_item->>'title', ''), '未命名事务'),
      nullif(v_item->>'course', ''),
      case when (v_item->>'category') in ('homework','exam','admin','activity','other')
           then v_item->>'category' else 'other' end,
      coalesce(v_item->>'deadlineDate', ''),
      nullif(v_item->>'deadlineTime', ''),
      nullif(v_item->>'startDate', ''),
      nullif(v_item->>'startTime', ''),
      coalesce(nullif(v_item->'submission'->>'channel', ''), '见通知原文'),
      nullif(v_item->'submission'->>'url', ''),
      nullif(v_item->'submission'->>'target', ''),
      nullif(v_item->>'namingFormat', ''),
      case when jsonb_typeof(v_item->'requirements') = 'array'
           then v_item->'requirements' else '[]'::jsonb end,
      case when (v_item->>'priority') = 'high' then 'high' else 'normal' end,
      nullif(v_item->>'rawNotice', ''),
      coalesce((v_item->>'createdAt')::bigint, v_now),
      v_now
    )
    on conflict (id) do update set
      title = excluded.title,
      course = excluded.course,
      category = excluded.category,
      deadline_date = excluded.deadline_date,
      deadline_time = excluded.deadline_time,
      start_date = excluded.start_date,
      start_time = excluded.start_time,
      channel = excluded.channel,
      url = excluded.url,
      target = excluded.target,
      naming_format = excluded.naming_format,
      requirements = excluded.requirements,
      priority = excluded.priority,
      raw_notice = excluded.raw_notice,
      updated_at = v_now;
  end loop;

  update public.calendar_meta set updated_at = v_now where id = 1;
  return v_now;
end;
$$;

-- 6) 删除单条事务
create or replace function public.admin_delete_event(p_token text, p_event_id text)
returns bigint
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_now bigint := (extract(epoch from now()) * 1000)::bigint;
begin
  perform public._assert_admin_session(p_token);
  delete from public.calendar_events where id = p_event_id;
  update public.calendar_meta set updated_at = v_now where id = 1;
  return v_now;
end;
$$;

-- 7) 清空全部事务
create or replace function public.admin_clear_events(p_token text)
returns bigint
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_now bigint := (extract(epoch from now()) * 1000)::bigint;
begin
  perform public._assert_admin_session(p_token);
  delete from public.calendar_events;
  update public.calendar_meta set updated_at = v_now where id = 1;
  return v_now;
end;
$$;

-- 8) 更新日历标题与副标题
create or replace function public.admin_update_meta(p_token text, p_title text, p_subtitle text)
returns bigint
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_now bigint := (extract(epoch from now()) * 1000)::bigint;
begin
  perform public._assert_admin_session(p_token);
  insert into public.calendar_meta (id, title, subtitle, updated_at)
  values (1, coalesce(nullif(trim(p_title), ''), '班级事务日历'), coalesce(trim(p_subtitle), ''), v_now)
  on conflict (id) do update set
    title = excluded.title,
    subtitle = excluded.subtitle,
    updated_at = v_now;
  return v_now;
end;
$$;

-- 9) 整库导入替换（用于 JSON 备份恢复或将本地数据一键迁移到云端）
create or replace function public.admin_replace_all(
  p_token text,
  p_title text,
  p_subtitle text,
  p_events jsonb
)
returns bigint
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_now bigint;
begin
  perform public._assert_admin_session(p_token);
  delete from public.calendar_events;
  perform public.admin_update_meta(p_token, p_title, p_subtitle);
  v_now := public.admin_upsert_events(p_token, coalesce(p_events, '[]'::jsonb));
  return v_now;
end;
$$;

-- 授予公开 RPC 调用权限（写操作均已在函数体内部强制校验会话令牌）
grant execute on function public.admin_login(text) to anon, authenticated;
grant execute on function public.admin_check_session(text) to anon, authenticated;
grant execute on function public.admin_logout(text) to anon, authenticated;
grant execute on function public.admin_change_password(text, text, text) to anon, authenticated;
grant execute on function public.admin_upsert_events(text, jsonb) to anon, authenticated;
grant execute on function public.admin_delete_event(text, text) to anon, authenticated;
grant execute on function public.admin_clear_events(text) to anon, authenticated;
grant execute on function public.admin_update_meta(text, text, text) to anon, authenticated;
grant execute on function public.admin_replace_all(text, text, text, jsonb) to anon, authenticated;
