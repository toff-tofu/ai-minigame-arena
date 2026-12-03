create schema skirry;
revoke all on schema skirry from public, anon, authenticated;

create role skirry_app nologin;
grant usage on schema skirry to skirry_app;

create table skirry.records (
  kind text not null check (kind in ('profile', 'username', 'hall', 'meta', 'progress')),
  id text not null,
  body text not null,
  version bigint not null default 1,
  primary key (kind, id)
);

revoke all on table skirry.records from public, anon, authenticated;
alter table skirry.records enable row level security;

grant select, insert, update on skirry.records to skirry_app;
create policy server_access on skirry.records to skirry_app
  using (true) with check (true);
