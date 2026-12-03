-- تكنو شات: مخطط قاعدة البيانات الأساسي
-- نفّذ الملف كاملاً في Supabase > SQL Editor > New query > Run

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique,
  created_at timestamptz not null default now()
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.conversation_members (
  conversation_id uuid references public.conversations(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id),
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);

create index if not exists messages_conversation_created_idx
  on public.messages(conversation_id, created_at);

alter table public.profiles enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;

-- دوال مساعدة لتجنب تكرار سياسات RLS على جدول الأعضاء.
create or replace function public.is_conversation_member(cid uuid)
returns boolean language sql security definer stable
set search_path = public
as $$
  select exists (
    select 1 from public.conversation_members
    where conversation_id = cid and user_id = auth.uid()
  );
$$;

create or replace function public.is_conversation_creator(cid uuid)
returns boolean language sql security definer stable
set search_path = public
as $$
  select exists (
    select 1 from public.conversations
    where id = cid and created_by = auth.uid()
  );
$$;

revoke all on function public.is_conversation_member(uuid) from public;
revoke all on function public.is_conversation_creator(uuid) from public;
grant execute on function public.is_conversation_member(uuid) to authenticated;
grant execute on function public.is_conversation_creator(uuid) to authenticated;

drop policy if exists "profiles visible to signed in users" on public.profiles;
create policy "profiles visible to signed in users"
on public.profiles for select to authenticated using (true);

drop policy if exists "user updates own profile" on public.profiles;
create policy "user updates own profile"
on public.profiles for update to authenticated
using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "members read conversations" on public.conversations;
create policy "members read conversations"
on public.conversations for select to authenticated
using (public.is_conversation_member(id));

drop policy if exists "signed in users create conversations" on public.conversations;
create policy "signed in users create conversations"
on public.conversations for insert to authenticated
with check (created_by = auth.uid());

drop policy if exists "members read membership" on public.conversation_members;
create policy "members read membership"
on public.conversation_members for select to authenticated
using (public.is_conversation_member(conversation_id));

drop policy if exists "creator adds members" on public.conversation_members;
create policy "creator adds members"
on public.conversation_members for insert to authenticated
with check (public.is_conversation_creator(conversation_id));

drop policy if exists "members read messages" on public.messages;
create policy "members read messages"
on public.messages for select to authenticated
using (public.is_conversation_member(conversation_id));

drop policy if exists "members send messages as themselves" on public.messages;
create policy "members send messages as themselves"
on public.messages for insert to authenticated
with check (
  sender_id = auth.uid()
  and public.is_conversation_member(conversation_id)
);

-- إنشاء ملف شخصي تلقائياً بعد تسجيل حساب جديد.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

-- فعّل Realtime لجدول public.messages من Database > Publications.
