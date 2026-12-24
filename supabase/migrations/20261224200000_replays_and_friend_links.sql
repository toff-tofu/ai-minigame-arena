-- Replays and friend links. The server creates this table itself at startup
-- when its database user is allowed to. Ids use the C collation so they sort by age.
create table if not exists skirry.extras (
  kind text not null check (kind in ('replay', 'link')),
  id text collate "C" not null,
  data text not null,
  primary key (kind, id)
);

revoke all on table skirry.extras from public, anon, authenticated;
alter table skirry.extras enable row level security;

grant select, insert, update, delete on skirry.extras to skirry_app;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'skirry' and tablename = 'extras' and policyname = 'server_access') then
    create policy server_access on skirry.extras to skirry_app using (true) with check (true);
  end if;
end;
$$;
