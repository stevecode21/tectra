-- Ejecutar con psql -X -f server/bandeja.test.sql en un clúster temporal vacío.
-- Sustituye los objetos de plataforma solo mientras dure esta transacción.
\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create schema storage;
create table auth.users (id uuid primary key);
create table auth.sessions(id uuid primary key, user_id uuid references auth.users);
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
\ir ../supabase/migrations/20261212000100_bandeja.sql

do $$
declare
  t text;
  r text;
begin
  assert exists (select from storage.buckets
    where id = 'tectra' and public is false and file_size_limit = 10485760);
  foreach t in array array['tectra_cases', 'tectra_members', 'tectra_revisions'] loop
    assert (select relrowsecurity from pg_class where oid = t::regclass);
    foreach r in array array['anon', 'authenticated'] loop
      assert not has_table_privilege(r, t, 'select,insert,update,delete,truncate');
      assert not has_function_privilege(r, 'tectra_entity(uuid,uuid)', 'execute');
      assert not has_function_privilege(r, 'tectra_snapshot(text)', 'execute');
      assert not has_function_privilege(r, 'tectra_commit(uuid,text,integer,jsonb,jsonb)', 'execute');
    end loop;
  end loop;
  assert not has_table_privilege('service_role', 'tectra_cases', 'insert,update,delete,truncate');
end;
$$;

insert into auth.users values ('00000000-0000-4000-8000-000000000001'), ('00000000-0000-4000-8000-000000000002');
insert into auth.sessions select id,id from auth.users;
set local role service_role;
do $$
declare
  a uuid := '00000000-0000-4000-8000-000000000001';
  b uuid := '00000000-0000-4000-8000-000000000002';
  receipt jsonb := jsonb_build_object('id', gen_random_uuid(), 'created', '2026-01-01');
  bill jsonb := jsonb_build_object('id', gen_random_uuid(), 'created', '2026-01-02');
  other jsonb := jsonb_build_object('id', gen_random_uuid(), 'created', '2026-01-03');
  linked jsonb := receipt || jsonb_build_object('linkedTo', bill ->> 'id');
  updated jsonb := bill || jsonb_build_object('source', receipt ->> 'id');
  before_link jsonb;
begin
  insert into tectra_members values (a, 'infi'), (b, 'municipio');
  assert tectra_entity(a,a) = 'infi';
  assert tectra_entity(a,b) is null;
  assert tectra_snapshot('infi') = '{"revision":0, "rows":[]}'::jsonb;
  assert tectra_commit(a, 'infi', 0, receipt, null);
  assert not tectra_commit(a, 'infi', 0, bill, null);
  assert tectra_commit(a, 'infi', 1, bill, 'null'::jsonb);
  assert tectra_commit(b, 'municipio', 0, other, null);
  before_link := tectra_snapshot('infi');
  assert before_link = jsonb_build_object('revision', 2, 'rows', jsonb_build_array(bill, receipt));

  begin
    perform tectra_commit(b, 'infi', 2, updated, null);
    raise exception 'Se permitió actuar por otra entidad';
  exception when insufficient_privilege then null;
  end;
  begin
    perform tectra_commit(a, 'infi', 2, other, null);
    raise exception 'Se admitió un UUID ajeno';
  exception when insufficient_privilege then null;
  end;
  begin
    perform tectra_commit(a, 'infi', 2, updated, other);
    raise exception 'Se vinculó un expediente ajeno';
  exception when insufficient_privilege then null;
  end;
  assert tectra_snapshot('infi') = before_link;
  assert tectra_snapshot('municipio') = jsonb_build_object('revision', 1, 'rows', jsonb_build_array(other));
  assert tectra_commit(a, 'infi', 2, updated, linked);
  assert tectra_snapshot('infi') = jsonb_build_object('revision', 3, 'rows', jsonb_build_array(updated, linked));
  assert tectra_commit(a, 'infi', 3, updated || '{"reviewed":true}'::jsonb, null);
  assert tectra_snapshot('infi') #>> '{rows,0,reviewed}' = 'true';
  assert tectra_snapshot('dtsc') = '{"revision":0, "rows":[]}'::jsonb;
end;
$$;
rollback;
