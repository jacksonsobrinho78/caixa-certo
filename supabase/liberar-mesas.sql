-- Bateu Caixa: libera a aba Mesas para a conta do caixa (funcionário): ver, abrir e mexer nas mesas.
-- Apagar continua só para o dono (a mesa fechada não é apagada, só marcada como fechada).
create or replace function func_le(c text, i text) returns boolean language sql immutable as $$
  select c in ('cardapio', 'vendas', 'fechamentos', 'vales', 'mesas') or (c = 'cfg' and i = 'geral') $$;
create or replace function func_cria(c text, i text) returns boolean language sql immutable as $$
  select c in ('cardapio', 'vendas', 'despesas', 'fechamentos', 'vales', 'mesas') or (c = 'cfg' and i = 'geral') $$;
create or replace function func_altera(c text, i text) returns boolean language sql immutable as $$
  select c in ('fechamentos', 'mesas') or (c = 'cfg' and i = 'geral') $$;
