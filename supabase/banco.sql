-- Banco do sistema de gestão para lanchonetes (Supabase / Postgres)
-- Rode este arquivo inteiro no Supabase: SQL Editor > New query > colar > Run.
-- Cada lanchonete ("loja") só enxerga os próprios dados (Row Level Security).

create extension if not exists pgcrypto;

-- Lanchonetes clientes
create table if not exists lojas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(nome) between 2 and 80),
  dono uuid not null references auth.users on delete cascade,
  criado_em timestamptz not null default now(),
  plano text not null default 'teste',          -- teste | pago | fundador
  teste_ate date not null default (current_date + 30),
  ativa boolean not null default true,          -- false = bloqueada (ex.: não pagou)
  limite_leituras int not null default 150       -- leituras por IA por dia
);

-- Quem tem acesso a cada loja (hoje só o dono; depois, funcionários)
create table if not exists membros (
  loja_id uuid not null references lojas on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  papel text not null default 'dono',
  primary key (loja_id, user_id)
);

-- Todos os dados do app: cardápio, vendas, despesas, fechamentos, motoboy, configurações.
-- "colecao" é o tipo (cardapio, vendas, despesas...), "id" o registro, "dados" o conteúdo.
create table if not exists docs (
  loja_id uuid not null references lojas on delete cascade,
  colecao text not null check (colecao ~ '^[a-z]{2,20}$'),
  id text not null check (char_length(id) between 1 and 64),
  dados jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now(),
  primary key (loja_id, colecao, id)
);

-- Contador de leituras por IA (para limitar custo)
create table if not exists uso_ia (
  loja_id uuid not null references lojas on delete cascade,
  dia date not null,
  leituras int not null default 0,
  primary key (loja_id, dia)
);

-- Lojas do usuário logado
create or replace function minhas_lojas() returns setof uuid
language sql stable security definer set search_path = public as $$
  select loja_id from membros where user_id = auth.uid()
$$;

-- Cria a loja do usuário logado (uma por conta)
create or replace function criar_loja(p_nome text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if auth.uid() is null then raise exception 'precisa estar logado'; end if;
  select loja_id into v from membros where user_id = auth.uid() limit 1;
  if v is not null then return v; end if;
  insert into lojas (nome, dono) values (trim(p_nome), auth.uid()) returning id into v;
  insert into membros (loja_id, user_id, papel) values (v, auth.uid(), 'dono');
  return v;
end $$;

-- Conta uma leitura de IA; devolve false se passou do limite do dia (usada só pela função "ler")
create or replace function contar_leitura(p_loja uuid, p_limite int) returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into uso_ia (loja_id, dia, leituras) values (p_loja, current_date, 1)
  on conflict (loja_id, dia) do update set leituras = uso_ia.leituras + 1
    where uso_ia.leituras < p_limite
  returning leituras into n;
  return n is not null;
end $$;
revoke execute on function contar_leitura(uuid, int) from public, anon, authenticated;

-- Segurança: cada um só vê o que é seu
alter table lojas enable row level security;
alter table membros enable row level security;
alter table docs enable row level security;
alter table uso_ia enable row level security;

drop policy if exists "ver minhas lojas" on lojas;
create policy "ver minhas lojas" on lojas for select using (id in (select minhas_lojas()));
drop policy if exists "dono renomeia" on lojas;
create policy "dono renomeia" on lojas for update using (dono = auth.uid()) with check (dono = auth.uid());
-- plano, ativa, teste_ate e limite só mudam pelo painel do Supabase (admin)
revoke update on lojas from authenticated;
grant update (nome) on lojas to authenticated;

drop policy if exists "ver meus vinculos" on membros;
create policy "ver meus vinculos" on membros for select using (user_id = auth.uid());

-- ---------- Dono x funcionário ----------
-- Dono vê e mexe em tudo. Funcionário só lança vendas/despesas, vê o cardápio (sem custo,
-- que fica na coleção "custos") e faz o fechamento do caixa. Não vê despesas, custos,
-- lucro, salários (cfg/equipe) nem motoboy.
create or replace function meu_papel(p_loja uuid) returns text
language sql stable security definer set search_path = public as $$
  select papel from membros where loja_id = p_loja and user_id = auth.uid()
$$;
create or replace function func_le(c text, i text) returns boolean language sql immutable as $$
  select c in ('cardapio', 'vendas', 'fechamentos', 'vales', 'mesas') or (c = 'cfg' and i = 'geral') $$;
create or replace function func_cria(c text, i text) returns boolean language sql immutable as $$
  select c in ('cardapio', 'vendas', 'despesas', 'fechamentos', 'vales', 'mesas') or (c = 'cfg' and i = 'geral') $$;
create or replace function func_altera(c text, i text) returns boolean language sql immutable as $$
  select c in ('fechamentos', 'mesas') or (c = 'cfg' and i = 'geral') $$;

drop policy if exists "dados da minha loja" on docs;
drop policy if exists docs_ver on docs;
drop policy if exists docs_criar on docs;
drop policy if exists docs_alterar on docs;
drop policy if exists docs_apagar on docs;
create policy docs_ver on docs for select using (
  meu_papel(loja_id) = 'dono' or (meu_papel(loja_id) = 'funcionario' and func_le(colecao, id)));
create policy docs_criar on docs for insert with check (
  meu_papel(loja_id) = 'dono' or (meu_papel(loja_id) = 'funcionario' and func_cria(colecao, id)));
create policy docs_alterar on docs for update
  using (meu_papel(loja_id) = 'dono' or (meu_papel(loja_id) = 'funcionario' and func_altera(colecao, id)))
  with check (meu_papel(loja_id) = 'dono' or (meu_papel(loja_id) = 'funcionario' and func_altera(colecao, id)));
create policy docs_apagar on docs for delete using (
  meu_papel(loja_id) = 'dono' or (meu_papel(loja_id) = 'funcionario' and colecao = 'vendas'));

-- Convites: o dono informa o e-mail; quando a pessoa cria conta com ele, vira funcionário
create table if not exists convites (
  loja_id uuid not null references lojas on delete cascade,
  email text not null,
  criado_em timestamptz not null default now(),
  primary key (loja_id, email)
);
alter table convites enable row level security; -- sem políticas: só pelas funções abaixo

create or replace function loja_do_dono() returns uuid
language sql stable security definer set search_path = public as $$
  select loja_id from membros where user_id = auth.uid() and papel = 'dono' limit 1
$$;

create or replace function convidar(p_email text) returns text
language plpgsql security definer set search_path = public as $$
declare l uuid := loja_do_dono(); e text := lower(trim(p_email)); u uuid;
begin
  if l is null then raise exception 'so o dono pode convidar'; end if;
  if e !~ '^\S+@\S+\.\S+$' then return 'email_invalido'; end if;
  select id into u from auth.users where lower(email) = e;
  if u = auth.uid() then return 'proprio'; end if;
  -- Se a pessoa já criou uma lanchonete própria mas ainda VAZIA (sem nenhum dado e sem mais ninguém), ela é apagada
  -- e a pessoa passa a ser funcionária daqui. Se a lanchonete dela tiver dados, não mexe.
  if u is not null then
    delete from lojas o where o.dono = u and o.id <> l
      and not exists (select 1 from docs d where d.loja_id = o.id)
      and not exists (select 1 from membros m where m.loja_id = o.id and m.user_id <> u);
  end if;
  if u is not null and exists (select 1 from membros where user_id = u and loja_id <> l) then return 'ja_tem_loja'; end if;
  insert into convites (loja_id, email) values (l, e) on conflict do nothing;
  if u is not null then
    insert into membros (loja_id, user_id, papel) values (l, u, 'funcionario') on conflict do nothing;
  end if;
  return 'ok';
end $$;

create or replace function aceitar_convite() returns uuid
language plpgsql security definer set search_path = public as $$
declare l uuid; e text := lower(auth.jwt() ->> 'email');
begin
  if auth.uid() is null or e is null then return null; end if;
  if exists (select 1 from membros where user_id = auth.uid()) then
    return (select loja_id from membros where user_id = auth.uid() limit 1);
  end if;
  select loja_id into l from convites where email = e order by criado_em limit 1;
  if l is null then return null; end if;
  insert into membros (loja_id, user_id, papel) values (l, auth.uid(), 'funcionario');
  return l;
end $$;

create or replace function listar_equipe() returns table (email text, entrou boolean)
language sql stable security definer set search_path = public as $$
  select c.email, exists (select 1 from membros m join auth.users u on u.id = m.user_id
                          where m.loja_id = c.loja_id and lower(u.email) = c.email)
  from convites c where c.loja_id = loja_do_dono() order by c.criado_em
$$;

create or replace function remover_acesso(p_email text) returns void
language plpgsql security definer set search_path = public as $$
declare l uuid := loja_do_dono(); e text := lower(trim(p_email));
begin
  if l is null then raise exception 'so o dono pode remover'; end if;
  delete from convites where loja_id = l and email = e;
  delete from membros where loja_id = l and papel = 'funcionario'
    and user_id in (select id from auth.users where lower(email) = e);
end $$;

drop policy if exists "ver meu uso" on uso_ia;
create policy "ver meu uso" on uso_ia for select using (loja_id in (select minhas_lojas()));

create index if not exists docs_loja_colecao on docs (loja_id, colecao);

-- Permissões do app (o projeto foi criado sem liberar tabelas novas automaticamente)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on docs to authenticated;
grant select on lojas, membros, uso_ia to authenticated;
grant update (nome) on lojas to authenticated;
grant all on lojas, membros, docs, uso_ia, convites to service_role;
grant execute on function contar_leitura(uuid, int) to service_role;
grant execute on function criar_loja(text), convidar(text), aceitar_convite(), listar_equipe(), remover_acesso(text) to authenticated;
