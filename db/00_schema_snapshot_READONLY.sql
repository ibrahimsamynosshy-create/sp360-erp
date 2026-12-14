-- =====================================================================
-- SP360 — schema snapshot (READ-ONLY)                        v5 issue 12
--
-- Purpose: recover the real database definition so it can be version-
-- controlled in this repo (tables, columns, keys, indexes, views,
-- functions, triggers, RLS policies, grants, sequences, storage policies).
--
-- Safety: this script only SELECTs from the system catalogs. It does not
-- read business rows, change data, or change settings.
--
-- How to run: Supabase Dashboard → SQL Editor → paste → Run.
-- Copy the single JSON cell it returns into db/schema_snapshot.json
-- (or send it back for the migration baseline to be generated from it).
-- =====================================================================
with
tbl as (
  select c.oid, n.nspname as schema, c.relname as name, c.relkind, c.relrowsecurity as rls, c.relforcerowsecurity as rls_forced
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname in ('public','storage') and c.relkind in ('r','p','v','m','S')
    and not (n.nspname='storage' and c.relkind<>'r')
),
cols as (
  select a.attrelid as oid, json_agg(json_build_object(
           'name',a.attname,'type',format_type(a.atttypid,a.atttypmod),'not_null',a.attnotnull,
           'default',pg_get_expr(d.adbin,d.adrelid),'generated',nullif(a.attgenerated,''),'identity',nullif(a.attidentity,''))
         order by a.attnum) as columns
  from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
  where a.attnum>0 and not a.attisdropped and a.attrelid in (select oid from tbl)
  group by a.attrelid
),
cons as (
  select conrelid as oid, json_agg(json_build_object('name',conname,'type',contype,'def',pg_get_constraintdef(oid)) order by conname) as constraints
  from pg_constraint where conrelid in (select oid from tbl) group by conrelid
),
idx as (
  select i.indrelid as oid, json_agg(pg_get_indexdef(i.indexrelid) order by 1) as indexes
  from pg_index i where i.indrelid in (select oid from tbl) group by i.indrelid
),
pol as (
  select p.polrelid as oid, json_agg(json_build_object('name',p.polname,'cmd',p.polcmd,'permissive',p.polpermissive,
           'roles',(select array_agg(rolname) from pg_roles where oid=any(p.polroles)),
           'using',pg_get_expr(p.polqual,p.polrelid),'check',pg_get_expr(p.polwithcheck,p.polrelid)) order by p.polname) as policies
  from pg_policy p where p.polrelid in (select oid from tbl) group by p.polrelid
),
trg as (
  select t.tgrelid as oid, json_agg(pg_get_triggerdef(t.oid) order by t.tgname) as triggers
  from pg_trigger t where not t.tgisinternal and t.tgrelid in (select oid from tbl) group by t.tgrelid
),
grants as (
  select table_schema||'.'||table_name as rel, json_agg(json_build_object('grantee',grantee,'privilege',privilege_type) order by grantee,privilege_type) as grants
  from information_schema.role_table_grants
  where table_schema='public' and grantee in ('anon','authenticated','service_role','public')
  group by 1
),
fns as (
  select json_agg(json_build_object('schema',n.nspname,'name',p.proname,'args',pg_get_function_identity_arguments(p.oid),
           'security_definer',p.prosecdef,'volatility',p.provolatile,'config',p.proconfig,
           'execute_grants',(select json_agg(distinct grantee) from information_schema.routine_privileges rp
                             where rp.specific_schema=n.nspname and rp.routine_name=p.proname and rp.privilege_type='EXECUTE'),
           'definition',pg_get_functiondef(p.oid)) order by p.proname) as functions
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.prokind in ('f','p')
    and not exists (select 1 from pg_depend d where d.objid=p.oid and d.deptype='e')   -- skip extension-owned functions
)
select json_build_object(
  'captured_at', now(),
  'server_version', current_setting('server_version'),
  'extensions', (select json_agg(json_build_object('name',extname,'version',extversion) order by extname) from pg_extension),
  'relations', (select json_agg(json_build_object(
        'schema',t.schema,'name',t.name,'kind',t.relkind,'rls',t.rls,'rls_forced',t.rls_forced,
        'columns',c.columns,'constraints',k.constraints,'indexes',i.indexes,'policies',p.policies,'triggers',g.triggers,
        'view_definition',case when t.relkind in ('v','m') then pg_get_viewdef(t.oid,true) end,
        'grants',gr.grants) order by t.schema,t.name)
      from tbl t left join cols c on c.oid=t.oid left join cons k on k.oid=t.oid left join idx i on i.oid=t.oid
      left join pol p on p.oid=t.oid left join trg g on g.oid=t.oid left join grants gr on gr.rel=t.schema||'.'||t.name),
  'functions', (select functions from fns),
  'storage_buckets', (select json_agg(json_build_object('id',id,'public',public,'file_size_limit',file_size_limit,'allowed_mime_types',allowed_mime_types)) from storage.buckets)
) as sp360_schema_snapshot;
