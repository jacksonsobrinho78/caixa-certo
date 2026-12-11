// Camada de dados: o app fala sempre com "db" (collection/doc/onSnapshot),
// e aqui escolhemos onde guardar — Supabase (de verdade) ou o próprio celular (demonstração).
(function () {
  const erro = (m) => Object.assign(new Error(m), { code: m });
  const novoId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/-/g, '').slice(0, 20);
  const copia = (o) => JSON.parse(JSON.stringify(o));

  function criarDB(backend) {
    const cache = {}, subs = {}, carregando = {};
    const parte = (p) => { const i = p.indexOf('/'); return [p.slice(0, i), p.slice(i + 1)]; };
    const garantir = (col) => carregando[col] || (carregando[col] = backend.carregar(col).then((d) => { cache[col] = d; }));
    const avisa = (col) => (subs[col] || []).forEach((f) => f());
    const snapCol = (col) => ({ metadata: { fromCache: false }, docs: Object.entries(cache[col] || {}).map(([id, d]) => ({ id, data: () => d })) });
    return {
      collection(col) {
        return {
          onSnapshot(cb, falha) { const f = () => cb(snapCol(col)); (subs[col] = subs[col] || []).push(f); garantir(col).then(f, (e) => falha && falha(e)); },
          async add(o) { await garantir(col); const id = novoId(); await backend.salvar(col, id, o, true); cache[col][id] = copia(o); avisa(col); return { id }; }
        };
      },
      doc(p) {
        const [col, id] = parte(p);
        return {
          onSnapshot(cb, falha) { const f = () => { const d = cache[col] && cache[col][id]; cb({ exists: !!d, data: () => d }); }; (subs[col] = subs[col] || []).push(f); garantir(col).then(f, (e) => falha && falha(e)); },
          async set(o) { await garantir(col); await backend.salvar(col, id, o); cache[col][id] = copia(o); avisa(col); },
          async delete() { await garantir(col); await backend.apagar(col, id); delete cache[col][id]; avisa(col); }
        };
      },
      // Busca de novo uma coleção (ex.: mesas, que o dono e o caixa mexem ao mesmo tempo)
      async recarregarCol(col) { cache[col] = await backend.carregar(col); carregando[col] = Promise.resolve(); avisa(col); },
      // Busca de novo tudo o que já foi aberto (ex.: voltou ao app depois de lançar em outro celular)
      async recarregar() { for (const col of Object.keys(cache)) { cache[col] = await backend.carregar(col); avisa(col); } }
    };
  }

  function backendSupabase(sb, lojaId) {
    return {
      async carregar(col) {
        const out = {};
        for (let de = 0; ; de += 1000) {
          const { data, error } = await sb.from('docs').select('id,dados').eq('loja_id', lojaId).eq('colecao', col).range(de, de + 999);
          if (error) throw erro(error.code || 'leitura');
          data.forEach((r) => { out[r.id] = r.dados; });
          if (data.length < 1000) return out;
        }
      },
      async salvar(col, id, dados, novo) {
        const linha = { loja_id: lojaId, colecao: col, id, dados, atualizado_em: new Date().toISOString() };
        // registro novo = insert puro (funcionário pode lançar despesa sem poder lê-la)
        const { error } = novo ? await sb.from('docs').insert(linha) : await sb.from('docs').upsert(linha);
        if (error) throw erro(error.code || 'gravacao');
      },
      async apagar(col, id) {
        const { error } = await sb.from('docs').delete().match({ loja_id: lojaId, colecao: col, id });
        if (error) throw erro(error.code || 'apagar');
      }
    };
  }

  // ---------- Demonstração: dados de exemplo guardados só neste aparelho ----------
  const CHAVE = 'bateucaixa-demo-v1';
  function semente() {
    const ds = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const cardapio = {}, custos = {}, vendas = {}, despesas = {}, motodias = {};
    const itens = [
      ['Cachorro-quente simples', 'dog', 12, 4.2], ['Cachorro-quente duplo', 'dog', 18, 6.5],
      ['X-Burguer', 'lanche', 18, 6.8], ['X-Salada', 'lanche', 21, 7.9], ['X-Bacon', 'lanche', 25, 9.6], ['X-Tudo', 'lanche', 32, 13.5],
      ['Combo X-Salada + batata + refri', 'combo', 34, 13.2], ['Batata frita porção', 'porcao', 22, 6.5], ['Fritas com cheddar e bacon', 'porcao', 32, 11.8],
      ['Refrigerante lata', 'bebida', 6, 3.1], ['Refrigerante 2 litros', 'bebida', 14, 8.4], ['Suco natural', 'bebida', 9, 3.2], ['Água', 'bebida', 4, 1.4],
      ['Brigadeiro', 'doce', 4, 1.1]
    ];
    itens.forEach(([nome, cat, preco, custo], i) => { cardapio['c' + i] = { nome, cat, preco }; custos['c' + i] = { custo }; });
    const pesos = [2, 3, 5, 6, 4, 2, 2, 3, 1, 9, 2, 2, 2, 3];
    for (let k = 13; k >= 0; k--) {
      const d = new Date(); d.setDate(d.getDate() - k); const dia = ds(d), fim = [0, 5, 6].includes(d.getDay()) ? 1.6 : 1;
      if (d.getDay() === 2) continue; // fechado às terças
      const lista = itens.map(([nome, cat, preco], i) => ({ nome, cat, preco, qtd: Math.max(0, Math.round(pesos[i] * fim * (0.7 + ((k * 7 + i * 3) % 6) / 10))) })).filter((x) => x.qtd);
      vendas['v' + k] = { data: dia, ts: d.getTime(), texto: '', itens: lista, total: lista.reduce((s, x) => s + x.qtd * x.preco, 0) };
      despesas['f' + k] = { data: dia, tipo: 'Funcionário', descricao: 'Diária – Ana', valor: 100, ts: d.getTime() };
      if (k % 3 === 0) despesas['i' + k] = { data: dia, tipo: 'Insumos / mercado', descricao: 'Pão, carne e queijo', valor: 180 + k * 7, ts: d.getTime() };
      if (k % 5 === 0) despesas['e' + k] = { data: dia, tipo: 'Embalagens', descricao: 'Caixinhas e sacos', valor: 65, ts: d.getTime() };
      if (k < 6) motodias[dia] = { data: dia, diaria: 60, ifood: 40 + k * 3, obs: '', entregas: [{ b: 'Centro', q: 4 + (k % 3), t: 5 }, { b: 'Bairro Norte', q: 2, t: 7 }], ts: d.getTime() };
    }
    return {
      cardapio, custos, vendas, despesas, motodias, motopag: {}, fechamentos: {},
      cfg: { geral: { meta: 65, troco: 200 }, equipe: { pessoas: [{ nome: 'Ana', diaria: 100 }] } },
      moto: { config: { diaria: 60, bairros: [{ nome: 'Centro', taxa: 5 }, { nome: 'Bairro Norte', taxa: 7 }, { nome: 'Bairro Sul', taxa: 7 }, { nome: 'Fora da cidade', taxa: 12 }] } }
    };
  }
  function backendDemo() {
    let tudo;
    try { tudo = JSON.parse(localStorage.getItem(CHAVE) || 'null'); } catch (e) { tudo = null; }
    if (!tudo) tudo = semente();
    const grava = () => { try { localStorage.setItem(CHAVE, JSON.stringify(tudo)); } catch (e) { /* sem espaço ou modo privado: segue só na memória */ } };
    grava();
    return {
      async carregar(col) { return copia(tudo[col] || {}); },
      async salvar(col, id, o) { (tudo[col] = tudo[col] || {})[id] = copia(o); grava(); },
      async apagar(col, id) { if (tudo[col]) delete tudo[col][id]; grava(); }
    };
  }
  // Na demonstração, imita o que o servidor bloqueia para funcionário (as mesmas regras do banco.sql)
  const funcLe = (c, i) => ['cardapio', 'vendas', 'fechamentos', 'vales', 'mesas'].includes(c) || (c === 'cfg' && i === 'geral');
  function comoFuncionario(b) {
    return Object.assign({}, b, {
      async carregar(col) { const t = await b.carregar(col), o = {}; Object.keys(t).forEach(i => { if (funcLe(col, i)) o[i] = t[i]; }); return o; }
    });
  }
  const zerarDemo = () => { try { localStorage.removeItem(CHAVE); } catch (e) {} };

  // ---------- IA pela função "ler" do Supabase ----------
  const blob64 = (b) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(b); });
  function iaSupabase(sb) {
    const f = async (prompt, op = {}) => {
      const fotos = await Promise.all((op.images || []).filter(Boolean).map(blob64));
      const corpo = fotos.length > 1 ? { prompt, imagens: fotos } : { prompt, imagem: fotos[0] || null };
      const { data, error } = await sb.functions.invoke('ler', { body: corpo });
      if (error) { let c = 'ia'; try { c = (await error.context.json()).erro || c; } catch (e) {} throw erro(c); }
      return { text: String(data && data.texto || '') };
    };
    f.limits = async () => ({ images: true });
    return f;
  }

  // ---------- Microfone do navegador (grátis) ----------
  function ditado() {
    const R = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!R) return null;
    let rec = null, fp = () => {}, ff = () => {}, fs = () => {};
    return {
      onPartial(f) { fp = f; }, onFinal(f) { ff = f; }, onState(f) { fs = f; },
      async start() {
        rec = new R(); rec.lang = 'pt-BR'; rec.interimResults = true; rec.continuous = true;
        rec.onresult = (e) => { let parc = ''; for (let i = e.resultIndex; i < e.results.length; i++) { const t = e.results[i][0].transcript; if (e.results[i].isFinal) ff({ text: t.trim() }); else parc += t; } fp({ text: parc }); };
        rec.onend = () => { fp({ text: '' }); fs({ state: 'idle' }); };
        rec.onerror = () => { fs({ state: 'idle' }); };
        rec.start(); fs({ state: 'listening' });
      },
      async stop() { if (rec) rec.stop(); }
    };
  }

  window.Dados = { criarDB, backendSupabase, backendDemo, comoFuncionario, zerarDemo, iaSupabase, ditado };
})();
