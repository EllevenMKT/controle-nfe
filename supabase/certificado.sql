-- Certificado A1 guardado no Vault (criptografado). Só o servidor (service_role) lê ou grava.
create or replace function public.cert_salvar(dados text, info jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  select id into sid from vault.secrets where name = 'certificado_a1';
  if sid is null then perform vault.create_secret(dados, 'certificado_a1', info::text);
  else perform vault.update_secret(sid, dados, 'certificado_a1', info::text); end if;
end; $$;
create or replace function public.cert_obter()
returns table(dados text, info jsonb) language sql security definer set search_path = '' as $$
  select decrypted_secret, description::jsonb from vault.decrypted_secrets where name = 'certificado_a1' limit 1; $$;
create or replace function public.cert_info()
returns jsonb language sql security definer set search_path = '' as $$
  select description::jsonb from vault.secrets where name = 'certificado_a1' limit 1; $$;
create or replace function public.cert_remover()
returns void language sql security definer set search_path = '' as $$
  delete from vault.secrets where name = 'certificado_a1'; $$;
revoke all on function public.cert_salvar(text, jsonb), public.cert_obter(), public.cert_info(), public.cert_remover() from public, anon, authenticated;
grant execute on function public.cert_salvar(text, jsonb), public.cert_obter(), public.cert_info(), public.cert_remover() to service_role;

-- Registro das consultas à SEFAZ (evita repetir consulta e respeita os limites)
create table if not exists public.consultas_sefaz (
  chave text primary key, cstat text, motivo text, dados jsonb,
  consultado_em timestamptz not null default now()
);
alter table public.consultas_sefaz enable row level security;
create policy "membros leem consultas" on public.consultas_sefaz
  for select to authenticated using ((select private.eh_membro()));
