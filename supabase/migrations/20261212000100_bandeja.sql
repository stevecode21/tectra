-- Una revisión por entidad protege tanto los saldos como la detección de
-- duplicados, que dependen del conjunto de expedientes de esa entidad.
create table public.tectra_revisions (
  entity text primary key check (entity in ('infi', 'municipio', 'dtsc')),
  revision integer not null default 0 check (revision >= 0)
);
insert into public.tectra_revisions (entity) values ('infi'), ('municipio'), ('dtsc');

create table public.tectra_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  entity text not null references public.tectra_revisions (entity)
);

create table public.tectra_cases (
  id uuid primary key,
  entity text not null references public.tectra_revisions (entity),
  data jsonb not null check (jsonb_typeof(data) = 'object' and data ? 'id'
    and (data ->> 'id') is not distinct from id::text)
);
create index tectra_cases_entity on public.tectra_cases (entity);

alter table public.tectra_members enable row level security;
alter table public.tectra_cases enable row level security;
alter table public.tectra_revisions enable row level security;
revoke all on public.tectra_members, public.tectra_cases, public.tectra_revisions
  from public, anon, authenticated, service_role;
grant select, insert on public.tectra_members to service_role;

-- Una sola consulta devuelve una versión coherente incluso si otro
-- funcionario registra una factura mientras se lee la bandeja.
create function public.tectra_snapshot(p_entity text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('revision', v.revision, 'rows', coalesce((
    select jsonb_agg(c.data order by c.data ->> 'created' desc nulls last, c.id)
    from public.tectra_cases c where c.entity = v.entity
  ), '[]'::jsonb))
  from public.tectra_revisions v where v.entity = p_entity
$$;

create function public.tectra_commit(
  p_user uuid, p_entity text, p_revision integer, p_row jsonb, p_source jsonb
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  target_id uuid := (p_row ->> 'id')::uuid;
begin
  -- La función Edge identifica al usuario con Auth. Volvemos a comprobar
  -- su entidad y fijamos esa membresía hasta que se confirme la escritura.
  perform 1 from public.tectra_members
    where user_id = p_user and entity = p_entity for share;
  if not found then
    raise insufficient_privilege using message = 'Sin acceso a esta bandeja.';
  end if;

  update public.tectra_revisions set revision = revision + 1
    where entity = p_entity and revision = p_revision;
  if not found then return false; end if;

  -- Un UUID ya registrado jamás se traslada entre entidades. Si falta
  -- cualquiera de las dos filas al vincularlas se revierte también la revisión.
  if p_source is null or p_source = 'null'::jsonb then
    insert into public.tectra_cases as c (id, entity, data)
      values (target_id, p_entity, p_row)
      on conflict (id) do update set data = excluded.data where c.entity = p_entity;
  else
    update public.tectra_cases set data = p_row
      where id = target_id and entity = p_entity;
    if not found then
      raise insufficient_privilege using message = 'Expediente no disponible.';
    end if;
    update public.tectra_cases set data = p_source
      where id = (p_source ->> 'id')::uuid and id <> target_id and entity = p_entity;
  end if;
  if not found then
    raise insufficient_privilege using message = 'Expediente no disponible.';
  end if;
  return true;
end;
$$;

revoke all on function public.tectra_snapshot(text),
  public.tectra_commit(uuid, text, integer, jsonb, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.tectra_snapshot(text),
  public.tectra_commit(uuid, text, integer, jsonb, jsonb) to service_role;

insert into storage.buckets (id, name, public, file_size_limit)
  values ('tectra', 'tectra', false, 10485760);

-- Auth verifica el JWT. Este segundo control revoca el acceso de inmediato
-- al cerrar sesión, incluso si el JWT todavía no ha caducado.
create function public.tectra_entity(p_user uuid, p_session uuid)
returns text language sql stable security definer set search_path = '' as $$
  select m.entity from public.tectra_members m
    join auth.sessions s on s.user_id = m.user_id
    where m.user_id = p_user and s.id = p_session
$$;
revoke all on function public.tectra_entity(uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function public.tectra_entity(uuid,uuid) to service_role;
