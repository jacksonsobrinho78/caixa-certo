-- Registro de falhas da leitura por IA (foto/texto), para o suporte saber antes do cliente reclamar.
-- Quem grava é só a função "ler" (com a chave de serviço). Só quem está na tabela "admins" consegue ler.
-- Rode no Supabase: SQL Editor > New query > colar > Run. Depois cadastre o admin (fim do arquivo).

create table if not exists admins (
  user_id uuid primary key references auth.users on delete cascade
);
alter table admins enable row level security;
drop policy if exists admins_le on admins;
create policy admins_le on admins for select using (user_id = auth.uid());

create table if not exists erros_leitura (
  id bigserial primary key,
  quando timestamptz not null default now(),
  loja_id uuid references lojas on delete cascade,
  loja_nome text,
  usuario text,          -- parte antes do @ do e-mail
  codigo text not null,  -- ex.: pedido, limite, ia, app_json, foto_celular, cardapio_cortado
  detalhe text,
  tamanho int,           -- tamanho das instruções mandadas para a IA
  imagem boolean,
  versao text,
  papel text
);
create index if not exists erros_leitura_quando on erros_leitura (quando desc);
alter table erros_leitura enable row level security;
drop policy if exists erros_le on erros_leitura;
create policy erros_le on erros_leitura for select using (exists (select 1 from admins a where a.user_id = auth.uid()));
-- (sem policy de insert: só a função grava)

-- A função "ler" apaga os registros com mais de 90 dias.

-- Cadastrar o admin (troque o e-mail pelo da sua conta de dono):
-- insert into admins (user_id) select id from auth.users where email = 'SEU-EMAIL' on conflict do nothing;
