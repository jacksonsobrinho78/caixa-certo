// Função "ler": recebe o texto/foto do dono, confere login e limite do dia,
// e pede para a IA (Claude Haiku 5.5, o modelo mais barato) devolver o JSON.
// A chave da Anthropic fica guardada no Supabase (secret ANTHROPIC_API_KEY), nunca no app.
import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

const anthropic = new Anthropic(); // lê ANTHROPIC_API_KEY
const URL_ = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const adm = createClient(URL_, SERVICE);

// Registro de falhas (tabela erros_leitura): o suporte vê no app antes do cliente reclamar. Nunca derruba a leitura.
type Ctx = { loja?: string; nome?: string; usuario?: string; tamanho?: number; imagem?: boolean };
const corta = (v: unknown, n: number) => (v == null ? null : String(v).slice(0, n));
async function registra(c: Ctx, codigo: string, detalhe?: unknown, extra: Record<string, unknown> = {}) {
  try {
    await adm.from("erros_leitura").insert({
      loja_id: c.loja ?? null, loja_nome: corta(c.nome, 80), usuario: corta(c.usuario, 60), codigo: corta(codigo, 40),
      detalhe: corta(detalhe, 600), tamanho: Number.isFinite(c.tamanho) ? c.tamanho : null, imagem: c.imagem ?? null,
      versao: corta(extra.versao, 20), papel: corta(extra.papel, 20),
    });
    if (Math.random() < 0.05) await adm.from("erros_leitura").delete().lt("quando", new Date(Date.now() - 90 * 864e5).toISOString());
  } catch (e) { console.error("registra", e); }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: "metodo" }, 405);

  // 1. Quem é e qual a loja
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: { user } } = token ? await adm.auth.getUser(token) : { data: { user: null } };
  if (!user) return json({ erro: "login" }, 401);
  const c: Ctx = { usuario: (user.email ?? "").split("@")[0] };
  const { data: vinc } = await adm.from("membros").select("loja_id").eq("user_id", user.id).limit(1).maybeSingle();
  if (!vinc) { await registra(c, "sem_loja"); return json({ erro: "sem_loja" }, 403); }
  c.loja = vinc.loja_id;
  const { data: loja } = await adm.from("lojas").select("nome, ativa, limite_leituras").eq("id", vinc.loja_id).single();
  c.nome = loja?.nome;
  if (!loja?.ativa) { await registra(c, "bloqueada"); return json({ erro: "bloqueada" }, 403); }

  // 2. Pedido
  let body: { prompt?: unknown; imagem?: unknown; imagens?: unknown; relato?: Record<string, unknown> };
  try { body = await req.json(); } catch { await registra(c, "pedido", "corpo não é JSON"); return json({ erro: "pedido" }, 400); }
  // O app também manda as falhas que acontecem no celular (foto que não abre, resposta estranha da IA)
  if (body.relato && typeof body.relato === "object") {
    const r = body.relato;
    await registra({ ...c, tamanho: Number(r.tamanho), imagem: !!r.imagem }, String(r.codigo ?? "app"), r.detalhe, r);
    return json({ ok: true });
  }
  const prompt = typeof body.prompt === "string" ? body.prompt : "";
  // Uma foto (imagem) ou até 5 de uma vez (imagens): o cardápio vai uma vez só para todas
  const imagens = (Array.isArray(body.imagens) ? body.imagens : [body.imagem]).filter((x): x is string => typeof x === "string" && x.length > 0);
  c.tamanho = prompt.length; c.imagem = imagens.length > 0;
  // O app monta no máximo 38 mil letras (leitura.js); acima de 40 mil é recusado
  if (!prompt || prompt.length > 40000) { await registra(c, "pedido", "instruções com " + prompt.length + " letras"); return json({ erro: "pedido" }, 400); }
  if (imagens.length > 5) { await registra(c, "pedido", imagens.length + " fotos de uma vez"); return json({ erro: "pedido" }, 400); }
  const grande = imagens.find((x) => x.length > 4_000_000);
  if (grande) { await registra(c, "foto_grande", Math.round(grande.length / 1024) + " KB"); return json({ erro: "foto_grande" }, 413); }

  // 3. Limite do dia (controla o custo)
  const { data: ok } = await adm.rpc("contar_leitura", { p_loja: vinc.loja_id, p_limite: loja.limite_leituras });
  if (!ok) { await registra(c, "limite", "limite do dia: " + loja.limite_leituras); return json({ erro: "limite" }, 429); }

  // 4. IA
  // As instruções e o cardápio (antes de §PEDIDO§) são iguais em toda leitura da loja: ficam guardados na Anthropic
  // por 5 minutos (cache) e a releitura sai ~90% mais barata. Depois vêm as fotos e o que o dono mandou.
  const content: Anthropic.ContentBlockParam[] = [];
  const fotos = imagens.map((data) => ({ type: "image" as const, source: { type: "base64" as const, media_type: "image/jpeg" as const, data } }));
  const corte = prompt.indexOf("§PEDIDO§");
  if (corte > 0) content.push({ type: "text", text: prompt.slice(0, corte), cache_control: { type: "ephemeral" } }, ...fotos, { type: "text", text: prompt.slice(corte + 8) });
  else content.push(...fotos, { type: "text", text: prompt });
  try {
    const r = await anthropic.messages.create({
      model: "claude-haiku-5-5",
      max_tokens: imagens.length > 1 ? 16000 : 8000,
      output_config: { effort: "low" },
      system: "Você organiza anotações de uma lanchonete brasileira. Responda somente com o JSON pedido, sem texto antes ou depois.",
      messages: [{ role: "user", content }],
    });
    console.log("uso", imagens.length, "fotos", JSON.stringify(r.usage));
    if (r.stop_reason === "refusal") { await registra(c, "recusado"); return json({ erro: "recusado" }, 422); }
    if (r.stop_reason === "max_tokens") await registra(c, "resposta_cortada", "a resposta passou do limite (" + imagens.length + " fotos)");
    const texto = r.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    return json({ texto });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) { await registra(c, "ocupado", e.message); return json({ erro: "ocupado" }, 503); }
    if (e instanceof Anthropic.APIError) { console.error("anthropic", e.status, e.message); await registra(c, "ia", e.status + " " + e.message); return json({ erro: "ia" }, 502); }
    console.error(e);
    await registra(c, "ia", String(e));
    return json({ erro: "ia" }, 502);
  }
});
