-- Tabela de bairros da Thakuma Lanches (informada pelo dono em 09/12/2026)
-- taxa = quanto cobra do cliente; repasse = quanto paga ao motoboy por entrega.
-- "Fora" = lugares fora da cidade com preço variado: a cobrança é digitada no pedido, o repasse é fixo (R$ 7).
-- Mantém a diária e o resto da configuração do motoboy; só troca a lista de bairros.
insert into docs (loja_id, colecao, id, dados)
values ('9c144105-412e-4205-851f-edda0cf5240a', 'moto', 'config', jsonb_build_object('diaria', 0, 'bairros', '[
  {"nome":"Vila Vitória","taxa":2,"repasse":1},
  {"nome":"Magalhães","taxa":2,"repasse":1},
  {"nome":"Centro","taxa":4,"repasse":2},
  {"nome":"Mar Grosso","taxa":4,"repasse":2},
  {"nome":"Progresso","taxa":5,"repasse":3},
  {"nome":"Esperança","taxa":5,"repasse":3},
  {"nome":"Portinho","taxa":8,"repasse":4},
  {"nome":"Jardim Juliana","taxa":10,"repasse":7},
  {"nome":"Mato Alto","taxa":12,"repasse":7},
  {"nome":"Cabeçuda","taxa":14,"repasse":7},
  {"nome":"Barranceira","taxa":15,"repasse":7},
  {"nome":"Barbacena","taxa":15,"repasse":7},
  {"nome":"Fora","taxa":0,"repasse":7}
]'::jsonb))
on conflict (loja_id, colecao, id) do update
  set dados = docs.dados || jsonb_build_object('bairros', excluded.dados -> 'bairros'),
      atualizado_em = now();

-- Confere como ficou:
select dados -> 'bairros' as bairros, dados -> 'diaria' as diaria
from docs where loja_id = '9c144105-412e-4205-851f-edda0cf5240a' and colecao = 'moto' and id = 'config';
