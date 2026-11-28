-- Assinatura automatica (Kiwify): so empresa criada por compra tem linha em "assinaturas";
-- as demais sao isentas. O bloqueio passa por private.minha_org().

begin;

create table if not exists public.assinaturas (
  id                   uuid primary key default gen_random_uuid(),
  usuario              uuid not null unique references auth.users (id) on delete cascade,
  organization_id      uuid unique references public.organizations (id) on delete set null,
  nome                 text,
  plano                text not null,
  obras_limite         integer check (obras_limite is null or obras_limite > 0),
  status               text not null default 'ativa' check (status in ('ativa', 'atrasada', 'cancelada', 'reembolsada')),
  suspensa_pelo_dono   boolean not null default false,
  vence_em             date,
  kiwify_assinatura_id text,
  assinaturas_antigas  text[] not null default '{}',
  criado_em            timestamptz not null default now(),
  atualizado_em        timestamptz not null default now()
);

-- qual produto da Kiwify é qual plano (o dono cadastra na tela Clientes)
create table if not exists public.kiwify_produtos (
  produto_id   text primary key,
  plano        text not null,
  periodo      text not null check (periodo in ('mensal', 'semestral', 'anual')),
  obras_limite integer check (obras_limite is null or obras_limite > 0),
  criado_em    timestamptz not null default now()
);

-- todo aviso que chega, para conferir o que a Kiwify mandou e o que o sistema fez
create table if not exists public.kiwify_avisos (
  id          uuid primary key default gen_random_uuid(),
  recebido_em timestamptz not null default now(),
  valido      boolean not null,
  evento      text,
  pedido_id   text,
  produto_id  text,
  email       text,
  resultado   text,
  erro        text,
  conteudo    jsonb
);
-- o mesmo aviso repetido pela Kiwify não libera nem renova duas vezes
create unique index if not exists kiwify_aviso_unico on public.kiwify_avisos (evento, pedido_id)
  where valido and pedido_id is not null and resultado is distinct from 'erro';

create table if not exists private.donos (
  usuario uuid primary key references auth.users (id) on delete cascade
);

alter table public.assinaturas     enable row level security;
alter table public.kiwify_produtos enable row level security;
alter table public.kiwify_avisos   enable row level security;
alter table private.donos          enable row level security;
-- ninguém do app lê nem grava direto: só o servidor e as funções abaixo
revoke all on public.assinaturas, public.kiwify_produtos, public.kiwify_avisos from public, anon, authenticated;
revoke all on private.donos from public, anon, authenticated;

-- ── a regra de bloqueio, num lugar só ───────────────────────
create or replace function private.assinatura_vencida(a public.assinaturas)
returns boolean
language sql
stable
set search_path to ''
as $$
  select a.suspensa_pelo_dono
      or a.status = 'reembolsada'
      or (a.status in ('atrasada', 'cancelada')
          and (a.vence_em is null or a.vence_em < (now() at time zone 'America/Sao_Paulo')::date))
$$;

create or replace function private.empresa_bloqueada(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  select exists (select 1 from public.assinaturas a where a.organization_id = p_org and private.assinatura_vencida(a))
$$;

create or replace function private.minha_org()
returns uuid
language sql
stable
security definer
set search_path to 'public'
as $$
  select p.organization_id from public.profiles p
   where p.id = auth.uid() and not private.empresa_bloqueada(p.organization_id)
$$;

-- as outras regras liam a empresa direto do perfil: passam a usar o mesmo ponto
create or replace function private.diario_e_meu(p_report_id uuid)
returns boolean language sql stable security definer set search_path to 'public'
as $$
  select exists (select 1 from public.daily_reports r
                 where r.id = p_report_id and r.organization_id = private.minha_org())
$$;

create or replace function private.obra_e_minha(p_caminho text)
returns boolean language sql stable security definer set search_path to 'public'
as $$
  select exists (select 1 from public.worksites w
                 where w.organization_id = private.minha_org() and w.id::text = split_part(p_caminho, '/', 1))
$$;

-- (requisicao_e_minha e requisicao_visivel ficam como estão: apontam para uma tabela que
--  não existe mais no banco e nenhuma regra as usa)

-- duas funções do app gravam por fora das regras: ganham a mesma conferência na entrada,
-- sem reescrever o que elas fazem (o original vai para o esquema fechado)
do $mover$
begin
  if to_regprocedure('private.mesclar_colaborador(uuid, uuid)') is null then
    alter function public.mesclar_colaborador(uuid, uuid) set schema private;
  end if;
  if to_regprocedure('private.importar_cronograma_pdf(jsonb, uuid)') is null then
    alter function public.importar_cronograma_pdf(jsonb, uuid) set schema private;
  end if;
end
$mover$;
revoke all on function private.mesclar_colaborador(uuid, uuid), private.importar_cronograma_pdf(jsonb, uuid)
  from public, anon, authenticated;

create or replace function public.mesclar_colaborador(duplicado uuid, mantido uuid)
returns void language plpgsql security definer set search_path to ''
as $$
begin
  if private.minha_org() is null then
    raise exception 'O acesso da sua empresa está pausado.';
  end if;
  perform private.mesclar_colaborador(duplicado, mantido);
end;
$$;

create or replace function public.importar_cronograma_pdf(p_itens jsonb, p_worksite_id uuid)
returns table (criados integer, atualizados integer)
language plpgsql security definer set search_path to ''
as $$
begin
  if private.minha_org() is null then
    raise exception 'O acesso da sua empresa está pausado.';
  end if;
  return query select * from private.importar_cronograma_pdf(p_itens, p_worksite_id);
end;
$$;

revoke all on function public.mesclar_colaborador(uuid, uuid), public.importar_cronograma_pdf(jsonb, uuid) from public, anon;
grant execute on function public.mesclar_colaborador(uuid, uuid), public.importar_cronograma_pdf(jsonb, uuid) to authenticated;

-- ── limite de obras do plano (conta as obras ativas) ────────
create or replace function private.limite_de_obras()
returns trigger language plpgsql security definer set search_path to ''
as $$
declare
  v_limite integer;
  v_ativas integer;
begin
  if new.ativo is false then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.ativo is not false and old.organization_id = new.organization_id then
    return new;
  end if;
  -- trava a linha da assinatura: duas obras criadas ao mesmo tempo não passam juntas
  select a.obras_limite into v_limite from public.assinaturas a
   where a.organization_id = new.organization_id for update;
  if v_limite is null then
    return new;
  end if;
  select count(*) into v_ativas from public.worksites w
   where w.organization_id = new.organization_id and w.ativo is not false and w.id <> new.id;
  if v_ativas >= v_limite then
    raise exception 'O seu plano permite % obra(s) ativa(s). Para ter mais, mude de plano.', v_limite;
  end if;
  return new;
end;
$$;
drop trigger if exists worksites_limite_do_plano on public.worksites;
create trigger worksites_limite_do_plano before insert or update on public.worksites
  for each row execute function private.limite_de_obras();

-- ── quem está logado e sem acesso: o que mostrar ────────────
create or replace function public.minha_situacao()
returns table (situacao text, plano text, obras_limite integer)
language sql stable security definer set search_path to ''
as $$
  select case
           when p.organization_id is not null and private.empresa_bloqueada(p.organization_id) then 'pausada'
           when p.organization_id is not null then 'liberada'
           when a.id is not null and private.assinatura_vencida(a) then 'pausada'
           when a.id is not null and a.organization_id is null then 'criar_obra'
           else 'sem_empresa' end,
         coalesce(da_empresa.plano, a.plano),
         coalesce(da_empresa.obras_limite, a.obras_limite)
  from public.profiles p
  left join public.assinaturas a on a.usuario = p.id
  left join public.assinaturas da_empresa on da_empresa.organization_id = p.organization_id
  where p.id = auth.uid()
$$;

-- primeiro login de quem comprou: cadastra a empresa e a obra
create or replace function public.criar_empresa_assinante(p_empresa text, p_obra text, p_exemplo boolean default false)
returns uuid language plpgsql security definer set search_path to ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_ass  public.assinaturas;
  v_obra uuid;
begin
  select * into v_ass from public.assinaturas a where a.usuario = v_uid and a.organization_id is null for update;
  if not found or private.assinatura_vencida(v_ass) then
    raise exception 'Não encontrei uma assinatura ativa para criar a empresa nesta conta.';
  end if;
  -- reaproveita o cadastro que o app já tinha (ele confere nome, obra e se a conta está livre)
  v_obra := public.criar_minha_organizacao(p_empresa, p_obra, p_exemplo);
  update public.assinaturas
     set organization_id = (select organization_id from public.profiles where id = v_uid), atualizado_em = now()
   where id = v_ass.id;
  return v_obra;
end;
$$;

-- abrir empresa agora só por quem tem assinatura
revoke execute on function public.criar_minha_organizacao(text, text, boolean) from public, anon, authenticated;

-- ── o servidor aplica os avisos da Kiwify ───────────────────
create or replace function public.kiwify_comprador(p_email text)
returns table (usuario uuid)
language sql stable security definer set search_path to ''
as $$
  select u.id from auth.users u where lower(u.email) = lower(btrim(p_email)) limit 1
$$;

create or replace function public.kiwify_aplicar(
  p_usuario uuid, p_tipo text, p_produto text, p_assinatura text, p_data date, p_nome text)
returns table (resultado text, detalhe text, enviar_acesso boolean)
language plpgsql security definer set search_path to ''
as $$
#variable_conflict use_column
declare
  v_produto public.kiwify_produtos;
  v_ass     public.assinaturas;
  v_perfil  public.profiles;
  v_cria    boolean := p_tipo in ('aprovada', 'renovada');
  v_vence   date;
  v_antiga  text;
begin
  if p_produto is not null then
    select * into v_produto from public.kiwify_produtos k where k.produto_id = p_produto;
    -- a conta da Kiwify pode vender outras coisas: só produto cadastrado mexe aqui
    if not found then
      return query select 'produto_desconhecido', 'produto ' || p_produto || ' não cadastrado', false; return;
    end if;
  elsif v_cria then
    return query select 'conferir', 'aviso de compra sem o código do produto', false; return;
  end if;

  select * into v_ass from public.assinaturas a where a.usuario = p_usuario for update;

  if v_ass.id is null then
    if not v_cria then
      return query select 'sem_assinatura', null::text, false; return;
    end if;
    select * into v_perfil from public.profiles p where p.id = p_usuario;
    if v_perfil.organization_id is not null then
      -- nunca liga uma compra sozinha a uma empresa que já existe (ela passaria a poder ser bloqueada)
      return query select 'conferir', 'este e-mail já usa o Prumo dentro de uma empresa: resolva com o cliente', false; return;
    end if;
    insert into public.assinaturas (usuario, nome, plano, obras_limite, status, vence_em, kiwify_assinatura_id)
    values (p_usuario, nullif(btrim(coalesce(p_nome, '')), ''), v_produto.plano, v_produto.obras_limite, 'ativa',
            (p_data + make_interval(months => case v_produto.periodo when 'anual' then 12 when 'semestral' then 6 else 1 end))::date,
            p_assinatura);
    return query select 'ativada', null::text, true; return;
  end if;

  if p_assinatura is not null and p_assinatura = any (v_ass.assinaturas_antigas) then
    return query select case when v_cria then 'conferir' else 'sem_mudanca' end,
      case when v_cria then 'a assinatura antiga foi cobrada de novo: pare-a na Kiwify e reembolse a cobrança' end, false; return;
  end if;

  if v_cria then
    v_vence := (p_data + make_interval(months => case v_produto.periodo when 'anual' then 12 when 'semestral' then 6 else 1 end))::date;
    if v_ass.kiwify_assinatura_id is not null and p_assinatura is not null and p_assinatura <> v_ass.kiwify_assinatura_id then
      v_antiga := v_ass.kiwify_assinatura_id;
    end if;
    update public.assinaturas set
      status = 'ativa', plano = v_produto.plano, obras_limite = v_produto.obras_limite,
      vence_em = greatest(coalesce(v_ass.vence_em, v_vence), v_vence), -- aviso repetido ou atrasado nunca encurta
      kiwify_assinatura_id = coalesce(p_assinatura, v_ass.kiwify_assinatura_id),
      assinaturas_antigas = case when v_antiga is null then assinaturas_antigas else array_append(assinaturas_antigas, v_antiga) end,
      atualizado_em = now()
    where id = v_ass.id;
    return query select 'renovada',
      case when v_antiga is not null and v_ass.status in ('ativa', 'atrasada')
           then 'trocou de assinatura: pare a antiga (' || v_antiga || ') na Kiwify' end,
      false; return;
  end if;

  -- atraso, cancelamento ou reembolso: só da assinatura atual
  if v_ass.kiwify_assinatura_id is not null and p_assinatura is not null and p_assinatura <> v_ass.kiwify_assinatura_id then
    return query select 'sem_mudanca', 'aviso de outra assinatura', false; return;
  end if;
  if p_produto is null and (p_assinatura is null or p_assinatura is distinct from v_ass.kiwify_assinatura_id) then
    return query select 'conferir', 'aviso sem produto e sem a assinatura atual', false; return;
  end if;
  update public.assinaturas set
    status = case p_tipo when 'atrasada' then 'atrasada' when 'cancelada' then 'cancelada' else 'reembolsada' end,
    vence_em = case when p_tipo = 'reembolsada' then (now() at time zone 'America/Sao_Paulo')::date - 1 else vence_em end,
    atualizado_em = now()
  where id = v_ass.id;
  return query select p_tipo, null::text, false;
end;
$$;

revoke all on function public.kiwify_comprador(text), public.kiwify_aplicar(uuid, text, text, text, date, text)
  from public, anon, authenticated;
grant execute on function public.kiwify_comprador(text), public.kiwify_aplicar(uuid, text, text, text, date, text)
  to service_role;

-- ── área do dono do Prumo (não mostra o conteúdo das obras) ─
create or replace function private.sou_dono()
returns boolean language sql stable security definer set search_path to ''
as $$ select exists (select 1 from private.donos d where d.usuario = auth.uid()) $$;

create or replace function public.sou_dono()
returns boolean language sql stable security definer set search_path to ''
as $$ select private.sou_dono() $$;

create or replace function public.dono_clientes()
returns table (id uuid, nome text, email text, empresa text, plano text, status text, vence_em date,
               obras_limite integer, obras integer, suspensa boolean, pausada boolean, criado_em timestamptz)
language sql stable security definer set search_path to ''
as $$
  select a.id, a.nome, u.email::text, o.nome, a.plano, a.status, a.vence_em, a.obras_limite,
         (select count(*)::int from public.worksites w where w.organization_id = a.organization_id and w.ativo is not false),
         a.suspensa_pelo_dono, private.assinatura_vencida(a), a.criado_em
  from public.assinaturas a
  join auth.users u on u.id = a.usuario
  left join public.organizations o on o.id = a.organization_id
  where private.sou_dono()
  order by a.criado_em desc
$$;

create or replace function public.dono_suspender(p_assinatura uuid, p_suspender boolean)
returns void language plpgsql security definer set search_path to ''
as $$
begin
  if not private.sou_dono() then raise exception 'Só o dono do Prumo.'; end if;
  update public.assinaturas set suspensa_pelo_dono = coalesce(p_suspender, false), atualizado_em = now() where id = p_assinatura;
  if not found then raise exception 'Cliente não encontrado.'; end if;
end;
$$;

create or replace function public.dono_produtos()
returns table (produto_id text, plano text, periodo text, obras_limite integer)
language sql stable security definer set search_path to ''
as $$
  select k.produto_id, k.plano, k.periodo, k.obras_limite from public.kiwify_produtos k
  where private.sou_dono() order by k.criado_em
$$;

create or replace function public.dono_salvar_produto(p_produto text, p_plano text, p_periodo text, p_obras integer)
returns void language plpgsql security definer set search_path to ''
as $$
begin
  if not private.sou_dono() then raise exception 'Só o dono do Prumo.'; end if;
  if length(btrim(coalesce(p_produto, ''))) < 3 then raise exception 'Informe o código do produto na Kiwify.'; end if;
  if length(btrim(coalesce(p_plano, ''))) < 2 then raise exception 'Dê um nome ao plano.'; end if;
  if p_periodo is null or p_periodo not in ('mensal', 'semestral', 'anual') then raise exception 'Escolha o período.'; end if;
  if p_obras is not null and p_obras < 1 then raise exception 'O limite de obras começa em 1 (vazio é sem limite).'; end if;
  insert into public.kiwify_produtos (produto_id, plano, periodo, obras_limite)
  values (btrim(p_produto), btrim(p_plano), p_periodo, p_obras)
  on conflict (produto_id) do update set plano = excluded.plano, periodo = excluded.periodo, obras_limite = excluded.obras_limite;
end;
$$;

create or replace function public.dono_excluir_produto(p_produto text)
returns void language plpgsql security definer set search_path to ''
as $$
begin
  if not private.sou_dono() then raise exception 'Só o dono do Prumo.'; end if;
  delete from public.kiwify_produtos where produto_id = p_produto;
end;
$$;

create or replace function public.dono_avisos()
returns table (recebido_em timestamptz, valido boolean, evento text, email text, produto_id text, resultado text, erro text)
language sql stable security definer set search_path to ''
as $$
  select a.recebido_em, a.valido, a.evento, a.email, a.produto_id, a.resultado, a.erro
  from public.kiwify_avisos a where private.sou_dono() order by a.recebido_em desc limit 40
$$;

revoke all on function public.minha_situacao(), public.criar_empresa_assinante(text, text, boolean), public.sou_dono(),
  public.dono_clientes(), public.dono_suspender(uuid, boolean), public.dono_produtos(),
  public.dono_salvar_produto(text, text, text, integer), public.dono_excluir_produto(text), public.dono_avisos()
  from public, anon;
grant execute on function public.minha_situacao(), public.criar_empresa_assinante(text, text, boolean), public.sou_dono(),
  public.dono_clientes(), public.dono_suspender(uuid, boolean), public.dono_produtos(),
  public.dono_salvar_produto(text, text, text, integer), public.dono_excluir_produto(text), public.dono_avisos()
  to authenticated;

commit;
