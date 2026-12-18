-- Supabase > SQL Editor 에 이 내용을 붙여 넣고 Run 한다.
create table if not exists public.users (
  username     text primary key,
  salt         text not null,
  hash         text not null,
  fail_count   int  not null default 0,
  locked_until timestamptz,
  created_at   timestamptz not null default now()
);

create table if not exists public.history (
  id          uuid primary key default gen_random_uuid(),
  username    text not null references public.users(username) on delete cascade,
  at          timestamptz not null default now(),
  type        text not null default '',
  title       text not null default '',
  conditions  jsonb not null default '{}'::jsonb,
  oreum_ids   int[] not null default '{}',
  summary     text not null default ''
);
create index if not exists history_username_at on public.history (username, at desc);

-- 보안: 행 단위 보안(RLS)을 켜고 정책을 만들지 않는다.
-- → 브라우저에서 공개 키(anon)로는 이 표를 읽고 쓸 수 없다.
-- → 우리 서버 함수(api/)만 service_role 키로 접근한다.
alter table public.users   enable row level security;
alter table public.history enable row level security;
