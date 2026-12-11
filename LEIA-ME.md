# Bateu Caixa — sistema de gestão para lanchonetes

É o protótipo da Thakuma transformado em produto. Cada lanchonete cria a própria conta, e os dados de uma não aparecem para outra.

## Endereços (montado em 07/12/2026)

- **App:** https://bateucaixa.com.br (demonstração: https://bateucaixa.com.br/?demo). Endereço antigo: https://jacksonsobrinho78.github.io/caixa-certo/
- **Supabase:** projeto `Bateu Caixa` (antes `caixa-certo`; id `xtjzvgfsmlgqsvhmcgla`, região São Paulo), dentro da organização Chama o Parça.
- **Código:** https://github.com/jacksonsobrinho78/caixa-certo.

**Para publicar uma mudança no app**, rode na pasta do projeto:

```
git add -A; git commit -m "mudança"; git push; git subtree push --prefix app origin gh-pages
```

## O que tem na pasta

| Pasta / arquivo | Para que serve |
|---|---|
| `app/` | O app em si: páginas, telas e lógica. Funciona no celular e pode ser instalado na tela inicial. |
| `app/config.js` | Onde vão o endereço e a chave pública do Supabase. **É o único arquivo que você precisa editar.** |
| `supabase/banco.sql` | Cria as tabelas e as regras que separam os dados de cada lanchonete. |
| `supabase/functions/ler/` | A função que chama a IA. A chave da IA fica guardada no servidor, nunca no celular. |

## O que funciona

- **Contas:** cada lanchonete cria a sua com e-mail e senha, e tem "Esqueci a senha". O nome da lanchonete aparece no topo e na mensagem do motoboy.
- **Teste grátis:** 30 dias, com uma faixa no topo mostrando quantos dias faltam.
- **Pausar um cliente:** dá para pausar quem não pagou, sem mexer em código.
- **Lançamento de vendas e despesas:** por texto, pelo microfone do celular (grátis) ou por foto do papel (IA).
- **Modo simples, sem IA:** entende frases como "25 x-burguer, 12 x-salada, paguei 50 de gás" sem gastar nada.
- **Cardápio por foto:** lê o cardápio de uma foto e já cadastra os itens com preço.
- **Telas que vieram do protótipo:**
  - painel com lucro e margem real;
  - gráficos;
  - margem por item e preço sugerido;
  - funcionários com botão "Trabalhou", que lança a diária;
  - fechamento de caixa;
  - motoboy por bairro, com mensagem pronta para o WhatsApp e acerto.
- **Acesso de funcionário:** o dono libera pelo e-mail, no cartão "Acesso de funcionários", e a pessoa cria a conta com esse e-mail.
  - O funcionário **só** lança vendas e despesas, vê o total de vendas e faz o fechamento do caixa.
  - Ele **não vê** custos, despesas, lucro, margem, diárias, o cardápio para editar nem o motoboy.
  - O bloqueio é feito no servidor: esses dados nem chegam ao celular dele. O custo de cada item fica separado do cardápio, na coleção `custos`.
  - Na demonstração, o botão "Ver como funcionário" mostra como fica.
- **Demonstração sem conta:** abra o endereço com `?demo` no final. É útil para mostrar o app a outra lanchonete.

## Custos

| Item | Custo |
|---|---|
| Supabase (banco e login) | Plano gratuito. Ele pausa o projeto se ficar 7 dias sem nenhum acesso. |
| GitHub Pages (hospedagem) | Grátis. |
| IA (Claude Haiku 5.5) | US$ 0,10 por milhão de tokens de entrada e US$ 0,50 de saída. Uma foto sai por menos de 1 centavo de real. |

- O **limite de leituras por IA** é de 40 por lanchonete por dia (coluna `limite_leituras`). Isso protege o seu bolso.
- O **microfone** é o do próprio celular e não custa nada.

## Como colocar no ar (uma vez só)

### 1. Banco (Supabase)
1. Em supabase.com, crie um **projeto novo** (não use o do Chama o Parça). Região: São Paulo (`sa-east-1`).
2. Abra **SQL Editor > New query**, cole todo o `supabase/banco.sql` e clique em **Run**.
3. Em **Authentication > URL Configuration**, coloque em **Site URL** o endereço onde o app vai ficar (passo 3).
4. Em **Project Settings > API**, copie a **Project URL** e a **anon public key** para o `app/config.js`.

### 2. IA (Anthropic)
1. Em platform.claude.com, crie uma conta (é separada do claude.ai), coloque uns US$ 5 de crédito e crie uma **API key**.
2. No Supabase, abra **Edge Functions > Secrets** e adicione `ANTHROPIC_API_KEY` com essa chave.
3. Em **Edge Functions > Deploy a new function > Via editor**, crie a função com o nome `ler` e cole o conteúdo de `supabase/functions/ler/index.ts`.
   - Deixe ligado o **"Verify JWT"**: só quem está logado consegue usar a IA.
   - Pelo terminal o resultado é o mesmo: `npx supabase functions deploy ler --project-ref <id-do-projeto>`.
4. Na Anthropic, defina um **limite de gasto mensal** (Settings > Limits), por exemplo US$ 10.

### 3. Hospedagem (GitHub Pages)
Faça igual ao Chama o Parça:
1. Crie um repositório e envie o conteúdo da pasta `app/`.
2. Ligue o **Pages**.

O endereço fica parecido com `https://<seu-usuario>.github.io/<repositorio>/`.

## Como administrar os clientes

Tudo é feito no Supabase, em **Table Editor > lojas**:

| Para fazer isto | Mude esta coluna |
|---|---|
| Liberar como cliente pago | `plano` = `pago` |
| Pausar quem não pagou (o app avisa e a IA para de funcionar) | `ativa` = `false` |
| Dar mais dias de teste | `teste_ate` |
| Aumentar o limite de leituras | `limite_leituras` |

## O que ainda falta (fica para depois)

- **Cobrança automática** (Pix ou cartão por assinatura). Na fase de teste, o controle é manual pela tabela `lojas`.
- **Atualização ao vivo entre dois celulares.** Hoje o app busca os dados de novo quando você volta para ele.
- **Termos de uso e política de privacidade (LGPD)** antes de cobrar.
- **Nome definitivo e busca no INPI.**

## Publicar uma versão nova
Use `./publicar.sh "o que mudou"` (no Git Bash). Ele sobe o número da versão, roda o teste automático
(`node testes/teste-leitura.mjs`) e só publica se tudo passar.

## Falhas de leitura (suporte)
- As instruções da IA são montadas em `app/leitura.js`. Cardápio grande é encolhido sozinho para ficar abaixo de 38 mil letras (o servidor aceita 40 mil).
- Toda falha de leitura (no servidor ou no celular) fica na tabela `erros_leitura` (`supabase/erros-leitura.sql`).
- Quem está na tabela `admins` vê no topo do app um aviso com as falhas das últimas 24 h de todas as lojas.
