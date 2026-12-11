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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: "metodo" }, 405);

  // 1. Quem é e qual a loja
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: { user } } = token ? await adm.auth.getUser(token) : { data: { user: null } };
  if (!user) return json({ erro: "login" }, 401);
  const { data: vinc } = await adm.from("membros").select("loja_id").eq("user_id", user.id).limit(1).maybeSingle();
  if (!vinc) return json({ erro: "sem_loja" }, 403);
  const { data: loja } = await adm.from("lojas").select("ativa, limite_leituras").eq("id", vinc.loja_id).single();
  if (!loja?.ativa) return json({ erro: "bloqueada" }, 403);

  // 2. Pedido
  let body: { prompt?: unknown; imagem?: unknown };
  try { body = await req.json(); } catch { return json({ erro: "pedido" }, 400); }
  const prompt = typeof body.prompt === "string" ? body.prompt : "";
  const imagem = typeof body.imagem === "string" ? body.imagem : null;
  if (!prompt || prompt.length > 40000) return json({ erro: "pedido" }, 400); // cardápio grande + regras passam de 15 mil letras
  if (imagem && imagem.length > 4_000_000) return json({ erro: "foto_grande" }, 413);

  // 3. Limite do dia (controla o custo)
  const { data: ok } = await adm.rpc("contar_leitura", { p_loja: vinc.loja_id, p_limite: loja.limite_leituras });
  if (!ok) return json({ erro: "limite" }, 429);

  // 4. IA
  const content: Anthropic.ContentBlockParam[] = [];
  if (imagem) content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: imagem } });
  content.push({ type: "text", text: prompt });
  try {
    const r = await anthropic.messages.create({
      model: "claude-haiku-5-5",
      max_tokens: 8000,
      output_config: { effort: "low" },
      system: "Você organiza anotações de uma lanchonete brasileira. Responda somente com o JSON pedido, sem texto antes ou depois.",
      messages: [{ role: "user", content }],
    });
    if (r.stop_reason === "refusal") return json({ erro: "recusado" }, 422);
    const texto = r.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    return json({ texto });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json({ erro: "ocupado" }, 503);
    if (e instanceof Anthropic.APIError) { console.error("anthropic", e.status, e.message); return json({ erro: "ia" }, 502); }
    console.error(e);
    return json({ erro: "ia" }, 502);
  }
});
