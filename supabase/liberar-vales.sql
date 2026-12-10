-- Bateu Caixa: libera a aba "Vales" para a conta do caixa (funcionário).
-- O funcionário passa a ver e anotar vales. Apagar continua só com o dono.
-- Rode uma vez no Supabase: SQL Editor → cole tudo → Run.
create or replace function func_le(c text, i text) returns boolean language sql immutable as $$
  select c in ('cardapio', 'vendas', 'fechamentos', 'vales') or (c = 'cfg' and i = 'geral') $$;
create or replace function func_cria(c text, i text) returns boolean language sql immutable as $$
  select c in ('cardapio', 'vendas', 'despesas', 'fechamentos', 'vales') or (c = 'cfg' and i = 'geral') $$;
