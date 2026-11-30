-- PLANOS POR MÓDULO. Depende do pacote "prumo-assinatura" (já aplicado).
-- NÃO APLICADO. Preparado em 28/11/2026.
--
--  * Cada produto da Kiwify diz quais módulos libera; a assinatura copia a lista na compra e a cada renovação.
--  * Empresa SEM assinatura (Fama e as atuais) é isenta: continua com tudo.
--  * Nenhuma regra de acesso existente muda. Cada tabela de módulo ganha UMA regra a mais, "restritiva":
--    ela só consegue tirar acesso, nunca dar.
--  * Mudou de plano para menos: os dados ficam guardados e voltam se o módulo voltar. Nada é apagado.
--  * planned_activities NÃO é travada: é onde o Diário grava as frentes de serviço.

begin;

create or replace function private.modulos_validos()
returns text[] language sql immutable set search_path to ''
as $$ select array['diarios', 'efetivo', 'galeria', 'cadastros', 'planejamento', 'pendencias', 'lembretes', 'relatorio', 'equipamentos', 'seguranca', 'projetos', 'suprimentos', 'contratos', 'producao']::text[] $$;

-- quem cadastrar sem dizer os módulos libera só o que todo plano tem (nunca "tudo" por engano)
alter table public.kiwify_produtos add column if not exists modulos text[] not null
  default array['diarios', 'efetivo', 'galeria', 'cadastros'];
alter table public.kiwify_produtos drop constraint if exists kiwify_produtos_modulos_check;
alter table public.kiwify_produtos add constraint kiwify_produtos_modulos_check
  check ('diarios' = any (modulos) and modulos <@ private.modulos_validos());
alter table public.assinaturas add column if not exists modulos text[];

-- o plano da empresa de quem está logado inclui o módulo? (sem assinatura: sim)
create or replace function private.plano_tem(p_modulo text)
returns boolean language sql stable security definer set search_path to ''
as $$
  select coalesce(
    (select a.modulos is null or p_modulo = any (a.modulos)
       from public.profiles p
       join public.assinaturas a on a.organization_id = p.organization_id
      where p.id = auth.uid()),
    true)
$$;

revoke all on function private.modulos_validos(), private.plano_tem(text)
  from public, anon, authenticated;
grant execute on function private.plano_tem(text) to authenticated, service_role;

-- ── a trava: uma regra a mais em cada tabela de módulo ──────
-- planejamento
drop policy if exists plano_modulo on public.schedule_items;
create policy plano_modulo on public.schedule_items as restrictive for all to authenticated
  using ((select private.plano_tem('planejamento'))) with check ((select private.plano_tem('planejamento')));
drop policy if exists plano_modulo on public.schedule_item_services;
create policy plano_modulo on public.schedule_item_services as restrictive for all to authenticated
  using ((select private.plano_tem('planejamento'))) with check ((select private.plano_tem('planejamento')));
drop policy if exists plano_modulo on public.schedule_global_items;
create policy plano_modulo on public.schedule_global_items as restrictive for all to authenticated
  using ((select private.plano_tem('planejamento'))) with check ((select private.plano_tem('planejamento')));
drop policy if exists plano_modulo on public.planned_activity_delay_reasons;
create policy plano_modulo on public.planned_activity_delay_reasons as restrictive for all to authenticated
  using ((select private.plano_tem('planejamento'))) with check ((select private.plano_tem('planejamento')));
drop policy if exists plano_modulo on public.planned_group_overrides;
create policy plano_modulo on public.planned_group_overrides as restrictive for all to authenticated
  using ((select private.plano_tem('planejamento'))) with check ((select private.plano_tem('planejamento')));
drop policy if exists plano_modulo on public.prevision_metas_mensais;
create policy plano_modulo on public.prevision_metas_mensais as restrictive for all to authenticated
  using ((select private.plano_tem('planejamento'))) with check ((select private.plano_tem('planejamento')));
drop policy if exists plano_modulo on public.prevision_project_links;
create policy plano_modulo on public.prevision_project_links as restrictive for all to authenticated
  using ((select private.plano_tem('planejamento'))) with check ((select private.plano_tem('planejamento')));
-- pendencias
drop policy if exists plano_modulo on public.issues;
create policy plano_modulo on public.issues as restrictive for all to authenticated
  using ((select private.plano_tem('pendencias'))) with check ((select private.plano_tem('pendencias')));
drop policy if exists plano_modulo on public.issue_photos;
create policy plano_modulo on public.issue_photos as restrictive for all to authenticated
  using ((select private.plano_tem('pendencias'))) with check ((select private.plano_tem('pendencias')));
drop policy if exists plano_modulo on public.issue_attachments;
create policy plano_modulo on public.issue_attachments as restrictive for all to authenticated
  using ((select private.plano_tem('pendencias'))) with check ((select private.plano_tem('pendencias')));
drop policy if exists plano_modulo on public.issue_semanas_taticas;
create policy plano_modulo on public.issue_semanas_taticas as restrictive for all to authenticated
  using ((select private.plano_tem('pendencias'))) with check ((select private.plano_tem('pendencias')));
drop policy if exists plano_modulo on public.scrum_contratacao_itens;
create policy plano_modulo on public.scrum_contratacao_itens as restrictive for all to authenticated
  using ((select private.plano_tem('pendencias'))) with check ((select private.plano_tem('pendencias')));
drop policy if exists plano_modulo on public.scrum_contratacoes;
create policy plano_modulo on public.scrum_contratacoes as restrictive for all to authenticated
  using ((select private.plano_tem('pendencias'))) with check ((select private.plano_tem('pendencias')));
-- lembretes
drop policy if exists plano_modulo on public.reminders;
create policy plano_modulo on public.reminders as restrictive for all to authenticated
  using ((select private.plano_tem('lembretes'))) with check ((select private.plano_tem('lembretes')));
-- equipamentos
drop policy if exists plano_modulo on public.equipment;
create policy plano_modulo on public.equipment as restrictive for all to authenticated
  using ((select private.plano_tem('equipamentos'))) with check ((select private.plano_tem('equipamentos')));
drop policy if exists plano_modulo on public.equipment_photos;
create policy plano_modulo on public.equipment_photos as restrictive for all to authenticated
  using ((select private.plano_tem('equipamentos'))) with check ((select private.plano_tem('equipamentos')));
drop policy if exists plano_modulo on public.equipment_deliveries;
create policy plano_modulo on public.equipment_deliveries as restrictive for all to authenticated
  using ((select private.plano_tem('equipamentos'))) with check ((select private.plano_tem('equipamentos')));
drop policy if exists plano_modulo on public.stock_materials;
create policy plano_modulo on public.stock_materials as restrictive for all to authenticated
  using ((select private.plano_tem('equipamentos'))) with check ((select private.plano_tem('equipamentos')));
drop policy if exists plano_modulo on public.stock_entries;
create policy plano_modulo on public.stock_entries as restrictive for all to authenticated
  using ((select private.plano_tem('equipamentos'))) with check ((select private.plano_tem('equipamentos')));
drop policy if exists plano_modulo on public.stock_exits;
create policy plano_modulo on public.stock_exits as restrictive for all to authenticated
  using ((select private.plano_tem('equipamentos'))) with check ((select private.plano_tem('equipamentos')));
drop policy if exists plano_modulo on public.stock_movements;
create policy plano_modulo on public.stock_movements as restrictive for all to authenticated
  using ((select private.plano_tem('equipamentos'))) with check ((select private.plano_tem('equipamentos')));
drop policy if exists plano_modulo on public.meal_records;
create policy plano_modulo on public.meal_records as restrictive for all to authenticated
  using ((select private.plano_tem('equipamentos'))) with check ((select private.plano_tem('equipamentos')));
-- seguranca
drop policy if exists plano_modulo on public.safety_occurrences;
create policy plano_modulo on public.safety_occurrences as restrictive for all to authenticated
  using ((select private.plano_tem('seguranca'))) with check ((select private.plano_tem('seguranca')));
drop policy if exists plano_modulo on public.safety_occurrence_photos;
create policy plano_modulo on public.safety_occurrence_photos as restrictive for all to authenticated
  using ((select private.plano_tem('seguranca'))) with check ((select private.plano_tem('seguranca')));
drop policy if exists plano_modulo on public.warnings;
create policy plano_modulo on public.warnings as restrictive for all to authenticated
  using ((select private.plano_tem('seguranca'))) with check ((select private.plano_tem('seguranca')));
drop policy if exists plano_modulo on public.warning_photos;
create policy plano_modulo on public.warning_photos as restrictive for all to authenticated
  using ((select private.plano_tem('seguranca'))) with check ((select private.plano_tem('seguranca')));
drop policy if exists plano_modulo on public.training_types;
create policy plano_modulo on public.training_types as restrictive for all to authenticated
  using ((select private.plano_tem('seguranca'))) with check ((select private.plano_tem('seguranca')));
drop policy if exists plano_modulo on public.worker_trainings;
create policy plano_modulo on public.worker_trainings as restrictive for all to authenticated
  using ((select private.plano_tem('seguranca'))) with check ((select private.plano_tem('seguranca')));
drop policy if exists plano_modulo on public.worker_training_exemptions;
create policy plano_modulo on public.worker_training_exemptions as restrictive for all to authenticated
  using ((select private.plano_tem('seguranca'))) with check ((select private.plano_tem('seguranca')));
drop policy if exists plano_modulo on public.epi_materials;
create policy plano_modulo on public.epi_materials as restrictive for all to authenticated
  using ((select private.plano_tem('seguranca'))) with check ((select private.plano_tem('seguranca')));
drop policy if exists plano_modulo on public.epi_entries;
create policy plano_modulo on public.epi_entries as restrictive for all to authenticated
  using ((select private.plano_tem('seguranca'))) with check ((select private.plano_tem('seguranca')));
drop policy if exists plano_modulo on public.epi_exits;
create policy plano_modulo on public.epi_exits as restrictive for all to authenticated
  using ((select private.plano_tem('seguranca'))) with check ((select private.plano_tem('seguranca')));
-- projetos
drop policy if exists plano_modulo on public.project_categories;
create policy plano_modulo on public.project_categories as restrictive for all to authenticated
  using ((select private.plano_tem('projetos'))) with check ((select private.plano_tem('projetos')));
drop policy if exists plano_modulo on public.project_discipline_statuses;
create policy plano_modulo on public.project_discipline_statuses as restrictive for all to authenticated
  using ((select private.plano_tem('projetos'))) with check ((select private.plano_tem('projetos')));
drop policy if exists plano_modulo on public.project_disciplines;
create policy plano_modulo on public.project_disciplines as restrictive for all to authenticated
  using ((select private.plano_tem('projetos'))) with check ((select private.plano_tem('projetos')));
drop policy if exists plano_modulo on public.project_note_attachments;
create policy plano_modulo on public.project_note_attachments as restrictive for all to authenticated
  using ((select private.plano_tem('projetos'))) with check ((select private.plano_tem('projetos')));
drop policy if exists plano_modulo on public.project_note_comment_attachments;
create policy plano_modulo on public.project_note_comment_attachments as restrictive for all to authenticated
  using ((select private.plano_tem('projetos'))) with check ((select private.plano_tem('projetos')));
drop policy if exists plano_modulo on public.project_note_comments;
create policy plano_modulo on public.project_note_comments as restrictive for all to authenticated
  using ((select private.plano_tem('projetos'))) with check ((select private.plano_tem('projetos')));
drop policy if exists plano_modulo on public.project_note_disciplines;
create policy plano_modulo on public.project_note_disciplines as restrictive for all to authenticated
  using ((select private.plano_tem('projetos'))) with check ((select private.plano_tem('projetos')));
drop policy if exists plano_modulo on public.project_note_history;
create policy plano_modulo on public.project_note_history as restrictive for all to authenticated
  using ((select private.plano_tem('projetos'))) with check ((select private.plano_tem('projetos')));
drop policy if exists plano_modulo on public.project_notes;
create policy plano_modulo on public.project_notes as restrictive for all to authenticated
  using ((select private.plano_tem('projetos'))) with check ((select private.plano_tem('projetos')));
drop policy if exists plano_modulo on public.project_stages;
create policy plano_modulo on public.project_stages as restrictive for all to authenticated
  using ((select private.plano_tem('projetos'))) with check ((select private.plano_tem('projetos')));
-- suprimentos
drop policy if exists plano_modulo on public.supply_orders;
create policy plano_modulo on public.supply_orders as restrictive for all to authenticated
  using ((select private.plano_tem('suprimentos'))) with check ((select private.plano_tem('suprimentos')));
-- contratos
drop policy if exists plano_modulo on public.contract_items;
create policy plano_modulo on public.contract_items as restrictive for all to authenticated
  using ((select private.plano_tem('contratos'))) with check ((select private.plano_tem('contratos')));
drop policy if exists plano_modulo on public.contract_manual_measurements;
create policy plano_modulo on public.contract_manual_measurements as restrictive for all to authenticated
  using ((select private.plano_tem('contratos'))) with check ((select private.plano_tem('contratos')));
drop policy if exists plano_modulo on public.contract_measurement_dates;
create policy plano_modulo on public.contract_measurement_dates as restrictive for all to authenticated
  using ((select private.plano_tem('contratos'))) with check ((select private.plano_tem('contratos')));
drop policy if exists plano_modulo on public.contract_reimport_reports;
create policy plano_modulo on public.contract_reimport_reports as restrictive for all to authenticated
  using ((select private.plano_tem('contratos'))) with check ((select private.plano_tem('contratos')));
-- producao
drop policy if exists plano_modulo on public.production_marker_event_workers;
create policy plano_modulo on public.production_marker_event_workers as restrictive for all to authenticated
  using ((select private.plano_tem('producao'))) with check ((select private.plano_tem('producao')));
drop policy if exists plano_modulo on public.production_marker_events;
create policy plano_modulo on public.production_marker_events as restrictive for all to authenticated
  using ((select private.plano_tem('producao'))) with check ((select private.plano_tem('producao')));
drop policy if exists plano_modulo on public.production_markers;
create policy plano_modulo on public.production_markers as restrictive for all to authenticated
  using ((select private.plano_tem('producao'))) with check ((select private.plano_tem('producao')));
drop policy if exists plano_modulo on public.production_measurement_closures;
create policy plano_modulo on public.production_measurement_closures as restrictive for all to authenticated
  using ((select private.plano_tem('producao'))) with check ((select private.plano_tem('producao')));
drop policy if exists plano_modulo on public.production_plans;
create policy plano_modulo on public.production_plans as restrictive for all to authenticated
  using ((select private.plano_tem('producao'))) with check ((select private.plano_tem('producao')));
drop policy if exists plano_modulo on public.production_services;
create policy plano_modulo on public.production_services as restrictive for all to authenticated
  using ((select private.plano_tem('producao'))) with check ((select private.plano_tem('producao')));
drop policy if exists plano_modulo on public.service_types;
create policy plano_modulo on public.service_types as restrictive for all to authenticated
  using ((select private.plano_tem('producao'))) with check ((select private.plano_tem('producao')));

-- ── as três funções que gravariam por fora da trava ─────────
create or replace function public.importar_cronograma_pdf(p_itens jsonb, p_worksite_id uuid)
returns table (criados integer, atualizados integer)
language plpgsql security definer set search_path to ''
as $$
begin
  if private.minha_org() is null then
    raise exception 'O acesso da sua empresa está pausado.';
  end if;
  if not private.plano_tem('planejamento') then
    raise exception 'O seu plano não inclui o Planejamento.';
  end if;
  return query select * from private.importar_cronograma_pdf(p_itens, p_worksite_id);
end;
$$;

do $mover$
begin
  if to_regprocedure('private.importar_cronograma_global(jsonb, uuid)') is null then
    alter function public.importar_cronograma_global(jsonb, uuid) set schema private;
  end if;
  if to_regprocedure('private.mudar_status_apontamento(uuid, text)') is null then
    alter function public.mudar_status_apontamento(uuid, text) set schema private;
  end if;
end
$mover$;
revoke all on function private.importar_cronograma_global(jsonb, uuid), private.mudar_status_apontamento(uuid, text)
  from public, anon, authenticated;

create or replace function public.importar_cronograma_global(p_itens jsonb, p_worksite_id uuid)
returns table (criados integer, atualizados integer)
language plpgsql security definer set search_path to ''
as $$
begin
  if private.minha_org() is null then
    raise exception 'O acesso da sua empresa está pausado.';
  end if;
  if not private.plano_tem('planejamento') then
    raise exception 'O seu plano não inclui o Planejamento.';
  end if;
  return query select * from private.importar_cronograma_global(p_itens, p_worksite_id);
end;
$$;

create or replace function public.mudar_status_apontamento(p_id uuid, p_status text)
returns setof public.project_notes
language plpgsql security definer set search_path to ''
as $$
begin
  if not private.plano_tem('projetos') then
    raise exception 'O seu plano não inclui Projetos.';
  end if;
  return query select * from private.mudar_status_apontamento(p_id, p_status);
end;
$$;

revoke all on function public.importar_cronograma_global(jsonb, uuid), public.mudar_status_apontamento(uuid, text),
  public.importar_cronograma_pdf(jsonb, uuid) from public, anon;
grant execute on function public.importar_cronograma_global(jsonb, uuid), public.mudar_status_apontamento(uuid, text),
  public.importar_cronograma_pdf(jsonb, uuid) to authenticated, service_role;

-- ── a assinatura passa a guardar os módulos ─────────────────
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
    insert into public.assinaturas (usuario, nome, plano, obras_limite, modulos, status, vence_em, kiwify_assinatura_id)
    values (p_usuario, nullif(btrim(coalesce(p_nome, '')), ''), v_produto.plano, v_produto.obras_limite, v_produto.modulos, 'ativa',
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
      status = 'ativa', plano = v_produto.plano, obras_limite = v_produto.obras_limite, modulos = v_produto.modulos,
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

drop function if exists public.minha_situacao();
create or replace function public.minha_situacao()
returns table (situacao text, plano text, obras_limite integer, modulos text[])
language sql stable security definer set search_path to ''
as $$
  select case
           when p.organization_id is not null and private.empresa_bloqueada(p.organization_id) then 'pausada'
           when p.organization_id is not null then 'liberada'
           when a.id is not null and private.assinatura_vencida(a) then 'pausada'
           when a.id is not null and a.organization_id is null then 'criar_obra'
           else 'sem_empresa' end,
         coalesce(da_empresa.plano, a.plano),
         coalesce(da_empresa.obras_limite, a.obras_limite),
         -- vazio (null) = sem limite de módulos: empresa isenta ou assinatura antiga
         case when da_empresa.id is not null then da_empresa.modulos else a.modulos end
  from public.profiles p
  left join public.assinaturas a on a.usuario = p.id
  left join public.assinaturas da_empresa on da_empresa.organization_id = p.organization_id
  where p.id = auth.uid()
$$;

drop function if exists public.dono_produtos();
create or replace function public.dono_produtos()
returns table (produto_id text, plano text, periodo text, obras_limite integer, modulos text[])
language sql stable security definer set search_path to ''
as $$
  select k.produto_id, k.plano, k.periodo, k.obras_limite, k.modulos from public.kiwify_produtos k
  where private.sou_dono() order by k.criado_em
$$;

drop function if exists public.dono_salvar_produto(text, text, text, integer);
create or replace function public.dono_salvar_produto(p_produto text, p_plano text, p_periodo text, p_obras integer, p_modulos text[])
returns void language plpgsql security definer set search_path to ''
as $$
begin
  if not private.sou_dono() then raise exception 'Só o dono do Prumo.'; end if;
  if length(btrim(coalesce(p_produto, ''))) < 3 then raise exception 'Informe o código do produto na Kiwify.'; end if;
  if length(btrim(coalesce(p_plano, ''))) < 2 then raise exception 'Dê um nome ao plano.'; end if;
  if p_periodo is null or p_periodo not in ('mensal', 'semestral', 'anual') then raise exception 'Escolha o período.'; end if;
  if p_obras is not null and p_obras < 1 then raise exception 'O limite de obras começa em 1 (vazio é sem limite).'; end if;
  if p_modulos is null or not ('diarios' = any (p_modulos)) or not (p_modulos <@ private.modulos_validos()) then
    raise exception 'Escolha os módulos do plano (o Diário faz parte de todos).';
  end if;
  insert into public.kiwify_produtos (produto_id, plano, periodo, obras_limite, modulos)
  values (btrim(p_produto), btrim(p_plano), p_periodo, p_obras, p_modulos)
  on conflict (produto_id) do update set plano = excluded.plano, periodo = excluded.periodo, obras_limite = excluded.obras_limite, modulos = excluded.modulos;
end;
$$;

revoke all on function public.kiwify_aplicar(uuid, text, text, text, date, text) from public, anon, authenticated;
grant execute on function public.kiwify_aplicar(uuid, text, text, text, date, text) to service_role;
revoke all on function public.minha_situacao(), public.dono_produtos(),
  public.dono_salvar_produto(text, text, text, integer, text[]) from public, anon;
grant execute on function public.minha_situacao(), public.dono_produtos(),
  public.dono_salvar_produto(text, text, text, integer, text[]) to authenticated;

commit;
