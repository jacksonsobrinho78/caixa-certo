// Lógica do app. A parte de caixa/motoboy veio do protótipo da Thakuma;
// o que mudou: login, uma loja por conta, nome da loja no lugar do nome fixo,
// IA pela função "ler" e microfone do navegador.
(function () {
const $ = s => document.querySelector(s);
// ---------- campos de valor em reais ----------
// Valor aceita vírgula ou ponto ("12,50", "12.50", "1.234,50") e zero aparece vazio.
const numBR = v => { let t = String(v == null ? '' : v).trim().replace(/[^\d.,-]/g, ''); if (!t) return 0;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.'); else if ((t.match(/\./g) || []).length > 1) t = t.replace(/\./g, '');
  const n = parseFloat(t); return isFinite(n) ? n : 0; };
const vBR = n => !+n ? '' : +n % 1 ? (+n).toFixed(2).replace('.', ',') : String(+n);
// Os campos marcados com data-rs mostram "7,50" para a pessoa, mas o resto do app lê "7.5" pelo .value de sempre.
(() => { const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  Object.defineProperty(HTMLInputElement.prototype, 'value', { configurable: true, enumerable: d.enumerable,
    get() { const v = d.get.call(this); if (!this.dataset || !('rs' in this.dataset) || String(v).trim() === '') return v; return String(numBR(v)); },
    set(x) { if (!this.dataset || !('rs' in this.dataset)) return d.set.call(this, x); d.set.call(this, x == null || x === '' ? '' : vBR(numBR(x))); } }); })();
const CFG = window.CONFIG || {};
const PROD = CFG.NOME_PRODUTO || 'Bateu Caixa';
document.title = PROD;
document.querySelectorAll('.nomeProd').forEach(e => { e.textContent = PROD; });
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});

let sb = null, iniciado = false;
const VERSAO = 'v57'; // acompanhe o número do sw.js
const tela = t => { ['carregando', 'telaLogin', 'telaLoja', 'app'].forEach(id => { $('#' + id).hidden = id !== t; }); };
const lgAviso = t => { $('#lgAviso').textContent = t; };
const brD = s => { const p = String(s || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : s; };

async function boot() {
  const q = new URLSearchParams(location.search);
  if (q.has('demo')) return entrarDemo();
  if (!CFG.SUPABASE_URL || !window.supabase) {
    tela('telaLogin'); $('#lgCampos').hidden = true;
    lgAviso('Servidor ainda não configurado. Use a demonstração.'); return;
  }
  sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);
  sb.auth.onAuthStateChange(async ev => {
    if (ev === 'PASSWORD_RECOVERY') {
      const s = prompt('Digite a nova senha (mínimo 6 letras ou números):');
      if (s && s.length >= 6) { const { error } = await sb.auth.updateUser({ password: s }); alert(error ? 'Não consegui trocar a senha.' : 'Senha trocada!'); }
    }
  });
  // Se o login não responder em 8 s, mostra a tela de entrar em vez de ficar em branco
  const r = await comPrazo(sb.auth.getSession().catch(() => null), 8000);
  const session = r && r !== 'prazo' && r.data ? r.data.session : null;
  if (r === 'prazo') { limpaLogin(); tela('telaLogin'); return lgAviso('A conexão demorou. Entre de novo.'); }
  if (session) abrirLoja().catch(() => { tela('telaLogin'); lgAviso('Não consegui abrir sua conta. Verifique a internet e tente de novo.'); });
  else tela('telaLogin');
}

let modoCriar = false;
function modoLogin(criar) {
  modoCriar = criar;
  $('#lgTit').textContent = criar ? 'Criar conta' : 'Entrar';
  $('#lgBtn').textContent = criar ? 'Criar minha conta' : 'Entrar';
  $('#lgRepBox').hidden = !criar; $('#lgDica').hidden = !criar; $('#lgEsqueci').hidden = criar;
  $('#lgPerg').textContent = criar ? 'Já tem conta?' : 'Ainda não tem conta?';
  $('#lgTroca').textContent = criar ? 'Entrar na minha conta' : 'Criar conta grátis';
  $('#lgSenha').autocomplete = criar ? 'new-password' : 'current-password';
  $('#lgSenha2').value = ''; lgAviso(''); $('#lgEmail').focus();
}
$('#lgTroca').onclick = () => modoLogin(!modoCriar);
$('#lgOlho').onclick = () => {
  const ver = $('#lgSenha').type === 'password';
  ['#lgSenha', '#lgSenha2'].forEach(q => { $(q).type = ver ? 'text' : 'password'; });
  $('#lgOlho').textContent = ver ? 'Esconder' : 'Mostrar';
  $('#lgOlho').setAttribute('aria-pressed', String(ver));
  $('#lgOlho').setAttribute('aria-label', ver ? 'Esconder senha' : 'Mostrar senha');
};
if (new URLSearchParams(location.search).has('criar')) modoLogin(true);

$('#lgForm').addEventListener('submit', async e => {
  e.preventDefault();
  const criar = modoCriar;
  const email = $('#lgEmail').value.trim(), senha = $('#lgSenha').value;
  if (!/^\S+@\S+\.\S+$/.test(email)) return lgAviso('Digite um e-mail válido.');
  if (senha.length < 6) return lgAviso('A senha precisa ter pelo menos 6 letras ou números.');
  if (criar && senha !== $('#lgSenha2').value) return lgAviso('As duas senhas estão diferentes. Toque em Mostrar para conferir.');
  const bts = document.querySelectorAll('#lgForm button'); bts.forEach(b => { b.disabled = true; });
  lgAviso(criar ? 'Criando conta…' : 'Entrando…');
  try {
    if (criar) {
      const { data, error } = await sb.auth.signUp({ email, password: senha, options: { emailRedirectTo: location.origin + location.pathname } });
      if (error) return lgAviso(/registered|already/i.test(error.message) ? 'Esse e-mail já tem conta. Toque em "Entrar na minha conta".'
        : /rate|limit/i.test(error.message) ? 'Muitas tentativas agora. Espere alguns minutos e tente de novo.'
        : 'Não consegui criar a conta. Tente de novo em alguns minutos.');
      if (!data.session) { modoLogin(false); $('#lgEmail').value = email; return lgAviso('Pronto! Enviamos um link para ' + email + '. Abra o e-mail (veja também Spam e Promoções), toque no link e depois entre aqui.'); }
    } else {
      const { error } = await sb.auth.signInWithPassword({ email, password: senha });
      if (error) return lgAviso(/confirm/i.test(error.message) ? 'Confirme o e-mail primeiro (veja a caixa de entrada, Spam e Promoções).' : 'E-mail ou senha errados.');
    }
    lgAviso(''); abrirLoja();
  } catch (err) { lgAviso('Sem conexão. Tente de novo.'); }
  finally { bts.forEach(b => { b.disabled = false; }); }
});
$('#lgEsqueci').onclick = async () => {
  const email = $('#lgEmail').value.trim();
  if (!/^\S+@\S+\.\S+$/.test(email)) return lgAviso('Digite seu e-mail acima e toque de novo em "Esqueci a senha".');
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  lgAviso(error ? 'Não consegui enviar. Tente mais tarde.' : 'Se o e-mail tiver conta, chega um link para trocar a senha.');
};
$('#lgDemo').onclick = () => { location.search = '?demo'; };
// Sair: apaga o login só neste aparelho, sem esperar o servidor (antes travava esperando a resposta)
const limpaLogin = () => { try { Object.keys(localStorage).filter(k => /^sb-.*-auth-token/.test(k)).forEach(k => localStorage.removeItem(k)); } catch (e) {} };
const comPrazo = (p, ms) => Promise.race([p, new Promise(ok => setTimeout(() => ok('prazo'), ms))]);
document.querySelectorAll('.sair').forEach(b => { b.onclick = async () => {
  b.disabled = true; b.textContent = 'Saindo…';
  if (sb && !new URLSearchParams(location.search).has('demo')) { await comPrazo(sb.auth.signOut({ scope: 'local' }).catch(() => {}), 2500); limpaLogin(); }
  location.replace(location.pathname);
}; });

async function abrirLoja() {
  let { data: vs, error } = await sb.from('membros').select('loja_id,papel').limit(1);
  if (error) { tela('telaLogin'); return lgAviso('Não consegui abrir sua conta. Tente de novo.'); }
  if (!vs.length) { // foi convidado como funcionário?
    const { data: lj } = await sb.rpc('aceitar_convite');
    if (lj) ({ data: vs } = await sb.from('membros').select('loja_id,papel').limit(1));
  }
  if (!vs || !vs.length) { tela('telaLoja'); $('#ljNome').focus(); return; }
  const papel = vs[0].papel;
  const { data: ls } = await sb.from('lojas').select('id,nome,ativa,plano,teste_ate').eq('id', vs[0].loja_id).limit(1);
  if (!ls || !ls.length) { tela('telaLogin'); return lgAviso('Não consegui abrir sua conta. Tente de novo.'); }
  const l = ls[0];
  if (!l.ativa) { tela('telaLogin'); $('#lgCampos').hidden = true; return lgAviso('Sua conta está pausada. Fale com o suporte para reativar.'); }
  let aviso = '';
  if (l.plano === 'teste' && papel === 'dono') {
    const dias = Math.ceil((new Date(l.teste_ate + 'T23:59') - new Date()) / 864e5);
    aviso = dias >= 0 ? `Teste grátis: faltam ${dias} dia${dias === 1 ? '' : 's'} (até ${brD(l.teste_ate)})` : 'Seu teste grátis acabou. Fale com a gente para continuar.';
  }
  const equipeApi = {
    listar: async () => { const { data, error } = await sb.rpc('listar_equipe'); if (error) throw error; return data || []; },
    convidar: async e => { const { data, error } = await sb.rpc('convidar', { p_email: e }); if (error) throw error; return data; },
    remover: async e => { const { error } = await sb.rpc('remover_acesso', { p_email: e }); if (error) throw error; }
  };
  const { data: us } = await sb.auth.getUser(), quem = String(us && us.user && us.user.email || '').split('@')[0];
  const suporte = {
    relatar: o => sb.functions.invoke('ler', { body: { relato: o } }).catch(() => {}),
    // Sugestão ou pedido de ajuda: vai para o suporte (tabela erros_leitura, código "sugestao")
    sugerir: async o => { const { error } = await sb.functions.invoke('ler', { body: { relato: Object.assign({ codigo: 'sugestao' }, o) } }); if (error) throw error; },
    sugestoes: async () => { const { data } = await sb.from('erros_leitura').select('*').eq('codigo', 'sugestao').gte('quando', new Date(Date.now() - 90 * 864e5).toISOString()).order('quando', { ascending: false }).limit(100); return data || []; },
    souAdmin: async () => { const { data } = await sb.from('admins').select('user_id').limit(1); return !!(data && data.length); },
    erros: async () => { const { data, error } = await sb.from('erros_leitura').select('*').gte('quando', new Date(Date.now() - 7 * 864e5).toISOString()).order('quando', { ascending: false }).limit(200); if (error) throw error; return data || []; }
  };
  iniciarApp({ db: Dados.criarDB(Dados.backendSupabase(sb, l.id)), S: Dados.iaSupabase(sb), nome: l.nome, aviso, papel, equipeApi, quem, suporte });
}
$('#ljForm').addEventListener('submit', async e => {
  e.preventDefault();
  const nome = $('#ljNome').value.trim();
  if (nome.length < 2) return void ($('#ljAviso').textContent = 'Digite o nome da lanchonete.');
  $('#ljAviso').textContent = 'Criando…';
  const { error } = await sb.rpc('criar_loja', { p_nome: nome });
  if (error) return void ($('#ljAviso').textContent = 'Não consegui criar. Tente de novo.');
  abrirLoja();
});

function entrarDemo() {
  const func = new URLSearchParams(location.search).has('func'), b = Dados.backendDemo();
  iniciarApp({ db: Dados.criarDB(func ? Dados.comoFuncionario(b) : b), S: null, nome: 'Lanchonete Exemplo', papel: func ? 'funcionario' : 'dono',
    aviso: 'Demonstração' + (func ? ' — vendo como FUNCIONÁRIO' : '') + ': dados de exemplo, guardados só neste aparelho.', demo: true });
}

// =====================================================================
function iniciarApp(ctx) {
if (iniciado) return; iniciado = true;
tela('app');
const NOME = ctx.nome, DONO = ctx.papel !== 'funcionario', QUEM = ctx.quem || (DONO ? 'Dono' : 'Funcionário');
document.body.classList.toggle('func', !DONO);
$('#nomeLoja').textContent = NOME;
document.title = NOME + ' – ' + PROD;
if (ctx.aviso) { const f = $('#faixa'); f.hidden = false; f.textContent = ctx.aviso;
  if (ctx.demo) { const bt = (t, fn) => { const b = document.createElement('button'); b.textContent = t; b.className = 'gho'; b.style.cssText = 'min-height:32px;margin:4px 0 0 10px;font-size:13px'; b.onclick = fn; f.append(b); };
    bt(DONO ? 'Ver como funcionário' : 'Ver como dono', () => { location.search = DONO ? '?demo&func' : '?demo'; });
    bt('Recomeçar exemplo', () => { Dados.zerarDemo(); location.reload(); }); } }

// Suporte (só para quem está na tabela admins): aviso das falhas de leitura de todas as lojas
const COD_ERR = { pedido: 'pedido recusado (grande demais)', foto_grande: 'foto grande demais', limite: 'limite do dia acabou', ia: 'IA fora do ar', ocupado: 'IA ocupada',
  recusado: 'IA recusou', resposta_cortada: 'resposta cortada', bloqueada: 'conta pausada', sem_loja: 'usuário sem loja', foto_celular: 'celular não abriu a foto',
  app_json: 'resposta da IA estranha', app_ia: 'sem resposta (internet?)', cardapio_agrupado: 'cardápio grande (agrupado)', cardapio_parecidos: 'cardápio grande (só parecidos)', cardapio_cortado: 'cardápio cortado!', sugestao: '💬 sugestão' };
async function suporteErros() {
  if (!ctx.suporte || !DONO) return;
  try { if (!(await ctx.suporte.souAdmin())) return;
    const es = (await ctx.suporte.erros()).filter(e => e.codigo !== 'sugestao'), dia = es.filter(e => Date.now() - new Date(e.quando) < 864e5);
    const graves = dia.filter(e => !/^cardapio_(agrupado|parecidos)$/.test(e.codigo));
    const sg = await ctx.suporte.sugestoes().catch(() => []), sgNovas = sg.filter(e => Date.now() - new Date(e.quando) < 7 * 864e5).length;
    if (sg.length) { const ds = document.createElement('details'); ds.className = 'suporte';
      ds.innerHTML = `<summary>💬 ${sgNovas} sugest${sgNovas === 1 ? 'ão' : 'ões'} nos últimos 7 dias · ${sg.length} em 90 dias (suporte)</summary><ul>${sg.map(e => `<li><b>${new Date(e.quando).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</b> · ${esc(e.loja_nome || '?')} (${esc(e.usuario || '')}${e.papel ? ', ' + esc(e.papel) : ''})<br>${esc(e.detalhe || '')}</li>`).join('')}</ul>`;
      $('#faixa').after(ds); }
    if (!es.length) return;
    const linha = e => `<li><b>${new Date(e.quando).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</b> · ${esc(e.loja_nome || '?')} (${esc(e.usuario || '')}) · ${esc(COD_ERR[e.codigo] || e.codigo)}${e.imagem ? ' · foto' : ''}${e.tamanho ? ' · ' + e.tamanho + ' letras' : ''}${e.detalhe ? '<br><small>' + esc(e.detalhe) + '</small>' : ''}</li>`;
    const d = document.createElement('details'); d.className = 'suporte' + (graves.length ? ' ruim' : '');
    d.innerHTML = `<summary>${graves.length ? '⚠ ' + graves.length + ' falha' + (graves.length > 1 ? 's' : '') + ' de leitura nas últimas 24 h' : '✔ Sem falhas de leitura nas últimas 24 h'} · ${es.length} em 7 dias (suporte)</summary><ul>${es.slice(0, 60).map(linha).join('')}</ul>`;
    $('#faixa').after(d);
  } catch (e) { console.warn('suporte', e); }
}
setTimeout(suporteErros, 1500);
// Sugestões e ajuda: qualquer pessoa da loja (dono ou funcionário) escreve e manda para o suporte
$('#sugB').onclick = () => { $('#sugMsg').textContent = ''; $('#sugD').showModal(); $('#sugT').focus(); };
$('#sugX').onclick = () => $('#sugD').close();
$('#sugE').onclick = async () => { const t = $('#sugT').value.trim(), tipo = $('#sugD').querySelector('input[name=sugTp]:checked').value;
  if (t.length < 5) { $('#sugMsg').textContent = 'Escreva um pouco mais, para a gente entender.'; return; }
  if (!ctx.suporte || !ctx.suporte.sugerir) { $('#sugMsg').textContent = 'Na demonstração não dá para enviar. Na sua conta funciona.'; return; }
  $('#sugE').disabled = true; $('#sugMsg').textContent = 'Enviando…';
  try { await ctx.suporte.sugerir({ detalhe: '[' + tipo + '] ' + t, versao: VERSAO, papel: ctx.papel }); $('#sugT').value = ''; $('#sugMsg').textContent = 'Recebemos ✔ Obrigado! Vamos olhar com carinho.'; setTimeout(() => $('#sugD').open && $('#sugD').close(), 2500); }
  catch (e) { $('#sugMsg').innerHTML = 'Não consegui enviar. Verifique a internet ou mande por e-mail: <a href="mailto:bateucaixa@gmail.com">bateucaixa@gmail.com</a>'; }
  $('#sugE').disabled = false; };

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = n => (+n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const pad = n => String(n).padStart(2, '0');
const ds = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const hoje = () => ds(new Date());
const br = s => { const p = String(s || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] : esc(s); };
const nm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const CATS = { dog: 'Cachorro-quente', lanche: 'Hambúrgueres', combo: 'Combos', porcao: 'Porções', bebida: 'Bebidas', doce: 'Doces', outro: 'Outros' };
const TIPOS = { funcionario: 'Funcionário', motoboy: 'Motoboy', insumos: 'Insumos / mercado', aluguel: 'Aluguel', contas: 'Luz, água, gás', outros: 'Outros' };
const ERR_IA = { limite: 'Chegou no limite de leituras de hoje. Digite os itens ou tente amanhã.', bloqueada: 'Conta pausada: a leitura por IA está desligada.', ocupado: 'A leitura está ocupada agora. Tente de novo em instantes.', pedido: 'A leitura recusou o pedido (ficou grande demais). Me avise.',
  login: 'Seu login venceu: toque em Sair e entre de novo.', foto_grande: 'A foto ficou grande demais. Tire um print dela e mande o print.',
  recusado: 'A leitura não aceitou essa imagem.', sem_loja: 'Sua conta não está ligada a uma loja.', json: 'A leitura respondeu, mas não deu para entender a resposta. Tente de novo.' };
const relatar = o => { try { if (ctx.suporte) ctx.suporte.relatar(Object.assign({ versao: VERSAO, papel: ctx.papel }, o)); } catch (e) {} };
let db = ctx.db, S = ctx.S, DI = null, listening = false, menu = [], vendas = [], desp = [], per = 'hoje', pend = null, ultErr = null;
let mcfg = { diaria: 0, bairros: [], motoboys: null }, mraw = {}, mdiasAll = [], mpagsAll = [], mSel = 'm1', mdias = [], mpags = [], dia = null, mDirty = false, mQ = Promise.resolve(), mTm = null;
// cfg/geral: o funcionário também lê. Guarda meta, troco, e uma cópia dos bairros/taxas e do WhatsApp do motoboy
// (a aba Motoboy fica em moto/config, que o funcionário não vê). Sempre grava juntando com o que já existe.
let geral = {}, geralOk = false, mcfgOk = false;
const salvaGeral = patch => db.doc('cfg/geral').set(Object.assign({}, geral, patch));
const bairrosEnt = () => (DONO && mcfgOk ? mcfg.bairros : (Array.isArray(geral.bairros) ? geral.bairros : [])).filter(b => b && String(b.nome || '').trim());
// Motoboys: lista em moto/config (com diária) e cópia sem diária em cfg/geral para o funcionário.
// Lojas antigas tinham um motoboy só: ele é o "m1", e lançamentos sem motoboy ficam com ele (ou com o primeiro da lista).
const motoboys = () => { let l = DONO && mcfgOk ? mcfg.motoboys : geral.motoboys;
  l = (Array.isArray(l) ? l : []).filter(m => m && m.id && String(m.nome || '').trim());
  return l.length ? l : [{ id: 'm1', nome: 'Motoboy', zap: String(geral.zapMoto || ''), diaria: DONO ? +mcfg.diaria || 0 : +geral.diaria || 0 }]; };
const motoDe = id => { const l = motoboys(); return l.find(m => m.id === id) || l[0]; };
const motoV = x => motoDe(x.moto || 'm1').id;
const mId = (d, m) => m === 'm1' ? d : d + '_' + m;
const padraoMoto = () => { const v = localStorage.getItem('bc-moto'), l = motoboys(), pagos = l.filter(m => !m.sp); return pagos.some(m => m.id === v) ? v : (pagos[0] || l[0]).id; };
const zapNum = z => { let n = String(z || '').replace(/\D/g, ''); if (n && n.length <= 11) n = '55' + n; return n; };
function sincBairros() {
  if (!DONO || !geralOk || !mcfgOk) return;
  // Repasse e diária vão junto: o funcionário vê o acerto do motoboy do dia no fechamento do caixa (só leitura)
  const b = mcfg.bairros.filter(x => x && x.nome).map(x => ({ nome: String(x.nome), taxa: +x.taxa || 0, repasse: rep(x) }));
  const mg = Array.isArray(mcfg.motoboys) ? motoboys().map(m => ({ id: m.id, nome: String(m.nome), zap: String(m.zap || ''), diaria: +m.diaria || 0 })) : null;
  const p = {}; if (JSON.stringify(b) !== JSON.stringify(geral.bairros || [])) p.bairros = b;
  if (mg && JSON.stringify(mg) !== JSON.stringify(geral.motoboys || [])) { p.motoboys = mg; p.zapMoto = mg[0].zap; }
  if (!mg && (+mcfg.diaria || 0) !== +geral.diaria) p.diaria = +mcfg.diaria || 0;
  if (Object.keys(p).length) salvaGeral(p).catch(() => {});
}
const eTot = x => (Array.isArray(x.entregas) ? x.entregas : []).reduce((s, e) => s + (+e.q || 0) * (+e.t || 0), 0);
const mTot = x => (+x.diaria || 0) + (+x.ifood || 0) + eTot(x);
const msg = t => { $('#msg').textContent = t; };
$('#dt').value = hoje();
$('#hojeTxt').textContent = 'Caixa · ' + new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }) + (DONO ? '' : ' · acesso de funcionário');
const lbl = t => TIPOS[t] || String(t || 'Outros').trim() || 'Outros';
function catList() { const s = new Map(); [...Object.keys(TIPOS).filter(k => k !== 'motoboy').map(lbl), ...desp.map(d => lbl(d.tipo))].forEach(l => { if (nm(l) !== 'motoboy' && !s.has(nm(l))) s.set(nm(l), l); }); return [...s.values()]; }
const fixCat = t => { const l = lbl(t), e = catList().find(c => nm(c) === nm(l)); return e || (l.charAt(0).toUpperCase() + l.slice(1)); };
let meta = 65, equipe = [], custos = {}, vales = [];
const cst = m => +((custos[m.id] || {}).custo) || 0;
const PAL = ['#d62828', '#f4b000', '#5b3a24', '#2a9d8f', '#e76f51', '#8d6e63', '#f28482', '#7b8a99'];
function pie(ents, tot, sub) {
  if (!tot) return ''; let e = [...ents].sort((a, b) => b[1] - a[1]);
  if (e.length > 7) { const r = e.slice(6).reduce((s, x) => s + x[1], 0); e = [...e.slice(0, 6), ['Outros', r]]; }
  let acc = 0; const arcs = e.map(([k, v], i) => { const p = v / tot * 100, c = `<circle r="15.9155" cx="21" cy="21" fill="none" stroke="${PAL[i % 8]}" stroke-width="7" stroke-dasharray="${p} ${100 - p}" stroke-dashoffset="${25 - acc}"/>`; acc += p; return c; }).join('');
  return `<div class="pie"><svg viewBox="0 0 42 42" role="img" aria-label="Gráfico de pizza">${arcs}</svg><div class="lg">${e.map(([k, v], i) => `<div><i style="background:${PAL[i % 8]}"></i><span>${esc(k)} <small>${Math.round(v / tot * 100)}%${sub && sub[k] != null ? ' · ' + esc(sub[k]) : ''}</small></span><span class="num">${brl(v)}</span></div>`).join('')}</div></div>`;
}

function range() {
  const n = new Date(); let a, b = hoje();
  if (per === 'hoje') a = b;
  else if (per === 'ontem') { const d = new Date(); d.setDate(d.getDate() - 1); a = b = ds(d); }
  else if (per === 'dia') a = b = $('#perDia').value || hoje();
  else if (per === '7d') { const d = new Date(); d.setDate(d.getDate() - 6); a = ds(d); }
  else if (per === 'mes') a = ds(new Date(n.getFullYear(), n.getMonth(), 1));
  else { a = ds(new Date(n.getFullYear(), n.getMonth() - 1, 1)); b = ds(new Date(n.getFullYear(), n.getMonth(), 0)); }
  return [a, b];
}
// Lanche sem cobrança (troca com outra lanchonete ou lanche de funcionário): conta como feito, mas não entra nas vendas nem no caixa
const SC = { troca: 'Troca', funcionario: 'Funcionário' };
const valCard = v => (v.itens || []).reduce((s, i) => s + (+i.qtd || 0) * (+i.preco || 0), 0);
const sumV = v => SC[v.sc] ? 0 : valCard(v);

function render() {
  const [a, b] = range(), inR = x => String(x.data) >= a && String(x.data) <= b;
  const V = vendas.filter(inR), D = desp.filter(inR), M = mdias.filter(inR);
  const mot = M.reduce((s, x) => s + mTot(x), 0);
  const tax = fechs.filter(inR).reduce((s, f) => s + taxaDe(f), 0);
  const fat = V.reduce((s, v) => s + sumV(v), 0), gas = D.reduce((s, d) => s + (+d.valor || 0), 0) + mot + tax, luc = fat - gas;
  const byC = {}, byP = {}; let itens = 0;
  V.forEach(v => (v.itens || []).forEach(i => { const q = +i.qtd || 0, t = SC[v.sc] ? 0 : q * (+i.preco || 0), c = CATS[i.cat] ? i.cat : 'outro', k = String(i.nome || '?'); itens += q;
    (byC[c] = byC[c] || { q: 0, t: 0 }).q += q; byC[c].t += t; (byP[k] = byP[k] || { q: 0, t: 0 }).q += q; byP[k].t += t; }));
  $('#kpis').innerHTML = !DONO ? `<div class="k"><span class="mut">Vendas</span><b>${brl(fat)}</b></div>
    <div class="k"><span class="mut">Itens vendidos</span><b>${itens.toLocaleString('pt-BR')}</b></div>` : `<div class="k"><span class="mut">Vendas</span><b>${brl(fat)}</b></div>
    <div class="k"><span class="mut">Despesas</span><b>${brl(gas)}</b>${tax > 0 ? `<span class="mut">inclui ${brl(tax)} de taxas de cartão/iFood</span>` : ''}</div>
    <div class="k lu"><span class="mut">Lucro</span><b style="color:${luc < 0 ? '#ff8a7a' : '#8ff0b0'}">${brl(luc)}</b>${fat ? `<span class="mut">Margem real: ${Math.round(luc / fat * 100)}% das vendas</span>` : ''}</div>
    <div class="k"><span class="mut">Itens vendidos</span><b>${itens.toLocaleString('pt-BR')}</b></div>`;
  let ca = a; if (a === b) { const d = new Date(a + 'T12:00'); d.setDate(d.getDate() - 6); ca = ds(d); }
  const days = []; for (let d = new Date(ca + 'T12:00'); ds(d) <= b; d.setDate(d.getDate() + 1)) days.push(ds(d));
  const fd = {}, gd = {}; vendas.forEach(v => { fd[v.data] = (fd[v.data] || 0) + sumV(v); }); desp.forEach(x => { gd[x.data] = (gd[x.data] || 0) + (+x.valor || 0); }); mdias.forEach(x => { gd[x.data] = (gd[x.data] || 0) + mTot(x); });
  const mx = Math.max(1, ...days.map(d => Math.max(fd[d] || 0, gd[d] || 0)));
  $('#chart').innerHTML = days.map(d => { const n = +d.slice(8), show = days.length <= 10 || n === 1 || n % 5 === 0;
    return `<div class="col" title="${br(d)}: vendas ${brl(fd[d])}, despesas ${brl(gd[d])}"><div class="bars"><i class="bf" style="height:${(fd[d] || 0) / mx * 100}%"></i><i class="bg" style="height:${(gd[d] || 0) / mx * 100}%"></i></div><span>${show ? n : ''}</span></div>`; }).join('');
  const best = days.reduce((m, d) => (fd[d] || 0) > (fd[m] || 0) ? d : m, days[0]);
  $('#best').textContent = fd[best] ? 'Melhor dia: ' + br(best) + ' (' + brl(fd[best]) + ')' : '';
  const cE = Object.keys(CATS).filter(c => byC[c]).map(c => [CATS[c], byC[c].t]), cS = {}; Object.keys(CATS).forEach(c => { if (byC[c]) cS[CATS[c]] = byC[c].q + ' un.'; });
  $('#cats').innerHTML = fat ? pie(cE, fat, cS) : '<p class="mut">Nenhuma venda neste período.</p>';
  const tp = Object.entries(byP).sort((x, y) => y[1].q - x[1].q).slice(0, 8), tq = tp.length ? tp[0][1].q : 1;
  $('#topp').innerHTML = tp.length ? tp.map(([k, o]) => `<div class="br"><span>${esc(k)} · <b>${o.q}</b></span><span class="num">${brl(o.t)}</span><div class="m"><i style="width:${o.q / tq * 100}%"></i></div></div>`).join('') : '<p class="mut">Nenhuma venda neste período.</p>';
  const byT = {}; D.forEach(x => { const t = fixCat(x.tipo); byT[t] = (byT[t] || 0) + (+x.valor || 0); }); if (mot) byT.Motoboy = (byT.Motoboy || 0) + mot;
  $('#desp').innerHTML = gas ? pie(Object.entries(byT), gas) : '<p class="mut">Nenhuma despesa neste período.</p>';
  fPie(a, b); fCalc();
  $('#dlTipos').innerHTML = catList().map(c => `<option value="${esc(c)}">`).join('');
  const comC = menu.filter(m => cst(m) > 0); let lb = 0, rc = 0;
  $('#mgT').innerHTML = menu.map(m => { const p = +m.preco || 0, c = cst(m), mg = p && c ? (p - c) / p * 100 : null, sg = c ? Math.ceil(c / (1 - meta / 100) * 2) / 2 : null,
      v = byP[m.nome] || { q: 0, t: 0 }, l = c ? v.t - v.q * c : null; if (l != null) { lb += l; rc += v.t; }
    return `<tr><td>${esc(m.nome)}${mg != null && mg < meta ? '<span class="bx">abaixo</span>' : ''}</td><td class="num">${brl(p)}</td><td class="num">${c ? brl(c) : '—'}</td>
      <td class="num">${mg == null ? '—' : `<span class="${mg >= meta ? 'bo' : ''}">${Math.round(mg)}%</span>`}</td><td class="num">${sg == null ? '—' : sg > p ? '<b>' + brl(sg) + '</b>' : brl(sg)}</td>
      <td class="num">${v.q || ''}</td><td class="num">${l == null ? '—' : brl(l)}</td></tr>`; }).join('');
  $('#mgRes').textContent = (comC.length ? `Lucro bruto dos produtos no período: ${brl(lb)}${rc ? ' (margem média ' + Math.round(lb / rc * 100) + '%)' : ''}. ` : '') +
    (menu.length - comC.length ? `${menu.length - comC.length} item(ns) ainda sem custo — preencha no cardápio.` : '');
  const antes = (w, v) => (+w.ts || 0) <= (+v.ts || 0) && !(w.ts === v.ts && w.id > v.id);
  const rep2 = new Set(V.filter(v => { const n = numP(v.rot || v.mesa), s = sigV(v), comNome = !!nm(v.rot || v.mesa);
    return V.some(w => w.id !== v.id && w.data === v.data && antes(w, v) && ((n && numP(w.rot || w.mesa) === n) || (s && sigV(w) === s && (comNome || (+v.ts || 0) - (+w.ts || 0) < 20 * 60000))
      || (comNome && simNome(v.rot || v.mesa, w.rot || w.mesa) && pertoV(valCard(v), valCard(w))))); }).map(v => v.id));
  // Lista de vendas: nome do cliente e horário, a mais nova em cima, separada por dia
  const hora = t => t ? new Date(+t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '--:--';
  const nomeV = v => v.rot || v.mesa || (v.tipo === 'entrega' || v.bairro ? 'Entrega ' + (v.bairro || '') : 'Balcão');
  const qr = String($('#busca').value || '').trim().replace(/^r\$\s*/i, ''), q = nm(qr), qv = /,/.test(qr) ? qr.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(qr) ? qr.replace(/\./g, '') : qr, achaH = h => !q || nm(h.n + ' ' + h.t + ' ' + (h.x || '')).includes(q) || (/^\d+(\.\d+)?$/.test(qv) && Math.abs(Math.abs(h.val) - +qv) < 0.005);
  const pgV = v => Object.entries(v.pagamento || {}).filter(([, x]) => +x > 0).map(([k]) => PAGN[k] || k).join(' + ');
  const H = [...V.map(v => ({ k: 'vendas', id: v.id, rep: rep2.has(v.id), data: v.data, ts: +v.ts || 0, n: nomeV(v),
      t: (v.itens || []).filter(i => !ehTaxa(i.nome)).map(i => (+i.qtd || 0) + ' ' + i.nome).join(', '), x: [v.bairro && (v.rot || v.mesa) ? v.bairro : '', (() => { const tx = (v.itens || []).filter(i => ehTaxa(i.nome)).reduce((s, i) => s + (+i.qtd || 0) * (+i.preco || 0), 0); return tx ? '+ entrega ' + brl(tx) : ''; })(), (v.tipo === 'entrega' || v.bairro) ? '🛵 ' + motoDe(v.moto || 'm1').nome : '', pgV(v)].filter(Boolean).join(' · '), val: sumV(v), sc: SC[v.sc] ? SC[v.sc] + ' · sem cobrança (cardápio ' + brl(valCard(v)) + ')' : '' })),
    ...D.map(x => ({ k: 'despesas', id: x.id, data: x.data, ts: +x.ts || 0, n: 'Despesa', t: fixCat(x.tipo) + (x.descricao ? ' – ' + x.descricao : ''), val: -(+x.valor || 0) })),
    ...M.map(x => ({ k: 'motodias', id: x.id, data: x.data, ts: +x.ts || 0, n: 'Motoboy do dia', t: 'diária, iFood e entregas', val: -mTot(x) }))]
    .filter(h => (DONO || h.k === 'vendas') && achaH(h)).sort((x, y) => String(y.data).localeCompare(String(x.data)) || y.ts - x.ts).slice(0, 300);
  const VS = V.filter(v => SC[v.sc]), nSC = k => VS.filter(v => v.sc === k).reduce((s, v) => s + (v.itens || []).reduce((t, i) => t + (ehTaxa(i.nome) ? 0 : +i.qtd || 0), 0), 0);
  const scTx = VS.length ? ' · sem cobrança: ' + Object.keys(SC).filter(k => nSC(k)).map(k => nSC(k) + ' ite' + (nSC(k) > 1 ? 'ns' : 'm') + ' de ' + SC[k].toLowerCase()).join(', ') + (DONO ? ' (cardápio ' + brl(VS.reduce((s, v) => s + valCard(v), 0)) + ')' : '') : '';
  $('#histR').innerHTML = V.length ? `<p class="mut" style="margin:0">${V.length - VS.length} venda${V.length - VS.length === 1 ? '' : 's'}${DONO ? ' · total ' + brl(fat) : ''}${scTx}</p>` : '';
  let dia0 = '';
  $('#hist').innerHTML = H.length ? H.map(h => { const cab = h.data !== dia0 && (dia0 = h.data) ? `<li class="hd">${br(h.data)}</li>` : '';
    return cab + `<li><span><span class="hn"><span class="hr">${hora(h.ts)}</span>${esc(h.n)}</span>${h.rep ? '<span class="bx">repetido?</span>' : ''}<small>${h.sc ? '<b>' + esc(h.sc) + '</b> · ' : ''}${esc(h.t)}${h.x ? ' · ' + esc(h.x) : ''}${h.rep ? ' · igual a outro lançado neste dia: confira e apague se for repetido' : ''}</small></span><span class="num" style="color:${h.val < 0 ? 'var(--brn)' : 'var(--ok)'}">${brl(h.val)}</span><span class="acs">${h.k !== 'motodias' ? `<button class="del" data-ed="${esc(h.k)}/${esc(h.id)}">Corrigir</button>` : ''}<button class="del" data-del="${esc(h.k)}/${esc(h.id)}">Apagar</button></span></li>`; }).join('') : (q ? '<li class="mut">Nada encontrado neste período. Escolha "Este mês" ou outro dia para procurar mais longe.</li>' : '<li class="mut">Nada lançado ainda neste período.</li>');
}

// Filtro do cardápio: lupa + botões por tipo (cerveja e demais bebidas separadas pelo nome). Só esconde linhas, não apaga o que está sendo editado.
let mnF = 'todos';
const ehCerveja = n => /cervej|chopp?\b|heineken|brahma|skol|budweiser|amstel|stella|corona|original|itaipava|bohemia|long ?neck|spaten|eisenbahn/.test(nm(n));
const MNF = { todos: ['Todos', () => true], ...Object.fromEntries(Object.entries(CATS).filter(([k]) => k !== 'bebida').map(([k, v]) => [k, [v, (c) => c === k]])),
  bebida: ['Refrigerantes e outras bebidas', (c, n) => c === 'bebida' && !ehCerveja(n)], cerveja: ['Cervejas', (c, n) => c === 'bebida' && ehCerveja(n)] };
function mnFiltra() {
  const q = nm($('#mnQ').value || ''), [, f] = MNF[mnF] || MNF.todos; let vis = 0;
  $('#menu').querySelectorAll('tr[data-id]').forEach(tr => { const n = tr.querySelector('[data-f=nome]').value, c = tr.querySelector('[data-f=cat]').value;
    const ok = tr.classList.contains('sujo') || (f(c, n) && (!q || q.split(' ').every(w => nm(n).includes(w)))); tr.hidden = !ok; if (ok) vis++; });
  $('#mnNada').hidden = !!vis || !menu.length;
}
function mnChips() {
  const cont = k => k === 'todos' ? menu.length : menu.filter(m => MNF[k][1](m.cat || 'outro', m.nome)).length;
  $('#mnCh').innerHTML = Object.keys(MNF).filter(k => k === 'todos' || cont(k)).map(k => `<button type="button" data-mf="${k}" aria-pressed="${k === mnF}">${esc(MNF[k][0])} <small>${cont(k)}</small></button>`).join('');
}
$('#mnCh').onclick = e => { const b = e.target.closest('[data-mf]'); if (!b) return; mnF = b.dataset.mf; mnChips(); mnFiltra(); };
$('#mnQ').oninput = () => mnFiltra();
// Mudar preço por comando ("X-Salada agora é 20; coca lata 6,50"): sem IA (grátis). Só preenche a tabela; quem grava é o "Salvar cardápio".
function lerPrecos(txt) {
  const out = [], re = /([^;,\n]+?)\s*(?:\b(?:agora|vai|passa|passou)\b\s*)?(?:\b(?:é|e|custa|custar|custando|fica|ficar|por|para|pra|a ser|ser)\b\s*|[=:]\s*)*(?:r\$\s*)?(\d+(?:[.,]\d{1,2})?)(?:\s*(?:reais|real|conto|pila))?(?:\s+e\s+(\d{1,2})(?:\s*centavos)?)?(?=\s*(?:$|[;,\n]|\s+e\s+(?!\d)))/gi;
  let m; while ((m = re.exec(txt))) {
    const nome = m[1].replace(/^\s*(?:e\s+)?(?:(?:muda|mudar|altera|alterar|coloca|colocar|troca|trocar|bota|botar|põe|poe)\s+)?(?:o\s+)?(?:pre[çc]o\s+)?(?:d[oa]s?\s+)?/i, '').trim();
    let v = parseFloat(m[2].replace(',', '.')); if (m[3]) v = Math.floor(v) + (+m[3]) / (m[3].length === 1 ? 10 : 100);
    if (nome) out.push({ nome, v: Math.round(v * 100) / 100, it: acharItem(nome) });
  }
  return out;
}
let mnCmdL = [];
$('#mnCmd').addEventListener('input', () => { const t = $('#mnCmd').value.trim(); mnCmdL = t ? lerPrecos(t) : [];
  if (!t) { $('#mnCmdR').innerHTML = ''; return; }
  if (!mnCmdL.length) { $('#mnCmdR').innerHTML = '<p class="mut">Escreva o item e o preço novo, por exemplo: X-Salada agora é 20.</p>'; return; }
  const ok = mnCmdL.filter(x => x.it);
  $('#mnCmdR').innerHTML = '<ul>' + mnCmdL.map(x => x.it ? `<li><span>${esc(x.it.nome)}</span><span class="num">${brl(x.it.preco)} → <b>${brl(x.v)}</b></span></li>` : `<li><span>Não achei no cardápio: <b>${esc(x.nome)}</b></span><span class="mut">confira o nome</span></li>`).join('') + '</ul>'
    + (ok.length ? `<button class="sec" id="mnCmdA" type="button">Pôr ${ok.length === 1 ? 'esse preço' : 'esses ' + ok.length + ' preços'} na tabela</button>` : ''); });
$('#mnCmdR').addEventListener('click', e => { if (!e.target.closest('#mnCmdA')) return; let n = 0;
  mnCmdL.filter(x => x.it).forEach(x => { const tr = $('#menu').querySelector(`tr[data-id="${CSS.escape(x.it.id)}"]`); if (!tr) return;
    tr.querySelector('[data-f=preco]').value = vBR(x.v); tr.classList.add('sujo'); n++; });
  mnSujo(); mnFiltra(); $('#mnCmd').value = ''; $('#mnCmdR').innerHTML = `<p class="mut">${n} preço${n === 1 ? '' : 's'} na tabela, marcado${n === 1 ? '' : 's'} em amarelo. Confira e toque em <b>Salvar cardápio</b>.</p>`;
  $('#mnSal').scrollIntoView({ block: 'center', behavior: 'smooth' }); });
function renderMenu() {
  mnChips(); setTimeout(mnFiltra);
  if ($('#menu').contains(document.activeElement) || $('#menu').querySelector('tr.sujo')) return;
  $('#menu').innerHTML = menu.length ? menu.map(m => `<tr data-id="${esc(m.id)}"><td><input data-f="nome" value="${esc(m.nome)}" aria-label="Nome"></td>
    <td><select data-f="cat" aria-label="Tipo">${Object.entries(CATS).map(([k, v]) => `<option value="${k}"${m.cat === k ? ' selected' : ''}>${v}</option>`).join('')}</select></td>
    <td><span class="ml">Preço</span><input data-f="preco" type="text" inputmode="decimal" autocomplete="off" data-rs placeholder="0,00" value="${vBR(m.preco)}" style="width:90px" aria-label="Preço"></td>
    <td><span class="ml">Custo</span><input data-f="custo" type="text" inputmode="decimal" autocomplete="off" data-rs value="${vBR(cst(m))}" placeholder="0,00" style="width:90px" aria-label="Custo"></td>
    <td><button class="del" data-del="cardapio/${esc(m.id)}" aria-label="Apagar item">×</button></td></tr>`).join('') : '<tr><td colspan="5" class="mut">Cardápio vazio — adicione seus itens' + (S ? ' ou leia de uma foto do cardápio' : '') + '.</td></tr>';
}
// Cardápio: mudar um item marca a linha; só grava no botão "Salvar cardápio"
const mnSujo = () => { const n = $('#menu').querySelectorAll('tr.sujo').length; $('#mnSal').hidden = !n; $('#mnDesf').hidden = !n; $('#mnSal').textContent = 'Salvar cardápio' + (n > 1 ? ' (' + n + ' itens)' : ''); };
$('#menu').addEventListener('input', e => { const tr = e.target.closest('tr'); if (!tr || !tr.dataset.id) return; tr.classList.add('sujo'); $('#mnMsg').textContent = ''; mnSujo(); });
$('#menu').addEventListener('change', e => { const tr = e.target.closest('tr'); if (!tr || !tr.dataset.id) return; tr.classList.add('sujo'); mnSujo(); });
$('#mnSal').onclick = async () => { const trs = [...$('#menu').querySelectorAll('tr.sujo')]; $('#mnSal').disabled = true; $('#mnMsg').textContent = 'Salvando…'; let erro = 0;
  for (const tr of trs) { const id = tr.dataset.id;
    const o = { nome: tr.querySelector('[data-f=nome]').value.trim(), cat: tr.querySelector('[data-f=cat]').value, preco: +tr.querySelector('[data-f=preco]').value || 0 }, c = +tr.querySelector('[data-f=custo]').value || 0;
    // o custo fica numa coleção separada, que o funcionário não consegue ler
    try { await db.doc('cardapio/' + id).set(o); if (c !== cst({ id })) await db.doc('custos/' + id).set({ custo: c }); tr.classList.remove('sujo'); } catch (err) { erro++; } }
  $('#mnSal').disabled = false; $('#mnMsg').textContent = erro ? 'Não salvou ' + erro + ' item(ns). Verifique a internet e toque em Salvar de novo.' : 'Cardápio salvo ✔'; mnSujo(); if (!erro) { document.activeElement && document.activeElement.blur(); renderMenu(); } };
$('#mnDesf').onclick = () => { $('#menu').querySelectorAll('tr.sujo').forEach(tr => tr.classList.remove('sujo')); document.activeElement && document.activeElement.blur(); renderMenu(); mnSujo(); $('#mnMsg').textContent = 'Mudanças desfeitas'; };
$('#meta').value = meta;
$('#meta').addEventListener('input', () => { $('#metaSal').hidden = (+$('#meta').value === meta); $('#metaMsg').textContent = ''; });
$('#metaSal').onclick = async () => { const v = Math.min(95, Math.max(1, +$('#meta').value || 65)); $('#meta').value = v; $('#metaSal').disabled = true;
  try { await salvaGeral({ meta: v, troco: trocoPad }); meta = v; render(); $('#metaSal').hidden = true; $('#metaMsg').textContent = 'Salvo ✔'; } catch (err) { $('#metaMsg').textContent = 'Não salvou. Verifique a internet.'; }
  $('#metaSal').disabled = false; };
$('#addM').onclick = async () => { try { await db.collection('cardapio').add({ nome: 'Novo item', cat: 'lanche', preco: 0 }); } catch (e) { msg('Não consegui adicionar.'); } };

document.addEventListener('click', async e => { const b = e.target.closest('[data-del]'); if (!b) return;
  if (!b.classList.contains('arm')) { b.classList.add('arm'); b.dataset.t = b.textContent; b.textContent = 'Confirmar'; setTimeout(() => { b.classList.remove('arm'); b.textContent = b.dataset.t; }, 3000); return; }
  try { await db.doc(b.dataset.del).delete(); } catch (err) { msg('Não consegui apagar.'); } });

const marcaPer = el => document.querySelectorAll('#tabs button, #tabs .tdia').forEach(x => x.setAttribute('aria-pressed', x === el));
$('#tabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; per = b.dataset.p; marcaPer(b); $('.tdia span').textContent = '📅 Outro dia'; render(); };
// Calendário: escolher qualquer dia para ver, corrigir ou procurar uma venda
$('#perDia').max = hoje();
$('#perDia').onchange = () => { const v = $('#perDia').value; if (!v) return; per = 'dia'; marcaPer($('.tdia')); $('.tdia span').textContent = '📅 ' + br(v).slice(0, 5); render(); };
$('#busca').oninput = () => render();
$('#perDia').onclick = e => { try { e.target.showPicker(); } catch (x) {} };

$('#fAdd').onclick = async () => { const v = +$('#fVal').value; if (!(v > 0)) { msg('Informe o valor da despesa.'); return; }
  try { await db.collection('despesas').add({ data: $('#dt').value || hoje(), tipo: fixCat($('#fTipo').value.trim() || 'Outros'), descricao: $('#fDesc').value.trim(), valor: v, ts: Date.now() });
    $('#fVal').value = ''; $('#fDesc').value = ''; msg('Despesa salva.'); } catch (err) { msg('Não salvou. Verifique a internet.'); } };

// ---------- entender o texto ----------
const NUM = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, vinte: 20, trinta: 30 };
// Acha o item do cardápio no trecho: primeiro pelo nome inteiro; depois pelas palavras ("coca 600" = "Coca-Cola 600ml", "fritas media" = "Fritas média")
const tokI = s => nm(s).replace(/(\d+)\s*(?:ml|l)\b/g, '$1').split(' ').filter(w => w && w !== 'x' && w !== 'de').map(w => /^\d/.test(w) ? w : w.replace(/s$/, ''));
// sabores/recheios: nunca troca um pelo outro ("dog duplo com cheddar" não vira "Dog Duplo com Queijo")
const SAB = new Set('queijo cheddar catupiry bacon frango calabresa egg ovo coracao costela picanha file salsicha duplo triplo simple completo calabres mussarela presunto milho dog cachorro frita batata pastel'.split(' '));
// "cheddar" → "Adicional Cheddar" (ou "Adicional Cheddar na porção" quando o item é porção)
function adicionalDe(x, base) {
  const w = tokI(x).filter(t => t !== 'extra' && t !== 'adicional'); if (!w.length) return null;
  const porc = base.cat === 'porcao' || /porca|frita/.test(nm(base.nome));
  const L = menu.filter(m => /^adicional /.test(nm(m.nome)) && w.every(z => tokI(m.nome).includes(z)));
  return L.find(m => /porcao/.test(nm(m.nome)) === porc) || L[0] || null;
}
function acharItem(p) {
  // "copo", "2 copos", "copo com gelo", "gelo e limão" = o copo com gelo e limão do cardápio
  if (/^(?:copos?(?: (?:com|de|c) gelo.*)?|gelo(?: e limao)?|copos? (?:com|de|c) limao)$/.test(nm(p))) { const c = menu.find(x => /\bcopos?\b/.test(nm(x.nome)) && /gelo/.test(nm(x.nome)) && !/^\d/.test(nm(x.nome))); if (c) return c; }
  const L = menu.filter(x => x.nome).sort((x, y) => nm(y.nome).length - nm(x.nome).length), k = ' ' + nm(p) + ' ';
  const it = L.find(x => k.includes(' ' + nm(x.nome) + ' ')); if (it) return it;
  const pt = tokI(p), numP = pt.filter(w => /^\d/.test(w));
  const c = L.map(x => { const t = tokI(x.nome), numM = t.filter(w => /^\d/.test(w)), ok = t.filter(w => pt.includes(w)).length;
    return { x, t, ok, numOk: numP.every(w => numM.includes(w)) && numM.every(w => numP.includes(w)), sabOk: t.every(w => !SAB.has(w) || pt.includes(w)) && pt.every(w => !SAB.has(w) || t.includes(w)) }; })
    .filter(o => o.numOk && o.sabOk && o.ok && o.t.some(w => !/^\d/.test(w) && w.length >= 3 && pt.includes(w)) && o.ok >= Math.ceil(o.t.length / 2))
    .sort((a, b) => b.ok / b.t.length - a.ok / a.t.length || b.ok - a.ok);
  return c.length ? c[0].x : null;
}
// Fritas por peso: 150 g = pequena, 300 g = média, 500 g = grande ("150g de fritas", "fritas 300 gramas")
const TAMG = { 150: 'pequena', 300: 'media', 500: 'grande' };
const gramas = t => String(t)
  .replace(/\b(150|300|500)\s*(?:g|gr|grs|gramas?)\b\.?\s*(?:de\s+)?(fritas?|batatas?(?:\s+fritas?)?)/gi, (m, g, f) => f + ' ' + TAMG[g])
  .replace(/\b(fritas?|batatas?(?:\s+fritas?)?)\s*(?:de\s+)?(150|300|500)\s*(?:g|gr|grs|gramas?)\b\.?/gi, (m, f, g) => f + ' ' + TAMG[g]);
function local(t) {
  t = gramas(t);
  const out = { vendas: [], despesas: [] };
  const NW = '\\d+(?:[.,]\\d+)?|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|vinte|trinta';
  // quantidade = número pequeno ANTES do item; "sprite 600", "coca 2 litros" = tamanho, não quantidade
  const NQ = '\\d{1,2}|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|vinte|trinta';
  const DESP = /paguei|gastei|despesa|funcionari|aluguel|mercado|luz|agua|gas\b|comprei/;
  const partes = [];
  const nmL = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/(^|[^\d])\.|\.(?!\d)/g, '$1 ').replace(/[^a-z0-9. ]/g, ' ').replace(/\s+/g, ' ').trim();
  // observação entre parênteses ("um deles sem ervilha") não vira item; "+" separa itens; "xis" = x
  String(t).toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/\+/g, ',').replace(/\bxis\b/g, 'x').replace(/(\d),(\d)/g, '$1.$2')
    .split(/[,;\n]|\.(?!\d)/).forEach(c => nmL(c).split(new RegExp(' e (?=' + NW + ')')).forEach(c2 => {
      if (DESP.test(c2)) partes.push(c2); else c2.split(new RegExp('\\s(?=(?:' + NQ + ')\\b(?!\\s*(?:ml|l|litros?)\\b))')).forEach(c3 => partes.push(c3));
    }));
  partes.forEach(p => { p = p.trim().replace(/^(?:vendi|vendemos|saiu|sairam|foi|foram|mais)\s+/, '').trim(); if (!p) return;
    if (/motoboy|entregador/.test(p)) return;
    if (DESP.test(p)) { const m = p.match(new RegExp('(' + NW + ')')); if (!m) return; const n = parseFloat(String(m[1]).replace(',', '.')) || NUM[m[1]] || 0;
      const tipo = /funcionari|salario|diaria/.test(p) ? 'funcionario' : /aluguel/.test(p) ? 'aluguel' : /luz|agua|gas|internet/.test(p) ? 'contas' : /mercado|insumo|pao|carne|queijo/.test(p) ? 'insumos' : 'outros';
      out.despesas.push({ tipo, descricao: p, valor: n }); return; }
    const q = p.match(new RegExp('^(' + NQ + ')\\b\\s*(?!(?:ml|l|litros?)\\b)')); let n = 1, nome = p;
    if (q) { n = parseFloat(q[1]) || NUM[q[1]] || 1; nome = p.slice(q[0].length).trim(); }
    if (!nome || /^(?:reais?|real|conto|pila|de|vez|vezes)$/.test(nome)) return;
    let it = acharItem(nome), ads = [];
    // "dog duplo com cheddar" sem esse item no cardápio = Dog Duplo + Adicional Cheddar
    const m = nome.match(/^(.+?)\s+(?:com|c\/|mais|\+)\s+(.+)$/), cobre = m && it && tokI(m[2]).filter(w => w.length > 2 && w !== 'com').every(w => tokI(it.nome).includes(w));
    if (m && !cobre) { const base = acharItem(m[1]);
      if (base) { const ex = m[2].split(/\s+(?:e|com|mais)\s+|\s*,\s*/).map(x => adicionalDe(x, base)); if (ex.length && ex.every(Boolean)) { it = base; ads = ex; } } }
    // trecho sem quantidade só vale se for item do cardápio (senão "no dinheiro", "hoje" viravam itens)
    if (it) { out.vendas.push({ id: it.id, nome: it.nome, qtd: n }); ads.forEach(a => out.vendas.push({ id: a.id, nome: a.nome, qtd: n })); }
    else if (q && /[a-z]{3}/.test(nome)) out.vendas.push({ nome, qtd: n, categoria: 'outro' }); });
  return out;
}
// Modo simples com vários pedidos: separa onde a pessoa disse "outro pedido", "pedido 2", "segundo pedido"…
// e "pedido da Ingrid", "pedido do João", "pedido pra Ana" (o nome vira o cliente do pedido)
function localPedidos(t) {
  const partes = String(t).split(/\b(?:outro pedido|pr[oó]ximo pedido|(?:primeiro|segundo|terceiro|quarto|quinto|sexto) pedido|pedido (?:n[uú]mero )?(?:\d+|um|dois|tr[eê]s|quatro|cinco|seis)\b|pedido (?:d[aoe]|pr[oa]|para(?: [oa])?) (mesa\s*\d+|[a-zà-úç]+))[:,.]?/i);
  const blocos = [];
  for (let i = 0; i < partes.length; i += 2) {
    const rot = i ? partes[i - 1] : '', texto = partes[i] || '';
    if (texto.trim()) blocos.push({ texto, rot: rot ? rot.charAt(0).toUpperCase() + rot.slice(1).toLowerCase() : '' });
  }
  const pedidos = [], despesas = [];
  (blocos.length ? blocos : [{ texto: String(t), rot: '' }]).forEach(blk => {
    const b = blk.texto;
    // bairro, forma de pagamento e "troco pra 50" saem do texto antes de procurar os itens
    let base = String(b).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    // "mesa 5 ..." = pedido da Mesa 5 (o número da mesa não é quantidade)
    const mm = base.match(/\bmesa\s*(\d+)\b/); if (mm) { if (!blk.rot) blk.rot = 'Mesa ' + mm[1]; base = base.replace(/\b(?:(?:d|n)?a\s+)?mesa\s*\d+\b\s*[:,.-]?/, ' '); }
    const retira = /\b(?:retira\w*|balcao|(?:pra|para) levar(?! (?:no|na|pro|pra|para|em|ao) )|(?:pra|para) viagem|vem buscar|vai buscar|veio buscar|veio pegar|vem pegar|vai pegar|busca aqui|buscar aqui|comer aqui|consumo no local|mesa \d+)\b/.test(nm(base));
    const qm = nm(base).match(/^(?:o |a )?([a-z]{3,})\s+(?:veio|vem|vai)\s+(?:buscar|pegar)\b/); if (qm && !blk.rot) blk.rot = qm[1][0].toUpperCase() + qm[1].slice(1);
    const achou = retira ? null : bairroNoTexto(nm(base));
    let bai = achou ? achou.b.nome : null;
    const re = seg => new RegExp('(?:(?:entrega|entregar|leva|levar|manda|mandar)\\s+)?(?:(?:no|na|pro|pra|para|em|ao|la\\s+no|la\\s+na)\\s+)?(?:bairro\\s+)?' + seg.split(' ').map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\W+'));
    if (achou) base = base.replace(re(achou.seg), ' ');
    else if (!retira) { // bairro fora da tabela: "entrega no Fulano de Tal", "leva pro Bela Vista", "no bairro X"
      const m = nm(base).match(/\b(?:(?:entrega|entregar|leva|levar|manda|mandar)\s+(?:(?:no|na|pro|pra|para|em|ao|la no|la na)\s+)?(?:bairro\s+)?|bairro\s+)([a-z]+(?:\s+(?!(?:e|com|de|troco|pagar|paga|vai|em|dinheiro|pix|cartao|\d+)\b)[a-z]+)?)/);
      if (m && !/^(?:de|do|da|hoje|agora|amanha)$/.test(m[1])) { bai = m[1].replace(/\b\w/g, c => c.toUpperCase()); base = base.replace(re(m[1]), ' '); }
    }
    const pc = base.match(/(?:troco\s*(?:pra|para|de)|pag(?:a|ar|ou|aram)\s*(?:com)?|deu|vai\s*(?:dar|pagar)\s*(?:com)?|nota\s*de)\s*(?:r\$\s*)?(\d+(?:[.,]\d+)?)(?:\s*(?:reais|real|conto|pila))?/);
    if (pc) base = base.replace(pc[0], ' ');
    const pg = /\btroca\b|\btrocamos\b|\btrocado\b/.test(base) ? 'troca' : /funcionari|\bequipe\b|\bpros meninos\b|\bpras meninas\b/.test(base) ? 'funcionario' : /\bpix\b/.test(base) ? 'pix' : /debito/.test(base) ? 'debito' : /credito/.test(base) ? 'credito' : /cartao/.test(base) ? 'cartao' : /dinheiro|troco/.test(base) || pc ? 'dinheiro' : null;
    const r = local(base);
    if (r.vendas.length) pedidos.push({ itens: r.vendas, rotulo: blk.rot, bairro: bai, pagamento: pg, pagaCom: pc ? parseFloat(pc[1].replace(',', '.')) : null });
    despesas.push(...r.despesas); });
  return { pedidos, despesas };
}
async function pedirJSON(prompt, op) {
  const o = await S(prompt, op); const j = String(o.text).match(/\{[\s\S]*\}/);
  try { return j ? JSON.parse(j[0]) : null; } catch (e) { console.error('resposta da IA', o.text); throw Object.assign(new Error('json'), { code: 'json' }); }
}
async function ia(t, img) {
  if (!S) return null; ultErr = null;
  const fotos = Array.isArray(img) ? img : img ? [img] : [];
  // as instruções vêm do leitura.js (o mesmo que o teste automático confere)
  const L = Leitura.montar({ menu, texto: t, imagem: fotos.length > 0, imagens: fotos.length, hoje: hoje(), cats: catList(), equipe, bairros: bairrosEnt() }), lista = L.lista;
  if (L.modo !== 'completo') relatar({ codigo: 'cardapio_' + L.modo, detalhe: menu.length + ' itens, mandei ' + lista.length, tamanho: L.tamanho, imagem: !!img });
  try { const r = await pedirJSON(L.prompt, fotos.length ? { images: fotos } : {});
    // a IA responde com o número do item na lista; aqui volta para o id de verdade
    const volta = i => { if (!i) return; const m = lista[+i.id - 1]; i.id = /^\d+$/.test(String(i.id)) && m ? m.id : null; };
    if (r) { (r.pedidos || []).forEach(p => (p.itens || []).forEach(volta)); (r.vendas || []).forEach(volta); }
    return r; }
  catch (e) { ultErr = (e && e.code) || 'ia'; console.error('ler', e);
    // erros que o servidor já registra não precisam ir de novo; os do celular (resposta estranha, sem internet) vão
    if (!['limite', 'bloqueada', 'pedido', 'foto_grande', 'login', 'sem_loja', 'ocupado', 'recusado'].includes(ultErr)) relatar({ codigo: 'app_' + ultErr, detalhe: String(e && e.message || e).slice(0, 300), tamanho: L.tamanho, imagem: !!img });
    return null; }
}

// Se o microfone ainda está ouvindo, o Enviar primeiro desliga ele, espera a última frase chegar e só então envia
let enviarAoParar = false;
const enviarTexto = () => { const t = $('#txt').value.trim(); if (!t) { msg('Fale ou escreva o que vendeu primeiro.'); return; } processar(t, null); };
$('#interp').onclick = () => {
  if (listening && dAlvo === 'txt' && DI) { enviarAoParar = true; msg('Terminando de ouvir…'); DI.stop();
    setTimeout(() => { if (enviarAoParar) { enviarAoParar = false; enviarTexto(); } }, 2500); return; } // garantia, se o navegador não avisar
  enviarTexto(); };
// PDF (ex.: relatório do TalkyFood): cada página vira uma imagem (até 4), lida uma por vez
async function pdfImagens(f) {
  const pj = await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs');
  pj.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
  const doc = await pj.getDocument({ data: await f.arrayBuffer() }).promise, out = [];
  for (let i = 1; i <= Math.min(doc.numPages, 4); i++) { const pg = await doc.getPage(i), v1 = pg.getViewport({ scale: 1 });
    const v = pg.getViewport({ scale: Math.min(3, 1600 / Math.max(v1.width, v1.height)) }), c = document.createElement('canvas'); c.width = Math.round(v.width); c.height = Math.round(v.height);
    const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height); await pg.render({ canvasContext: cx, viewport: v }).promise;
    out.push(await new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(), 'image/jpeg', .85))); }
  return { imgs: out, total: doc.numPages };
}
// Foto do papel, print, PDF ou texto (.txt/.csv) de um sistema de pedidos
$('#foto').onchange = async e => { const fs = [...(e.target.files || [])]; e.target.value = ''; const f = fs[0]; if (!f) return;
  const nome = String(f.name || '').toLowerCase(), th = $('#thumb');
  if (fs.length > 1) { // várias fotos/prints/PDFs: viram uma lista de imagens (até 10), lidas de 5 em 5
    if (!S) { msg('Na demonstração não dá para ler foto. Na sua conta funciona.'); return; }
    try { msg('Preparando as imagens…'); let imgs = [];
      for (const x of fs) { if (imgs.length >= 10) break; const nx = String(x.name || '').toLowerCase();
        if (x.type === 'application/pdf' || nx.endsWith('.pdf')) imgs.push(...(await pdfImagens(x)).imgs); else if (/^image\//.test(x.type) || /\.(jpe?g|png|webp|heic|heif)$/.test(nx)) imgs.push(await encolher(x, 1600)); }
      const sobra = fs.length > 10 || imgs.length > 10; imgs = imgs.slice(0, 10); if (!imgs.length) { msg('Nenhuma foto ou PDF entre os arquivos escolhidos.'); return; }
      th.src = URL.createObjectURL(imgs[0]); th.hidden = false; await processar($('#txt').value.trim(), imgs);
      if (sobra) msg('Li as 10 primeiras imagens. Mande o resto num segundo envio.'); }
    catch (err) { console.error('fotos', err); $('#interp').disabled = false; $('#interp span').textContent = 'Enviar'; msg('Não consegui abrir uma das imagens. Tente mandar uma por vez.'); }
    return; }
  try {
    if (/^text\/|csv/.test(f.type) || /\.(txt|csv)$/.test(nome)) { const tx = (await f.text()).slice(0, 8000).trim(); if (!tx) { msg('O arquivo está vazio.'); return; }
      $('#txt').value = tx; th.hidden = true; await processar(tx, null); return; }
    if (f.type === 'application/pdf' || nome.endsWith('.pdf')) { if (!S) { msg('Na demonstração não dá para ler PDF. Na sua conta funciona.'); return; } msg('Abrindo o PDF…');
      const { imgs, total } = await pdfImagens(f); if (!imgs.length) { msg('O PDF está vazio.'); return; }
      th.src = URL.createObjectURL(imgs[0]); th.hidden = false; await processar($('#txt').value.trim(), imgs.length > 1 ? imgs : imgs[0]);
      if (total > imgs.length) msg(`Li as ${imgs.length} primeiras páginas de ${total}. Para o resto, mande um PDF ou print das outras.`); return; }
    msg('Preparando a foto…'); const img = await encolher(f, 1600); th.src = URL.createObjectURL(img); th.hidden = false; await processar($('#txt').value.trim(), img); }
  catch (err) { console.error('foto', err); relatar({ codigo: 'foto_celular', detalhe: String(err && err.message || err).slice(0, 200) + ' · ' + (f.type || 'sem tipo') + ' · ' + Math.round((f.size || 0) / 1024) + ' KB · ' + navigator.userAgent.slice(0, 120), imagem: true }); $('#interp').disabled = false; $('#interp span').textContent = 'Enviar';
    msg('Não consegui abrir essa foto' + (err && err.message ? ' (' + err.message + ')' : '') + '. Tente tirar um print da foto e mandar o print, ou digite.'); } };
// Diminui a foto para no máximo `lado` px e converte para JPEG (a IA só recebe JPEG).
// Alguns celulares não abrem a foto pelo createImageBitmap (ex.: HEIC do iPhone, foto muito grande): tenta pelo <img>.
$('#foto2').onchange = e => $('#foto').onchange(e); // "Arquivo" usa a mesma leitura da câmera
async function encolher(f, lado) {
  let src = null;
  try { src = await createImageBitmap(f, { imageOrientation: 'from-image' }); } catch (e) { src = null; }
  if (!src) src = await new Promise((ok, no) => { const u = URL.createObjectURL(f), im = new Image();
    im.onload = () => ok(im); im.onerror = () => no(new Error('formato da foto não abriu: ' + (f.type || 'sem tipo'))); im.src = u; });
  const w = src.naturalWidth || src.width, h = src.naturalHeight || src.height; if (!w || !h) throw new Error('foto vazia');
  const k = Math.min(1, lado / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
  const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height); cx.drawImage(src, 0, 0, c.width, c.height);
  const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .85));
  if (b) return b;
  if (f.type === 'image/jpeg' && f.size < 3e6) return f; // sem canvas: manda a original, se for JPEG pequeno
  throw new Error('não consegui preparar a foto');
}
// Rede de segurança quando a leitura não reconhece um item: só junta se, tirando palavras que não mudam o produto
// ("prensado", "c/", "com", "de"...), sobram exatamente as mesmas palavras e só um item do cardápio combina.
// Ex.: "Dog Frango com Queijo" = "Dog Frango Prensado c/ Queijo". Nunca junta sabor diferente (cheddar ≠ queijo).
const NEUTRO = new Set(['prensado', 'prensada', 'c', 'com', 'de', 'do', 'da', 'no', 'na', 'tradicional']);
const chaveItem = s => [...new Set(nm(s).split(' ').filter(Boolean).map(w => w === 'xis' ? 'x' : w).filter(w => !NEUTRO.has(w)))].sort().join(' ');
function mesmoItem(nome) { const k = chaveItem(nome); if (!k) return null; const l = menu.filter(m => m.nome && chaveItem(m.nome) === k); return l.length === 1 ? l[0] : null; }
async function processar(t, img) {
  const btn = $('#interp'), bl = btn.querySelector('span'); btn.disabled = true; bl.textContent = img ? 'Lendo o papel…' : 'Somando…';
  msg(img ? 'Lendo o papel… (leva alguns segundos)' : 'Somando…');
  const imgs = Array.isArray(img) ? img : img ? [img] : []; let r = null;
  if (imgs.length > 1) { const rs = [], lotes = []; for (let i = 0; i < imgs.length; i += 5) lotes.push(imgs.slice(i, i + 5));
    // até 5 fotos vão juntas numa leitura só (o cardápio é pago uma vez); mais que isso, em partes
    for (let i = 0; i < lotes.length; i++) { msg(`Lendo ${imgs.length} imagens${lotes.length > 1 ? ` (parte ${i + 1} de ${lotes.length})` : ''}… (leva alguns segundos)`); const x = await ia(t, lotes[i].length > 1 ? lotes[i] : lotes[i][0]).catch(() => null); if (x) rs.push(x); }
    if (rs.length) r = { data: rs[0].data, pedidos: rs.flatMap(x => Array.isArray(x.pedidos) ? x.pedidos : [{ itens: x.vendas || [] }]), despesas: rs.flatMap(x => x.despesas || []) }; }
  else r = await ia(t, imgs[0] || null).catch(() => null);
  const viaIA = !!r; bl.textContent = 'Enviar';
  if (!r && img) { btn.disabled = false; msg(!S ? 'Na demonstração não dá para ler foto. Na sua conta funciona.' : ERR_IA[ultErr] || 'Não consegui ler a foto. Tente com mais luz e o papel reto, ou digite.'); return; }
  if (!r) r = localPedidos(t); btn.disabled = false;
  const byId = Object.fromEntries(menu.map(m => [m.id, m]));
  const mapIt = v => { const m = (v.id && byId[v.id]) || menu.find(x => nm(x.nome) === nm(v.nome)) || mesmoItem(v.nome);
    return m ? { nome: m.nome, cat: m.cat || 'outro', qtd: +v.qtd || 0, preco: +m.preco || 0, novo: false } : (() => { const q = String(v.nome || 'Item').match(/^(\d{1,2})\s*x?\s+(.+)$/i), nome = q ? q[2] : String(v.nome || 'Item'), mm = q && acharItem(nome);
      if (mm) return { nome: mm.nome, cat: mm.cat || 'outro', qtd: (+v.qtd || 1) * +q[1], preco: +mm.preco || 0, novo: false };
      return { nome, cat: CATS[v.categoria] ? v.categoria : 'outro', qtd: (+v.qtd || 1) * (q ? +q[1] : 1), preco: +v.preco || 0, novo: true }; })(); };
  // A IA devolve "pedidos"; respostas no formato antigo ("vendas") viram um pedido só
  const brutos = Array.isArray(r.pedidos) ? r.pedidos : [{ itens: r.vendas || [] }];
  const pedidos = brutos.map(p => novoPed(p, (Array.isArray(p.itens) ? p.itens : []).map(mapIt))).filter(p => p.itens.length);
  const ds2 = (r.despesas || []).filter(d => nm(d.tipo) !== 'motoboy').map(d => ({ tipo: fixCat(d.tipo), descricao: String(d.descricao || ''), valor: +d.valor || 0 }));
  const dd = /^\d{4}-\d{2}-\d{2}$/.test(r.data || '') ? r.data : ($('#dt').value || hoje());
  const aviso = viaIA ? '' : S ? `A leitura inteligente não respondeu${ERR_IA[ultErr] ? ' (' + ERR_IA[ultErr] + ')' : ''}. Usei o modo simples, que erra mais com fala corrida e vários pedidos: confira item por item.`
    : 'Demonstração: aqui a leitura é a simples, sem IA. Confira item por item.';
  // Só "mesa 1 pagou no pix" / "fechar a mesa 1" (sem itens): fecha a mesa, ou abre o fechamento dela
  if (!pedidos.length && !ds2.length) { const n = nm(t), ab = meAbertas();
    const mz = n.match(/\bmesa\s*(\d+)\b/), alvo = mz ? meDe(meId('Mesa ' + mz[1])) : ab.find(m => n.includes(nm(m.nome)));
    if (alvo && /\b(pag|pago|paga|fecha|fechar|fechou|pix|debito|credito|cartao|dinheiro|acert)/.test(n)) {
      const fm = meForma(n), pc = n.match(/(?:pag\w*|deu|nota de)\s*(?:com\s*)?(\d+(?:[.,]\d+)?)/);
      $('#txt').value = ''; $('#thumb').hidden = true; pend = null; renderPrev();
      if (!fm) { meSel = alvo.id; meFechando = true; meFR = null; mostraAba('mesa'); renderMesas(); msg(''); return; }
      mostraNotaMesa(await pedidoMesaAuto({ rot: alvo.nome, itens: [], pg: fm, pagaCom: pc ? numBR(pc[1]) : null }) + ' <button class="gho mini" id="verMesas">Ver mesas</button>', true); return; } }
  if (!pedidos.length && !ds2.length) { pend = null; renderPrev(); msg('Não encontrei itens. Tente: "vendi 10 x-burguer e 5 refrigerante lata".'); return; }
  pend = { data: dd, texto: t, pedidos, despesas: ds2, aviso, editando: null };
  // Pedido de mesa ("mesa 1 ...") vai direto para a mesa: sem pagamento fica aberta; com pagamento (pix, débito…) a mesa fecha
  let notaMesa = '';
  const deMesa = autoOn() ? pend.pedidos.filter(ehMesa) : [];
  if (deMesa.length) { const res = []; for (const p of deMesa) res.push(await pedidoMesaAuto(p));
    pend.pedidos = pend.pedidos.filter(p => !deMesa.includes(p));
    notaMesa = res.join(' · ') + ' <button class="gho mini" id="verMesas">Ver mesas</button>';
    if (!pend.pedidos.length && !pend.despesas.length) { pend = null; renderPrev(); $('#txt').value = ''; $('#thumb').hidden = true; mostraNotaMesa(notaMesa, true); return; } }
  // Tudo certo (itens do cardápio com preço, sem repetição, bairro da tabela)? Salva sozinho e deixa desfazer.
  const porque = autoOn() ? (img ? 'veio de foto: confira e acrescente o que faltar' : naoSeguro(pend, viaIA)) : null;
  if (autoOn() && !porque) { await salvar(null, true); mostraNotaMesa(notaMesa); return; }
  pend.motivo = porque || '';
  msg(''); renderPrev(); mostraNotaMesa(notaMesa);
  // Mostra a conferência na tela (no celular ela ficava escondida mais abaixo)
  $('#prev').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---------- salvar sozinho ----------
const autoOn = () => $('#auto').checked;
$('#auto').checked = localStorage.getItem('bc-auto') !== '0';
$('#auto').addEventListener('change', () => localStorage.setItem('bc-auto', $('#auto').checked ? '1' : '0'));
// Devolve o motivo para NÃO salvar sozinho (ou '' se está tudo certo)
function naoSeguro(p, viaIA) {
  if (p.editando) return 'é uma correção';
  for (const x of p.pedidos) { if (!x.rot || x.ent) continue; const n = meNomeDe(x.rot);
    if (meDe(meId(n))) return `a ${n} está aberta: escolha pôr na mesa ou salvar`; if (/^mesa\s*\d+$/i.test(n)) return `é da ${n}: escolha abrir a mesa ou salvar como venda paga`; }
  if (S && !viaIA) return 'a leitura inteligente não respondeu';
  for (let pi = 0; pi < p.pedidos.length; pi++) { const ped = p.pedidos[pi];
    for (const i of ped.itens) { if (i.novo) return `"${i.nome}" não está no cardápio`; if (!(+i.preco > 0)) return `"${i.nome}" está sem preço`; if (!(+i.qtd > 0) || +i.qtd > 30) return `a quantidade de "${i.nome}" ficou estranha`; }
    if (repetidoDe(ped, pi)) return 'parece pedido repetido';
    if (ped.ent && (!bairrosEnt().some(b => b.nome === ped.ent.bairro) || !(+ped.ent.taxa > 0))) return 'o bairro não está na tabela';
    const tr = trocoDe(ped); if (tr != null && tr < 0) return 'o valor pago é menor que o total'; }
  for (const d of p.despesas) { if (!(+d.valor > 0)) return 'despesa sem valor'; if (!catList().some(c => nm(c) === nm(d.tipo))) return 'despesa com categoria nova'; }
  return '';
}
let ultimo = null; // o que acabou de ser salvo, para o Desfazer
// ---------- entrega, pagamento e troco de cada pedido ----------
const FORMAS = { dinheiro: 'Dinheiro', pix: 'Pix', debito: 'Débito', credito: 'Crédito', cartao: 'Cartão', ifood: 'iFood', troca: '🔄 Troca (sem cobrança)', funcionario: '🍔 Funcionário (sem cobrança)' };
const ehTaxa = n => /taxa\s*(?:de\s*)?entrega|^entrega$|^taxa$/.test(nm(n));
// Bairro parecido: aceita pequenos erros do reconhecimento de voz ("magalhãs", "magalaes" = Magalhães)
const lev = (a, b) => { if (!a.length || !b.length) return a.length || b.length; let p = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[b.length]; };
const tolB = k => k.length <= 4 ? 0 : k.length <= 7 ? 1 : 2;
const acharBairro = n => { if (!n) return null; const bs = bairrosEnt(), k = nm(n); if (!k) return null;
  return bs.find(x => nm(x.nome) === k) || bs.find(x => k.includes(nm(x.nome)) || nm(x.nome).includes(k))
    || bs.find(x => lev(k, nm(x.nome)) <= tolB(nm(x.nome))) || null; };
// Procura um bairro da tabela dentro do texto (já normalizado); devolve o bairro e o trecho que foi dito
function bairroNoTexto(s) {
  const w = s.split(' '), bs = bairrosEnt().slice().sort((x, y) => nm(y.nome).length - nm(x.nome).length);
  for (const b of bs) { const k = nm(b.nome), n = k.split(' ').length; if (!k) continue;
    if ((' ' + s + ' ').includes(' ' + k + ' ')) return { b, seg: k };
    for (let i = 0; i + n <= w.length; i++) { const seg = w.slice(i, i + n).join(' '); if (lev(seg, k) <= tolB(k)) return { b, seg }; } }
  return null;
}
function novoPed(p, itens) {
  // se a leitura mandou a taxa como item, ela sai da lista e vira a entrega do pedido
  const tx = itens.find(i => ehTaxa(i.nome)), m = tx && String(tx.nome).match(/\(([^)]+)\)/);
  itens = itens.filter(i => !ehTaxa(i.nome));
  const dito = String(p.bairro || (m && m[1]) || '').trim(), b = acharBairro(dito);
  const ent = b ? { bairro: String(b.nome), taxa: +b.taxa || 0 } : dito ? { bairro: dito, taxa: tx ? +tx.preco || 0 : 0 } : null;
  const pagaCom = +p.pagaCom > 0 ? +p.pagaCom : 0, pg = FORMAS[p.pagamento] ? p.pagamento : pagaCom ? 'dinheiro' : '';
  return { rot: String(p.rotulo || p.rot || '').slice(0, 40), itens, ent, end: String(p.endereco || '').slice(0, 120), pg, pagaCom, moto: p.moto && motoboys().some(m => m.id === p.moto) ? p.moto : padraoMoto() };
}
const tItens = p => p.itens.reduce((s, i) => s + (+i.qtd || 0) * (+i.preco || 0), 0);
const tP = p => tItens(p) + (p.ent ? +p.ent.taxa || 0 : 0);
const trocoDe = p => p.pg === 'dinheiro' && p.pagaCom > 0 ? Math.round((p.pagaCom - tP(p)) * 100) / 100 : null;
function msgMoto(p) {
  const L = ['*Entrega – ' + NOME + '*'];
  if (p.rot) L.push('Cliente: ' + p.rot);
  L.push('Bairro: ' + p.ent.bairro); if (p.end) L.push('Endereço: ' + p.end);
  L.push(''); p.itens.filter(i => +i.qtd > 0 && String(i.nome).trim()).forEach(i => L.push(`${i.qtd} ${i.nome}`));
  L.push('', `*Total a cobrar: ${brl(tP(p))}*` + (p.ent.taxa ? ` (já com ${brl(p.ent.taxa)} de entrega)` : ''));
  const tr = trocoDe(p);
  if (p.pg) L.push('Pagamento: ' + FORMAS[p.pg] + (tr != null ? ` – cliente paga com ${brl(p.pagaCom)}` : ''));
  if (tr != null && tr > 0) L.push(`*Levar troco: ${brl(tr)}*`);
  return L.join('\n');
}
const zapMoto = (t, id) => 'https://wa.me/' + zapNum(motoDe(id).zap) + '?text=' + encodeURIComponent(t);
function blocoPed(p, pi) {
  const bs = bairrosEnt(), tr = trocoDe(p), fora = p.ent && !bs.some(b => b.nome === p.ent.bairro);
  return `<div class="pent">
    <div class="pr2"><label>Cliente / mesa<input data-pr="${pi}" value="${esc(p.rot)}" placeholder="opcional"></label>
      <label>Entrega<select data-pb="${pi}"><option value="">Retirada no balcão</option>${bs.map(b => `<option${p.ent && p.ent.bairro === b.nome ? ' selected' : ''}>${esc(b.nome)}</option>`).join('')}${fora ? `<option selected>${esc(p.ent.bairro)}</option>` : ''}</select></label></div>
    ${!bs.length ? `<p class="mut" style="margin:4px 0">${DONO ? 'Para somar a taxa sozinho, cadastre os bairros e as taxas em ⚙ Configurações.' : 'Peça ao dono para cadastrar os bairros e as taxas de entrega.'}</p>` : ''}
    ${fora ? `<p class="avs">O bairro "${esc(p.ent.bairro)}" não está na tabela: confira a taxa.</p>` : p.ent && !(+p.ent.taxa) ? '<p class="avs">Digite a taxa de entrega cobrada do cliente.</p>' : ''}
    ${p.ent ? `<div class="pr2"><label>Taxa de entrega (R$)<input type="text" inputmode="decimal" autocomplete="off" placeholder="0,00" data-pt="${pi}" value="${vBR(p.ent.taxa)}"></label>
      <label>Endereço<input data-pe="${pi}" value="${esc(p.end)}" placeholder="opcional"></label></div>` : ''}
    ${p.ent && motoboys().length > 1 ? `<div class="pr2"><label>Motoboy<select data-pm="${pi}">${motoboys().map(m => `<option value="${esc(m.id)}"${m.id === p.moto ? ' selected' : ''}>${esc(m.nome)}</option>`).join('')}</select></label><span></span></div>` : ''}
    <div class="pr2"><label>Pagamento<select data-pg="${pi}"><option value="">—</option>${Object.entries(FORMAS).map(([k, v]) => `<option value="${k}"${p.pg === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
      ${p.pg === 'dinheiro' ? `<label>Cliente paga com (R$)<input type="text" inputmode="decimal" autocomplete="off" data-pp="${pi}" value="${vBR(p.pagaCom)}" placeholder="ex.: 50"></label>` : SC[p.pg] ? '<small class="mut" style="align-self:center">Sem cobrança: fica registrado o que foi feito, mas não entra nas vendas nem no caixa.</small>' : '<span></span>'}</div>
    ${tr != null ? `<p class="troco${tr < 0 ? ' neg' : ''}">${tr >= 0 ? 'Troco: <b>' + brl(tr) + '</b>' : 'Falta <b>' + brl(-tr) + '</b>: o valor dado é menor que o total'}</p>` : ''}
  </div>`;
}
// ---------- pedido repetido ----------
// Mesmo cliente + mesmos itens (com a taxa) = parece repetido. Só avisa: pode ser outro pedido igual.
const hhmm = ts => ts ? new Date(+ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
const sigItens = its => (its || []).filter(i => +i.qtd > 0 && String(i.nome || '').trim()).map(i => nm(i.nome) + 'x' + (+i.qtd)).sort().join(',');
const sigV = v => sigItens(v.itens) ? nm(v.mesa || v.rot || '') + '|' + sigItens(v.itens) : '';
// Número do pedido no nome (ex.: "#1234", "Pedido 1234", "Ped. 87"): o mesmo número no mesmo dia é repetido, a qualquer hora
const numP = s => { const m = String(s || '').match(/#\s*(\d{2,})|\b(?:pedido|ped|n[º°o]?)\.?\s*(\d{2,})|\b(\d{4,})\b/i); return m ? (m[1] || m[2] || m[3]).replace(/^0+(?=\d)/, '') : ''; };
// Nome parecido: igual, um contém o outro ("Mesa 3 Marlon" / "Marlon"), ou 1-2 letras de diferença ("Taize"/"Taise", "Geraldo"/"Gerado").
// Números diferentes nunca são o mesmo ("Mesa 2" ≠ "Mesa 3"). Valor parecido: até R$ 2 ou 8% de diferença.
function simNome(a, b) { const A = nm(a), B = nm(b); if (!A || !B) return false;
  const na = (A.match(/\d+/g) || []).join(','), nb = (B.match(/\d+/g) || []).join(','); if (na && nb && na !== nb) return false;
  if (A === B || (A.length >= 4 && B.includes(A)) || (B.length >= 4 && A.includes(B))) return true;
  const fa = A.replace(/\bmesa\b/g, '').trim().split(' ')[0] || '', fb = B.replace(/\bmesa\b/g, '').trim().split(' ')[0] || '';
  if (fa.length >= 4 && fb.length >= 4 && lev(fa, fb) <= (Math.min(fa.length, fb.length) >= 6 ? 2 : 1)) return true;
  return Math.min(A.length, B.length) >= 5 && lev(A, B) <= 2; }
const pertoV = (x, y) => Math.abs(x - y) <= Math.max(2, 0.08 * Math.max(x, y)) && Math.max(x, y) > 0;
const sigP = p => { const it = sigItens(p.itens.concat(p.ent && +p.ent.taxa > 0 ? [{ nome: `Taxa de entrega (${p.ent.bairro})`, qtd: 1 }] : []));
  return it && sigItens(p.itens) ? nm(p.rot) + '|' + it : ''; };
function repetidoDe(p, pi) {
  const sg = sigP(p); if (!sg) return '';
  // Com nome ou número do cliente: compara com o dia todo (serve para lançar os pedidos de ontem hoje).
  // Sem nome: só com os lançados nos últimos 40 min (dois pedidos iguais sem nome no mesmo dia são comuns).
  const ed = pend.editando, n = numP(p.rot), comNome = !!nm(p.rot), quando = v => (v.data === hoje() ? 'às ' : 'em ' + br(v.data) + ' às ') + hhmm(v.ts);
  const outras = vendas.filter(v => v.data === pend.data && !(ed && v.id === ed.id));
  const vn = n && outras.find(v => numP(v.rot || v.mesa) === n);
  if (vn) return 'Parece repetido: o pedido ' + n + ' já foi lançado (' + quando(vn) + ').';
  const v = outras.find(v => sigV(v) === sg && (comNome || Date.now() - (+v.ts || 0) < 40 * 60000));
  if (v) return 'Parece repetido: igual ao pedido lançado ' + quando(v) + (v.rot || v.mesa ? ' (' + (v.rot || v.mesa) + ')' : '') + '.';
  const vp = comNome && outras.find(v => simNome(p.rot, v.rot || v.mesa) && pertoV(tP(p), valCard(v)));
  if (vp) return 'Parece repetido: parecido com o pedido de ' + (vp.rot || vp.mesa) + ' (' + brl(valCard(vp)) + ') lançado ' + quando(vp) + '.';
  const j = pend.pedidos.findIndex(q => sigP(q) === sg || (n && numP(q.rot) === n));
  return j > -1 && j < pi ? 'Parece repetido: igual ao pedido ' + (j + 1) + ' desta conferência.' : '';
}
const itemVazio = () => ({ nome: '', cat: 'outro', qtd: 1, preco: 0, novo: true });
function renderPrev() {
  const P = $('#prev'); if (!pend) { P.innerHTML = ''; return; }
  const ed = pend.editando, varios = pend.pedidos.length > 1, nP = pend.pedidos.filter(p => tP(p) > 0).length;
  const tv = pend.pedidos.reduce((s, p) => s + tP(p), 0), td = pend.despesas.reduce((s, d) => s + d.valor, 0);
  const temNovo = pend.pedidos.some(p => p.itens.some(i => i.novo && i.nome));
  P.innerHTML = `<datalist id="dlMenu">${menu.map(m => `<option value="${esc(m.nome)}">`).join('')}</datalist>
  ${ed ? '<p class="edt">Corrigindo um lançamento. Mude o que precisar e toque em <b>Salvar correção</b>.</p>' : '<h3 class="pvt">Confira antes de salvar</h3>'}
  ${pend.motivo ? `<p class="avs">Não salvei sozinho porque ${esc(pend.motivo)}. Confira e toque em Salvar.</p>` : ''}
  ${pend.aviso ? `<p class="avs">${esc(pend.aviso)}</p>` : ''}
  ${pend.texto && !ed ? `<div class="ouv"><small>O que você mandou (escrito ou falado):</small>${esc(pend.texto)}</div>` : ''}
  <label class="pdt">Data do lançamento <input type="date" data-pdata value="${esc(pend.data)}"></label>
  ${pend.pedidos.map((p, pi) => { const rp = repetidoDe(p, pi); return `<div class="ped">
    ${rp ? `<p class="avs">${esc(rp)} Se for outro pedido igual, pode salvar. <button class="gho mini" data-rmp="${pi}">Tirar este</button></p>` : ''}
    ${varios ? `<div class="pedh"><b>Pedido ${pi + 1}${p.rot ? ' · ' + esc(p.rot) : ''}</b><span>${brl(tP(p))}</span><button class="x" data-rmp="${pi}" aria-label="Tirar o pedido ${pi + 1}">×</button></div>` : ''}
    ${p.itens.map((i, n) => `<div class="it">
      <div class="inw"><input data-p="${pi}" data-i="${n}" data-f="nome" list="dlMenu" value="${esc(i.nome)}" placeholder="Nome do item" aria-label="Item">${i.novo && i.nome ? '<span class="novo">novo</span>' : ''}</div>
      <label>Qtd<input type="number" inputmode="numeric" min="0" data-p="${pi}" data-i="${n}" data-f="qtd" value="${i.qtd || ''}"></label>
      <label>Preço<input type="text" inputmode="decimal" autocomplete="off" placeholder="0,00" data-p="${pi}" data-i="${n}" data-f="preco" value="${vBR(i.preco)}"></label>
      <b class="num">${brl(i.qtd * i.preco)}</b>
      <button class="x" data-rm="${pi}.${n}" aria-label="Tirar ${esc(i.nome || 'item')}">×</button></div>`).join('')}
    ${p.ent ? `<div class="itx"><span>Taxa de entrega (${esc(p.ent.bairro)})</span><b>${brl(+p.ent.taxa || 0)}</b></div>` : ''}
    <button class="gho mini" data-addi="${pi}" style="margin-top:8px">+ Adicionar item</button>
    ${!ed && !p.ent ? (() => { const nmM = p.rot ? meNomeDe(p.rot) : '', ab = nmM && meDe(meId(nmM));
      return `<div class="pmesa"><span>🍽 Consumo no local?</span><button class="sec mini" data-pmesa="${pi}">${ab ? 'Pôr na ' + esc(nmM) + ' (aberta)' : nmM ? 'Abrir ' + esc(nmM) : 'Abrir mesa'}</button>${ab ? `<button class="gho mini" data-pmesa="${pi}" data-fecha>Juntar e fechar a conta</button>` : ''}<small class="mut">Na mesa, o pedido fica aberto até fechar a conta. "Salvar" lá embaixo = venda já paga.</small></div>`; })() : ''}
    ${blocoPed(p, pi)}</div>`; }).join('')}
  ${!ed && pend.pedidos.length ? '<button class="gho mini" data-addp style="margin:4px 0 8px">+ Outro pedido</button>' : ''}
  ${pend.despesas.length ? `<table style="margin-top:8px"><thead><tr><th>Despesa</th><th class="num">Valor</th><th></th></tr></thead><tbody>
  ${pend.despesas.map((d, n) => `<tr><td><input data-dt="${n}" list="dlTipos" value="${esc(d.tipo)}" aria-label="Categoria"><small class="mut" style="display:block">${esc(d.descricao)}${catList().some(c => nm(c) === nm(d.tipo)) ? '' : ' · <b>categoria nova</b>'}</small></td><td><input class="p" type="text" inputmode="decimal" autocomplete="off" placeholder="0,00" data-d="${n}" value="${vBR(d.valor)}" aria-label="Valor"></td><td><button class="x" data-rmd="${n}" aria-label="Tirar despesa">×</button></td></tr>`).join('')}
  </tbody></table>` : ''}
  <div class="row" style="margin-top:12px;justify-content:space-between">${pend.pedidos.length ? `<span>Vendas <span class="tot">${brl(tv)}</span>${varios ? ` <small class="mut">(${nP} pedido${nP === 1 ? '' : 's'})</small>` : ''}</span>` : ''}${td ? `<span>Despesas <b>${brl(td)}</b></span>` : ''}</div>
  ${temNovo ? '<p class="mut">Itens “novo” entram no cardápio com o preço que você colocar.</p>' : ''}
  <button class="svbt" id="salvar" style="margin-top:12px">${ed ? '✔ Salvar correção' : nP > 1 ? `✔ Salvar ${nP} pedidos` : '✔ Salvar lançamento'}</button>
  <div class="row" style="margin-top:8px;justify-content:center"><button class="gho" id="desc" style="flex:0 0 auto">${ed ? 'Cancelar correção' : 'Descartar'}</button></div>`;
}
$('#prev').addEventListener('input', e => { const t = e.target; if (!pend || t.dataset.f !== 'nome') return;
  const m = menu.find(x => nm(x.nome) === nm(t.value)); if (!m) return;
  const pr = $('#prev').querySelector(`[data-p="${t.dataset.p}"][data-i="${t.dataset.i}"][data-f="preco"]`); if (pr) pr.value = vBR(m.preco); });
$('#prev').addEventListener('change', e => { const t = e.target; if (!pend) return;
  if (t.dataset.pdata !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(t.value)) pend.data = t.value;
  if (t.dataset.dt !== undefined) pend.despesas[+t.dataset.dt].tipo = fixCat(t.value.trim() || 'Outros');
  if (t.dataset.d !== undefined) pend.despesas[+t.dataset.d].valor = Math.max(0, numBR(t.value));
  if (t.dataset.i !== undefined) { const it = pend.pedidos[+t.dataset.p].itens[+t.dataset.i];
    if (t.dataset.f === 'nome') { const v = t.value.trim(), m = v ? menu.find(x => nm(x.nome) === nm(v)) || acharItem(v) : null;
      // escolheu do cardápio: pega nome e preço de lá; senão vira item novo
      if (m) Object.assign(it, { nome: m.nome, cat: m.cat || 'outro', preco: +m.preco || 0, novo: false }); else Object.assign(it, { nome: v, novo: true }); }
    else it[t.dataset.f] = Math.max(0, t.dataset.f === 'preco' ? numBR(t.value) : +t.value || 0); }
  const P = k => pend.pedidos[+t.dataset[k]];
  if (t.dataset.pr !== undefined) P('pr').rot = t.value.trim().slice(0, 40);
  if (t.dataset.pb !== undefined) { const p = P('pb'), b = acharBairro(t.value);
    p.ent = !t.value ? null : b ? { bairro: String(b.nome), taxa: +b.taxa || 0 } : { bairro: t.value, taxa: p.ent ? p.ent.taxa : 0 }; }
  if (t.dataset.pt !== undefined && P('pt').ent) P('pt').ent.taxa = Math.max(0, numBR(t.value));
  if (t.dataset.pm !== undefined) { P('pm').moto = t.value; if (!motoDe(t.value).sp) localStorage.setItem('bc-moto', t.value); }
  if (t.dataset.pe !== undefined) P('pe').end = t.value.trim().slice(0, 120);
  if (t.dataset.pg !== undefined) P('pg').pg = t.value;
  if (t.dataset.pp !== undefined) P('pp').pagaCom = Math.max(0, numBR(t.value));
  renderPrev(); });
$('#prev').addEventListener('click', async e => { const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.fechaok !== undefined) { $('#prev').innerHTML = ''; ultimo = null; return; }
  if (t.dataset.mo !== undefined) { const ref = t.dataset.mv, mo = t.dataset.mo, box = t.parentElement; if (t.getAttribute('aria-pressed') === 'true') return;
    box.querySelectorAll('button').forEach(b => { b.disabled = true; });
    let novo = null; for (let i = 0; i < 20 && !(novo = await trocaMoto(ref, mo).catch(() => false)) && novo !== false; i++) await new Promise(r => setTimeout(r, 200));
    box.querySelectorAll('button').forEach(b => { b.disabled = false; });
    if (!novo) { msg('Não consegui trocar o motoboy. Verifique a internet ou corrija pela aba Vendas.'); return; }
    if (!motoDe(mo).sp) localStorage.setItem('bc-moto', mo);
    // a venda pode ter ganhado outro id: atualiza os botões e o Desfazer
    $('#prev').querySelectorAll('[data-mv="' + ref + '"]').forEach(b => { b.dataset.mv = novo; b.setAttribute('aria-pressed', String(b.dataset.mo === mo)); });
    $('#prev').querySelectorAll('[data-edsal="' + ref + '"]').forEach(b => { b.dataset.edsal = novo; });
    if (ultimo) ultimo.ids = ultimo.ids.map(x => x === ref ? novo : x);
    msg('Entrega registrada para ' + motoDe(mo).nome + '. ✔'); return; }
  if (t.dataset.edsal !== undefined) { t.disabled = true; // a venda pode demorar um instante para chegar na lista
    for (let i = 0; i < 20 && !abrirEd(t.dataset.edsal); i++) await new Promise(r => setTimeout(r, 200));
    if (pend && pend.editando) { ultimo = null; msg('Acrescente o que faltou e toque em Salvar.'); } else { t.disabled = false; msg('Não achei a venda ainda. Tente pela aba Vendas.'); } return; }
  if (t.dataset.desfaz !== undefined && ultimo) { const u = ultimo; ultimo = null; t.disabled = true;
    try { for (const k of u.ids) await db.doc(k).delete(); } catch (er) { msg('Não consegui desfazer tudo: apague na lista de lançamentos.'); return; }
    pend = Object.assign(u.pend, { motivo: '' }); renderPrev(); msg('Desfeito: nada ficou salvo. Corrija e toque em Salvar.'); return; }
  if (!pend) return;
  if (t.dataset.rm) { const [pi, n] = t.dataset.rm.split('.').map(Number); pend.pedidos[pi].itens.splice(n, 1); renderPrev(); }
  else if (t.dataset.rmp !== undefined) { pend.pedidos.splice(+t.dataset.rmp, 1);
    if (!pend.pedidos.length && !pend.despesas.length) { pend = null; msg('Pedido repetido tirado. Nada foi salvo.'); } renderPrev(); }
  else if (t.dataset.rmd !== undefined) { pend.despesas.splice(+t.dataset.rmd, 1); renderPrev(); }
  else if (t.dataset.pmesa !== undefined) { await pedidoNaMesa(+t.dataset.pmesa, t.dataset.fecha !== undefined); return; }
  else if (t.dataset.addi !== undefined) { const pi = +t.dataset.addi; pend.pedidos[pi].itens.push(itemVazio()); renderPrev();
    $(`#prev [data-p="${pi}"][data-i="${pend.pedidos[pi].itens.length - 1}"][data-f="nome"]`).focus(); }
  else if (t.dataset.addp !== undefined) { pend.pedidos.push(novoPed({}, [itemVazio()])); renderPrev();
    $(`#prev [data-p="${pend.pedidos.length - 1}"][data-i="0"][data-f="nome"]`).focus(); }
  else if (t.id === 'desc') { const ed = pend.editando; pend = null; renderPrev(); msg(ed ? 'Correção cancelada. Nada mudou.' : ''); }
  else if (t.id === 'salvar') salvar(t); });

async function salvar(btn, auto) {
  const ed = pend.editando, copia = JSON.parse(JSON.stringify(pend)), ids = [];
  const peds = pend.pedidos.map(p => Object.assign({}, p, { itens: p.itens.filter(i => i.qtd > 0 && String(i.nome).trim()) })).filter(p => p.itens.length);
  const ds = pend.despesas.filter(d => d.valor > 0);
  if (!peds.length && !ds.length) { msg(ed ? 'Ficou vazio. Para tirar esse lançamento, use o botão Apagar na lista.' : 'Não tem nada para salvar.'); return; }
  if (btn) btn.disabled = true; msg('Salvando…');
  const ts = ed && ed.ts ? +ed.ts : Date.now();
  try {
    for (const p of peds) { const total = tP(p), tr = trocoDe(p);
      // a taxa vira uma linha "Taxa de entrega (Bairro)": é assim que a aba Motoboy reconhece o bairro da entrega
      const itens = p.itens.map(i => ({ nome: i.nome, cat: i.cat, qtd: i.qtd, preco: i.preco }))
        .concat(p.ent && +p.ent.taxa > 0 ? [{ nome: `Taxa de entrega (${p.ent.bairro})`, cat: 'outro', qtd: 1, preco: +p.ent.taxa }] : []);
      const r1 = await db.collection('vendas').add(Object.assign({ data: pend.data, texto: String(pend.texto || '').slice(0, 2000), ts, itens, total },
        p.rot ? { rot: p.rot, mesa: p.rot } : {}, p.ent ? { tipo: 'entrega', bairro: p.ent.bairro, moto: p.moto } : {}, p.end ? { endereco: p.end } : {},
        SC[p.pg] ? { sc: p.pg, total: 0, valorCardapio: total, pagamento: {} } : p.pg ? { pagamento: { [p.pg]: total } } : {}, tr != null ? { pagaCom: p.pagaCom, troco: tr } : {})); if (r1 && r1.id) { ids.push('vendas/' + r1.id); p.vref = 'vendas/' + r1.id; } }
    for (const d of ds) { const r2 = await db.collection('despesas').add({ data: pend.data, tipo: d.tipo, descricao: d.descricao, valor: d.valor, ts }); if (r2 && r2.id) ids.push('despesas/' + r2.id); }
    const novos = new Map(); peds.forEach(p => p.itens.forEach(i => { if (i.novo && i.preco > 0 && !/^pedido\b/i.test(String(i.nome).trim()) && !menu.some(m => nm(m.nome) === nm(i.nome))) novos.set(nm(i.nome), i); }));
    for (const i of novos.values()) await db.collection('cardapio').add({ nome: i.nome, cat: i.cat, preco: i.preco });
  } catch (e) { if (btn) btn.disabled = false; if (auto) { renderPrev(); } msg('Não salvou. Verifique a internet e tente de novo.'); return; }
  ultimo = ed ? null : { ids, pend: copia };
  // Correção: o novo já está salvo; agora tira o antigo
  let aviso = '';
  if (ed) { try { await db.doc(ed.k + '/' + ed.id).delete(); } catch (e) { aviso = ' Mas não consegui tirar o lançamento antigo: apague ele na lista.'; } }
  pend = null; renderPrev(); $('#txt').value = ''; $('#thumb').hidden = true;
  msg((ed ? 'Correção salva! ✔' : (auto ? 'Salvo sozinho! ✔ ' : '') + (peds.length > 1 ? peds.length + ' pedidos salvos! ✔' : auto ? '' : 'Salvo! ✔')) + aviso + (!DONO && ds.length ? ' As despesas ficam visíveis só para o dono.' : ''));
  // Depois de salvar: troco de cada pedido e, nas entregas, qual motoboy levou (o pedido em si o dono manda pelo WhatsApp)
  const util = peds.filter(p => p.ent || trocoDe(p) != null);
  const resumo = auto ? peds.map(p => `<p style="margin:0 0 6px"><b>${esc(p.rot || (p.ent ? p.ent.bairro : 'Balcão'))}</b> · ${esc(p.itens.map(i => i.qtd + ' ' + i.nome).join(', '))} · <b>${brl(tP(p))}</b>${p.pg ? ' · ' + esc(FORMAS[p.pg]) : ''}</p>`).join('') : '';
  const vid = !ed && peds.length === 1 ? ids.find(x => x.startsWith('vendas/')) : null;
  const desf = (vid ? `<button class="sec mini" data-edsal="${esc(vid)}" style="margin:8px 8px 0 0">+ Acrescentar itens</button>` : '') + (ultimo ? '<button class="gho mini" data-desfaz style="margin:8px 8px 0 0">Desfazer</button>' : '');
  if (!util.length && (auto || ultimo || vid)) $('#prev').innerHTML = `<div class="okbox">${resumo}${desf}<button class="gho mini" data-fechaok style="margin-top:8px">Fechar</button></div>`;
  if (util.length) $('#prev').innerHTML = `<div class="okbox">${resumo}${util.map((p, i) => { const tr = trocoDe(p), nome = p.rot || (p.ent ? p.ent.bairro : 'Pedido ' + (i + 1));
    return `<div class="okp"><span><b>${esc(nome)}</b> · ${brl(tP(p))}${tr != null ? `<small>${tr >= 0 ? 'Troco: <b>' + brl(tr) + '</b>' : 'Falta ' + brl(-tr)} (paga com ${brl(p.pagaCom)})</small>` : ''}</span>
      ${p.ent && p.vref ? `<div class="mopc"><span>🛵 Quem levou?</span>${motoboys().map(m => `<button class="mini" data-mv="${esc(p.vref)}" data-mo="${esc(m.id)}" aria-pressed="${m.id === p.moto}">${esc(m.nome)}${m.sp ? ' <small>(sem repasse)</small>' : ''}</button>`).join('')}</div>` : ''}</div>`; }).join('')}
    ${desf}<button class="gho mini" data-fechaok style="margin-top:8px">Fechar</button></div>`;
}
const ehMesa = p => !p.ent && !!p.rot && (/^mesa\s*\d+$/i.test(meNomeDe(p.rot)) || !!meDe(meId(meNomeDe(p.rot))));
function mostraNotaMesa(nota, sozinha) { if (!nota) return; if (sozinha) msg('');
  $('#msg').insertAdjacentHTML('beforeend', (sozinha ? '' : ' ') + nota);
  const b = $('#verMesas'); if (b) b.onclick = () => { meSel = null; mostraAba('mesa'); renderMesas(); window.scrollTo({ top: 0 }); }; }
// Manda o pedido para a mesa sem perguntar. Se veio a forma de pagamento, já fecha a conta.
async function pedidoMesaAuto(p) {
  const nome = meNomeDe(p.rot), id = meId(nome);
  const itens = p.itens.filter(i => +i.qtd > 0 && String(i.nome).trim()).map(i => Object.assign({ nome: i.nome, cat: i.cat || 'outro', qtd: +i.qtd, preco: +i.preco || 0 }, i.novo ? { novo: true } : {}));
  try {
    await meAtualiza();
    if (itens.length) {
      if (meDe(id)) await meMuda(id, o => { itens.forEach(i => { const j = o.itens.find(x => nm(x.nome) === nm(i.nome) && +x.preco === +i.preco); if (j) j.qtd = (+j.qtd || 0) + i.qtd; else o.itens.push(i); }); });
      else { await db.doc('mesas/' + id).set({ nome, itens, pagos: [], aberta: Date.now(), ts: Date.now(), por: QUEM }); await meAtualiza(); }
    }
    const m = meDe(id); if (!m) return esc(nome) + ': não está aberta';
    const anot = itens.length ? 'anotado ' + itens.map(i => i.qtd + ' ' + i.nome).join(', ') : '';
    if (!p.pg) return `<b>${esc(nome)}</b>: ${esc(anot)} (fica aberta, total ${brl(meTotal(m))}) ✔`;
    const semP = (m.itens || []).filter(i => !(+i.preco > 0));
    if (semP.length) return `<b>${esc(nome)}</b>: ${esc(anot)}. Para fechar, ponha o preço de ${esc(semP.map(i => i.nome).join(', '))} na aba Mesas.`;
    if (p.pg === 'dinheiro' && +p.pagaCom > 0) await meMuda(id, o => { o.pagos.push({ valor: +p.pagaCom, forma: 'dinheiro', ts: Date.now(), por: QUEM }); });
    const tot = meTotal(meDe(id)), tr = p.pg === 'dinheiro' && +p.pagaCom > tot ? +p.pagaCom - tot : 0;
    meSel = id; meFR = p.pg; await meFecharConta();
    return `<b>${esc(nome)}</b> fechada: ${brl(tot)} no ${esc(FORMAS[p.pg] || p.pg)}${tr ? ' · troco <b>' + brl(tr) + '</b>' : ''} ✔ Entrou nas vendas.`;
  } catch (e) { return esc(nome) + ': não consegui salvar. Verifique a internet.'; }
}
// Pedido da conferência vai para uma mesa (abre a mesa, ou soma na que já está aberta), em vez de virar venda
async function pedidoNaMesa(pi, fechar) {
  const p = pend && pend.pedidos[pi]; if (!p) return;
  let nome = p.rot ? meNomeDe(p.rot) : ''; if (!nome) { nome = meNomeDe(prompt('Qual mesa? (número ou nome, ex.: 5, Balcão do poste)') || ''); if (!nome) return; }
  const id = meId(nome), itens = p.itens.filter(i => +i.qtd > 0 && String(i.nome).trim()).map(i => Object.assign({ nome: i.nome, cat: i.cat || 'outro', qtd: +i.qtd, preco: +i.preco || 0 }, i.novo ? { novo: true } : {}));
  if (!itens.length) { msg('Esse pedido está sem itens.'); return; }
  msg('Mandando para a ' + nome + '…');
  try {
    await meAtualiza();
    if (meDe(id)) await meMuda(id, o => { itens.forEach(i => { const j = o.itens.find(x => nm(x.nome) === nm(i.nome) && +x.preco === +i.preco); if (j) j.qtd = (+j.qtd || 0) + i.qtd; else o.itens.push(i); }); });
    else await db.doc('mesas/' + id).set({ nome, itens, pagos: [], aberta: Date.now(), ts: Date.now(), por: QUEM });
  } catch (e) { msg('Não consegui mandar para a mesa. Verifique a internet.'); return; }
  pend.pedidos.splice(pi, 1); if (!pend.pedidos.length && !pend.despesas.length) { pend = null; $('#txt').value = ''; $('#thumb').hidden = true; }
  renderPrev();
  meSel = id; meFechando = !!fechar; meFR = null; meUlt = null;
  if (fechar) { mostraAba('mesa'); renderMesas(); setTimeout(() => { const f = $('#meFecha'); if (f) f.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 100); return; }
  msg(`Anotado na ${nome} ✔ `); $('#msg').insertAdjacentHTML('beforeend', '<button class="gho mini" id="verMesa">Ver a mesa</button>');
  $('#verMesa').onclick = () => { mostraAba('mesa'); meSel = id; renderMesas(); window.scrollTo({ top: 0 }); };
}
// Troca o motoboy de uma venda salva. O funcionário não pode alterar venda, então salva uma cópia e apaga a antiga (igual ao Corrigir).
// Devolve a referência da venda (pode mudar), null se ela ainda não chegou na lista.
async function trocaMoto(ref, mo) {
  const id = ref.split('/')[1], v = vendas.find(x => x.id === id); if (!v) return null;
  const novo = Object.assign({}, v, { moto: mo }); delete novo.id;
  if (DONO) { await db.doc(ref).set(novo); return ref; }
  const r = await db.collection('vendas').add(novo); await db.doc(ref).delete(); return 'vendas/' + r.id;
}
// Corrigir um lançamento da lista: abre de novo na conferência
$('#hist').addEventListener('click', e => { const b = e.target.closest('[data-ed]'); if (b) abrirEd(b.dataset.ed); });
function abrirEd(ref) {
  const [k, id] = ref.split('/');
  if (k === 'vendas') { const v = vendas.find(x => x.id === id); if (!v) return false;
    const its = (v.itens || []).map(i => ({ nome: i.nome, cat: i.cat || 'outro', qtd: +i.qtd || 0, preco: +i.preco || 0, novo: false }));
    const p = novoPed({ rotulo: v.rot || v.mesa || '', bairro: v.bairro || '', endereco: v.endereco || '', pagamento: SC[v.sc] ? v.sc : Object.keys(v.pagamento || {}).find(x => +v.pagamento[x] > 0), pagaCom: v.pagaCom, moto: v.moto }, its);
    // a taxa guardada na venda vale mais que a da tabela (a tabela pode ter mudado depois)
    const tx = its.find(i => ehTaxa(i.nome)); if (p.ent && tx) p.ent.taxa = +tx.preco || 0;
    pend = { data: v.data, texto: v.texto || '', pedidos: [p], despesas: [], aviso: '', editando: { k, id, ts: v.ts } }; }
  else if (k === 'despesas') { const d = desp.find(x => x.id === id); if (!d) return false;
    pend = { data: d.data, texto: '', pedidos: [], despesas: [{ tipo: fixCat(d.tipo), descricao: d.descricao || '', valor: +d.valor || 0 }], aviso: '', editando: { k, id, ts: d.ts } }; }
  else return false;
  mostraAba('lanc'); msg(''); renderPrev(); $('#prev').scrollIntoView({ behavior: 'smooth', block: 'start' }); return true;
}
$('#limpar').onclick = () => { $('#txt').value = ''; $('#thumb').hidden = true; $('#part').textContent = ''; pend = null; renderPrev(); msg(''); };

// ---------- cardápio por foto ----------
$('#mFoto').onchange = async e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f || !S) return;
  const st = $('#mFotoMsg'); st.textContent = 'Lendo o cardápio… (pode levar uns 20 segundos)';
  try { const img = await encolher(f, 2000);
    const r = await pedirJSON(`Esta é a foto de um cardápio de lanchonete brasileira. Liste todos os itens que têm preço. Para cada um: nome como está no cardápio (curto), categoria (dog, lanche, combo, porcao, bebida, doce ou outro) e preço em reais (número). Responda SÓ com JSON: {"itens":[{"nome":"X-Salada","cat":"lanche","preco":21}]}`, { images: [img] });
    const vistos = new Set(menu.map(m => nm(m.nome)));
    const novos = ((r && r.itens) || []).filter(i => i && i.nome && !vistos.has(nm(i.nome)) && vistos.add(nm(i.nome)));
    for (const i of novos) await db.collection('cardapio').add({ nome: String(i.nome).slice(0, 60), cat: CATS[i.cat] ? i.cat : 'outro', preco: +i.preco || 0 });
    st.textContent = novos.length ? `${novos.length} itens adicionados. Confira os preços e preencha o custo de cada um.` : 'Não achei itens novos nessa foto.'; }
  catch (err) { st.textContent = ERR_IA[err && err.code] || 'Não consegui ler. Tente outra foto, reta e com mais luz.'; } };

// ---------- funcionários ----------
function renderEq() {
  $('#eqL').innerHTML = equipe.length ? equipe.map((p, i) => `<li><span>${esc(p.nome)}<small>Diária ${brl(p.diaria)}</small></span><button class="sec" data-eqd="${i}">Trabalhou</button><button class="del" data-eqx="${i}" aria-label="Tirar ${esc(p.nome)}">×</button></li>`).join('') : '<li class="mut">Nenhum funcionário cadastrado.</li>';
}
const salvaEq = () => db.doc('cfg/equipe').set({ pessoas: equipe });
$('#eqAdd').onclick = async () => { const n = $('#eqN').value.trim(), d = +$('#eqD').value; if (!n || !(d > 0)) { $('#eqMsg').textContent = 'Preencha nome e diária.'; return; }
  equipe = [...equipe, { nome: n, diaria: d }]; try { await salvaEq(); $('#eqN').value = ''; $('#eqD').value = ''; $('#eqMsg').textContent = ''; } catch (e) { $('#eqMsg').textContent = 'Não salvou.'; } };
$('#eqL').addEventListener('click', async e => { const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.eqx !== undefined) { if (!confirm('Tirar ' + (equipe[+b.dataset.eqx] || {}).nome + ' da lista de diárias?')) return; equipe = equipe.filter((_, i) => i !== +b.dataset.eqx); try { await salvaEq(); } catch (er) {} }
  else if (b.dataset.eqd !== undefined) { const p = equipe[+b.dataset.eqd], d = $('#dt').value || hoje();
    try { await db.collection('despesas').add({ data: d, tipo: fixCat('funcionario'), descricao: 'Diária – ' + p.nome, valor: p.diaria, ts: Date.now() }); $('#eqMsg').textContent = `Diária de ${p.nome} lançada em ${br(d)}.`; }
    catch (er) { $('#eqMsg').textContent = 'Não salvou.'; } } });

// ---------- contar a gaveta escrevendo ou falando ----------
// Lê frases como "3 notas de 20, 5 de 10 e moedas: 8 de 1 real, 6 de 50 centavos" aqui mesmo no celular (sem IA).
const UNI = { zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13,
  quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60,
  setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300, trezentas: 300, quatrocentos: 400, quinhentos: 500,
  seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900, mil: 1000 };
const ehN = w => Object.prototype.hasOwnProperty.call(UNI, w || '');
const TIPO = /^(notas?|cedulas?|moedas?)$/, VALIDOS = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 50, 100, 200];
function contarGaveta(s) {
  const t = String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/r\$/g, ' ')
    .replace(/(\d)\.(\d{3})(?!\d)/g, '$1$2').replace(/(\d),(\d)/g, '$1.$2').replace(/(\d)\s*x\s*(\d)/g, '$1 x $2')
    .replace(/[^a-z0-9.]+/g, ' ').replace(/\.(?!\d)/g, ' ').trim().split(/\s+/).filter(Boolean);
  // números por extenso viram algarismos ("vinte e cinco" = 25; mas em "vinte e duas de dez", "duas" é outra quantidade)
  const W = [];
  for (let i = 0; i < t.length; i++) {
    if (!ehN(t[i])) { W.push(t[i]); continue; }
    let tot = 0, cur = 0, j = i;
    for (;;) {
      const v = UNI[t[j]];
      if (v === 1000) { tot += (cur || 1) * 1000; cur = 0; } else cur += v;
      if (t[j + 1] === 'e' && ehN(t[j + 2]) && !/^(de|x|notas?|moedas?|cedulas?)$/.test(t[j + 3] || '')) { j += 2; continue; }
      break;
    }
    W.push(String(tot + cur)); i = j;
  }
  const num = w => /^\d+(\.\d+)?$/.test(w || '') ? +w : null, itens = [];
  let avulso = 0, moedaCtx = false;
  for (let i = 0; i < W.length;) {
    if (/^moedas?$/.test(W[i])) moedaCtx = true; else if (/^(notas?|cedulas?)$/.test(W[i])) moedaCtx = false;
    // Item: [quantidade] [notas|moedas] (de|x|vezes) [notas|moedas de] valor [centavos|reais]
    let j = i, q = num(W[j]); if (q !== null) j++;
    let tipo = TIPO.test(W[j]) ? W[j++] : null;
    const sep = /^(de|x|vezes)$/.test(W[j]); if (sep) j++;
    if (TIPO.test(W[j])) { tipo = W[j++]; if (W[j] === 'de') j++; }
    let v = (q !== null && (sep || tipo)) || (q === null && tipo && sep) ? num(W[j]) : null;
    if (v !== null) {
      j++;
      const moeda = tipo ? /^moeda/.test(tipo) : moedaCtx;
      if (/^centavos?$/.test(W[j])) { v /= 100; j++; }
      else if (/^(reais|real)$/.test(W[j])) j++;
      else if ((moeda && [5, 10, 25, 50].includes(v)) || v === 25) v /= 100;
      itens.push({ q: q === null ? 1 : q, v }); i = j; continue;
    }
    // Número solto: valor em reais ("e mais 15 reais em moeda", "37 reais e 50 centavos")
    const n = num(W[i]);
    if (n !== null && !TIPO.test(W[i + 1])) avulso += /^centavos?$/.test(W[i + 1]) ? n / 100 : n;
    i++;
  }
  const total = Math.round((itens.reduce((s, x) => s + x.q * x.v, 0) + avulso) * 100) / 100;
  return { itens, avulso, total };
}
function gaveta(tx, alvo, res) {
  const ler = () => {
    const txt = $(tx).value, r = contarGaveta(txt), b = v => v >= 2 ? 'nota' : 'moeda';
    if (!r.itens.length && !r.avulso) { $(res).innerHTML = txt.trim() ? '<p class="mut">Não entendi. Escreva assim: 3 notas de 20, 5 de 10, 8 moedas de 1 real.</p>' : ''; return; }
    $(res).innerHTML = '<ul class="gvl">' + r.itens.map(x => `<li><span>${x.q} ${b(x.v)}${x.q === 1 ? '' : 's'} de ${brl(x.v)}${VALIDOS.includes(x.v) ? '' : ' <span class="bx">confira</span>'}</span><b>${brl(x.q * x.v)}</b></li>`).join('')
      + (r.avulso ? `<li><span>Valor solto</span><b>${brl(r.avulso)}</b></li>` : '') + `<li class="t"><span>Total</span><b>${brl(r.total)}</b></li></ul>`;
    $(alvo).value = r.total; $(alvo).dispatchEvent(new Event('input', { bubbles: true }));
  };
  $(tx).addEventListener('input', ler);
  return () => { $(tx).value = ''; $(res).innerHTML = ''; };
}
const abGLimpa = gaveta('#abG', '#abTr', '#abGR'), fGLimpa = gaveta('#fG', '#fDi', '#fGR');

// ---------- abertura do caixa ----------
// Fica no mesmo registro do fechamento (fechamentos/<dia>), que o funcionário já pode criar e alterar.
let fechs = [], trocoPad = 0, abModo = null, dtMexido = false, fDtMexido = false;
const hora = ts => new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const fechado = f => !!f && f.contado !== undefined;
const ontem = () => { const d = new Date(); d.setDate(d.getDate() - 1); return ds(d); };
// Caixa aberto e ainda não fechado: o de hoje ou o de ontem (lanchonete que fecha depois da meia-noite)
const caixaAberto = () => [hoje(), ontem()].map(d => fechs.find(x => x.id === d)).find(f => f && f.abertura && !fechado(f)) || null;
$('#dt').addEventListener('change', () => { dtMexido = true; });
function abRender() {
  const a = caixaAberto(), fh = fechs.find(x => x.id === hoje()), fo = fechs.find(x => x.id === ontem());
  let info = '', novo = false;
  if (a) info = `<b>Caixa aberto</b> ${a.id === hoje() ? 'hoje' : 'ontem'} às ${hora(a.abertura.ts)}${a.abertura.por ? ' por ' + esc(a.abertura.por) : ''} · troco ${brl(a.abertura.troco)}${a.abertura.corrigidoTs ? ` <small class="mut">(corrigido${a.abertura.corrigidoPor ? ' por ' + esc(a.abertura.corrigidoPor) : ''}; era ${brl(a.abertura.original)})</small>` : ''}`;
  else if (fechado(fh)) info = `<b>Caixa de hoje fechado</b>${fh.fechadoTs ? ' às ' + hora(fh.fechadoTs) : ''} ✔`;
  else if (fechado(fo) && fo.fechadoTs && Date.now() - fo.fechadoTs < 8 * 36e5) { info = `<b>Caixa de ontem fechado</b> às ${hora(fo.fechadoTs)} ✔`; novo = true; }
  // Caixa de ontem ainda aberto depois das 6h: os lançamentos voltam para hoje, com atalho para lançar em ontem
  const ontemTarde = a && a.id === ontem() && new Date().getHours() >= 6;
  const vaiOntem = ontemTarde && dtMexido && $('#dt').value === a.id;
  if (ontemTarde) { info += `<br><small>O caixa de ontem (${br(a.id)}) ainda não foi fechado. Os lançamentos estão indo para <b>${vaiOntem ? 'ontem' : 'hoje'}</b>.</small> <button class="gho mini" id="abOntem" type="button">${vaiOntem ? 'Lançar em hoje' : 'Lançar pedido de ontem'}</button>`; novo = true; }
  const form = !!abModo || !info;
  $('#ab').hidden = false; $('#abFora').hidden = !form; $('#abDentro').hidden = form; $('#ab').classList.toggle('on', !form);
  $('#abInfo').innerHTML = info; $('#abCor').hidden = !a; $('#abNovo').hidden = !novo;
  $('#abNao').hidden = !abModo; $('#abDelL').hidden = !(abModo === 'cor' && a && DONO);
  $('#abTit').textContent = abModo === 'cor' ? 'Corrigir o troco da abertura' : 'Abrir o caixa';
  $('#abTx').textContent = abModo === 'cor' ? 'Quanto tinha de troco na gaveta quando o caixa abriu?' : 'O caixa de hoje ainda não foi aberto. Conte o troco que está na gaveta antes de começar a vender.';
  $('#abBt').textContent = abModo === 'cor' ? 'Salvar troco' : 'Abrir caixa';
  if (form && document.activeElement !== $('#abTr') && $('#abTr').value === '') $('#abTr').value = abModo === 'cor' && a ? a.abertura.troco : (trocoPad || '');
  // O dia do caixa aberto vira o dia padrão dos lançamentos e do fechamento
  const dia = a ? a.id : hoje();
  if (!dtMexido) $('#dt').value = ontemTarde ? hoje() : dia;
  if (!fDtMexido && $('#fDt').value !== dia) { $('#fDt').value = dia; setTimeout(() => fLoad(true)); }
}
const abModoSet = m => { abModo = m; $('#abTr').value = ''; abGLimpa(); $('#abMsg').textContent = ''; abRender(); if (m) $('#abTr').focus(); };
$('#abCor').onclick = () => abModoSet('cor');
$('#abNovo').onclick = () => abModoSet('novo');
$('#abNao').onclick = () => abModoSet(null);
$('#abInfo').addEventListener('click', e => { if (!e.target.closest('#abOntem')) return; dtMexido = true;
  $('#dt').value = $('#dt').value === ontem() ? hoje() : ontem(); $('#dt').dispatchEvent(new Event('change')); abRender(); msg('Lançamentos indo para ' + ($('#dt').value === hoje() ? 'hoje' : 'ontem (' + br(ontem()) + ')') + '.'); });
// Dono: apagar a abertura (abriu no dia errado ou sem querer). O que já foi lançado no fechamento continua.
$('#abDel').onclick = async () => {
  const a = caixaAberto(); if (!a || !DONO) return;
  if (!confirm('Apagar a abertura do caixa de ' + br(a.id) + '? As vendas lançadas não são apagadas.')) return;
  const doc = Object.assign({}, a); delete doc.id; delete doc.abertura; delete doc.troco;
  $('#abDel').disabled = true;
  try {
    if (Object.keys(doc).filter(k => k !== 'data').length) await db.doc('fechamentos/' + a.id).set(doc);
    else await db.doc('fechamentos/' + a.id).delete();
    abModo = null; $('#abTr').value = ''; abGLimpa(); $('#abMsg').textContent = ''; fDtMexido = false; dtMexido = false; fLoad(true);
  } catch (e) { $('#abMsg').textContent = 'Não consegui apagar. Verifique a internet.'; }
  $('#abDel').disabled = false;
};
$('#abBt').onclick = async () => {
  const t = $('#abTr').value.trim(), v = +t;
  if (t === '' || !(v >= 0)) { $('#abMsg').textContent = 'Digite quanto tem de troco na gaveta (pode ser 0).'; return $('#abTr').focus(); }
  const a = caixaAberto(), cor = abModo === 'cor' && a, d = cor ? a.id : hoje();
  if (!cor && fechado(fechs.find(x => x.id === d))) { $('#abMsg').textContent = 'O caixa de hoje já foi fechado.'; return; }
  const ab = cor ? Object.assign({}, a.abertura, { troco: v, corrigidoTs: Date.now(), corrigidoPor: QUEM, original: a.abertura.original !== undefined ? a.abertura.original : a.abertura.troco }) : { troco: v, ts: Date.now(), por: QUEM };
  const doc = Object.assign({}, fechs.find(x => x.id === d) || {}, { data: d, abertura: ab, troco: v }); delete doc.id;
  $('#abBt').disabled = true; $('#abMsg').textContent = 'Salvando…';
  try {
    await db.doc('fechamentos/' + d).set(doc);
    abModo = null; $('#abTr').value = ''; abGLimpa(); $('#abMsg').textContent = ''; fDtMexido = false; fLoad(true);
    if (v > 0 && v !== trocoPad) { trocoPad = v; salvaGeral({ meta, troco: v }).catch(() => {}); }
  } catch (e) { $('#abMsg').textContent = 'Não salvou. Verifique a internet e tente de novo.'; }
  $('#abBt').disabled = false;
};

// ---------- fechamento ----------
$('#fDt').value = hoje();
const fG = id => +$('#' + id).value || 0;
const fVals = () => ({ troco: fG('fTr'), contado: fG('fDi'), saidas: fG('fSa'), pix: fG('fPx'), debito: fG('fDb'), credito: fG('fCr'), cartao: fG('fDb') + fG('fCr'), ifood: fG('fIf') });
// Cartão separado em débito e crédito (fechamentos antigos só têm "cartao": contam como débito)
const cDeb = f => f.debito !== undefined ? +f.debito || 0 : (f.credito === undefined ? +f.cartao || 0 : 0);
const cCre = f => +f.credito || 0;
// Taxas da maquininha e do iFood (% que descontam), guardadas em cfg/geral.taxas pelo dono
const TXK = { debito: 'Débito', credito: 'Crédito', pix: 'Pix', ifood: 'iFood' };
const txs = () => (geral && typeof geral.taxas === 'object' && geral.taxas) || {};
const taxaDe = f => { const t = txs(); return (cDeb(f) * (+t.debito || 0) + cCre(f) * (+t.credito || 0) + (+f.pix || 0) * (+t.pix || 0) + (+f.ifood || 0) * (+t.ifood || 0)) / 100; };
function txLoad() { if (!$('#txSal').hidden) return; document.querySelectorAll('[data-tx]').forEach(i => { if (document.activeElement !== i) { const v = +txs()[i.dataset.tx]; i.value = v ? v : ''; } });
}
$('#txBox').addEventListener('input', e => { if (e.target.closest('[data-tx]')) { $('#txSal').hidden = false; $('#txMsg').textContent = 'Não salvo ainda'; } });
$('#txSal').addEventListener('click', async () => { if (!DONO) return;
  const t = Object.assign({}, txs()); document.querySelectorAll('[data-tx]').forEach(x => { t[x.dataset.tx] = Math.max(0, Math.min(50, +String(x.value).replace(',', '.') || 0)); });
  $('#txMsg').textContent = 'Salvando…';
  try { await salvaGeral({ taxas: t }); geral.taxas = t; $('#txMsg').textContent = 'Taxas salvas ✔'; $('#txSal').hidden = true; txLoad(); fCalc(); render(); }
  catch (err) { $('#txMsg').textContent = 'Não salvou. Verifique a internet.'; } });
const fDin = v => (+v.contado || 0) - (+v.troco || 0) + (+v.saidas || 0);
function fCalc() {
  const v = fVals(), d = $('#fDt').value, din = fDin(v), out = v.pix + v.cartao + v.ifood, rec = din + out,
    lan = vendas.filter(x => x.data === d).reduce((s, x) => s + sumV(x), 0), df = rec - lan;
  $('#fRes').innerHTML = `<tr><td>Dinheiro das vendas<small class="mut" style="display:block">gaveta − troco + o que saiu do caixa</small></td><td class="num">${brl(din)}</td></tr>
    <tr><td>Pix + débito + crédito + iFood</td><td class="num">${brl(out)}</td></tr><tr><td><b>Total recebido</b></td><td class="num"><b>${brl(rec)}</b></td></tr>
    <tr><td>Vendas lançadas no painel (${br(d)})</td><td class="num">${brl(lan)}</td></tr>` +
    (DONO && taxaDe(v) > 0 ? `<tr><td>Taxas descontadas (cartão, Pix, iFood)<small class="mut" style="display:block">estimativa pelas suas taxas</small></td><td class="num">− ${brl(taxaDe(v))}</td></tr>` : '');
  const st = $('#fSt');
  if (!v.contado && !out) { st.textContent = ''; st.className = 'fst'; return; }
  if (Math.abs(df) < 1) { st.textContent = 'Bateu ✔'; st.className = 'fst ok'; }
  else if (df > 0) { st.textContent = 'Sobrou ' + brl(df) + ' — faltou lançar alguma venda?'; st.className = 'fst so'; }
  else { st.textContent = 'Faltou ' + brl(-df) + ' — confira troco, saídas ou vendas lançadas'; st.className = 'fst fa'; }
}
function fLoad(force) {
  abRender(); renderFMoto(); fValeDica();
  if (!force && $('.fc').contains(document.activeElement)) return;
  const f = fechs.find(x => x.id === $('#fDt').value), ab = f && f.abertura; fGLimpa();
  $('#fTr').value = f && f.troco !== undefined ? (+f.troco || 0) : (trocoPad || '');
  // Com abertura registrada, o troco vem dela. O dono pode corrigir aqui mesmo (inclusive em dia já fechado).
  $('#fTr').readOnly = !!ab && !DONO;
  $('#fAb').textContent = ab ? `Aberto às ${hora(ab.ts)}${ab.por ? ' por ' + ab.por : ''} com ${brl(ab.troco)} de troco.${ab.corrigidoTs ? ' (corrigido; era ' + brl(ab.original) + ')' : ''}${DONO && fechado(f) ? ' Se estiver errado, corrija o fundo de troco e salve de novo.' : ''}` : 'Sem abertura registrada neste dia: digite o fundo de troco.';
  [['fDi', 'contado'], ['fSa', 'saidas'], ['fPx', 'pix'], ['fIf', 'ifood']].forEach(([i, k]) => { $('#' + i).value = f && +f[k] ? +f[k] : ''; });
  $('#fDb').value = f && cDeb(f) ? cDeb(f) : ''; $('#fCr').value = f && cCre(f) ? cCre(f) : '';
  $('#fMsg').textContent = fechado(f) ? 'Fechamento já salvo para este dia' + (f.fechadoPor ? ' (' + f.fechadoPor + ')' : '') : ''; fCalc();
}
$('.fc').addEventListener('input', e => { if (e.target.id !== 'fDt') fCalc(); });
$('#fDt').addEventListener('change', () => { fDtMexido = true; fLoad(true); });
$('#fSal').onclick = async () => {
  const d = $('#fDt').value || hoje(), v = fVals(), agora = Date.now(); $('#fSal').disabled = true; fDtMexido = true;
  const doc = Object.assign({}, fechs.find(x => x.id === d) || {}, { data: d, ts: agora, fechadoTs: agora, fechadoPor: QUEM }, v); delete doc.id;
  // Fundo de troco corrigido no fechamento: a abertura acompanha
  if (doc.abertura && +doc.abertura.troco !== v.troco) doc.abertura = Object.assign({}, doc.abertura, { troco: v.troco, corrigidoTs: agora, corrigidoPor: QUEM, original: doc.abertura.original !== undefined ? doc.abertura.original : doc.abertura.troco });
  try { await db.doc('fechamentos/' + d).set(doc); $('#fMsg').textContent = 'Salvo ✔ — separe ' + brl(v.troco) + ' de troco para amanhã.';
    if (v.troco > 0 && v.troco !== trocoPad) { trocoPad = v.troco; await salvaGeral({ meta, troco: trocoPad }); } }
  catch (e) { $('#fMsg').textContent = 'Não salvou. Verifique a internet.'; }
  $('#fSal').disabled = false;
};
function fPie(a, b) {
  const F = fechs.filter(x => String(x.data) >= a && String(x.data) <= b), s = { Dinheiro: 0, Pix: 0, 'Débito': 0, 'Crédito': 0, iFood: 0 };
  F.forEach(x => { s.Dinheiro += Math.max(0, fDin(x)); s.Pix += +x.pix || 0; s['Débito'] += cDeb(x); s['Crédito'] += cCre(x); s.iFood += +x.ifood || 0; });
  const e = Object.entries(s).filter(x => x[1] > 0), t = e.reduce((m, x) => m + x[1], 0);
  $('#fPie').innerHTML = t ? pie(e, t) : '<p class="mut">Nenhum fechamento salvo neste período.</p>';
}

// ---------- motoboy ----------
const mdt = $('#mdt'); mdt.value = hoje(); $('#pDt').value = hoje();
const rep = b => !b ? 0 : (b.repasse !== undefined && b.repasse !== null && b.repasse !== '') ? (+b.repasse || 0) : (+b.taxa || 0);
const dw = s => new Date(s + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' });
function carregaDia() { if ($('#mSalv')) { $('#mSalv').hidden = true; $('#mDesf').hidden = true; }
  const d = mdt.value, f = mdias.find(x => x.data === d), ent = {};
  if (f) (Array.isArray(f.entregas) ? f.entregas : []).forEach(e => { ent[String(e.b)] = { q: +e.q || 0, t: +e.t || 0 }; });
  dia = f ? { diaria: +f.diaria || 0, ifood: +f.ifood || 0, obs: String(f.obs || ''), ent, auto: f.auto === true, folga: f.folga === true } : { diaria: +motoDe(mSel).diaria || 0, ifood: 0, obs: '', ent, auto: true, folga: false };
  $('#mDia').value = dia.diaria; $('#mIf').value = dia.ifood || ''; $('#mObs').value = dia.obs;
  $('#mst').textContent = f ? 'Dia já lançado' : 'Dia ainda não lançado'; renderDia();
}
function docDia() {
  const e = Object.entries(dia.ent).filter(([, x]) => x.q > 0).map(([b, x]) => ({ b, q: x.q, t: x.t }));
  const o = { data: mdt.value, diaria: dia.diaria, ifood: dia.ifood, obs: dia.obs, entregas: e, auto: !!dia.auto, folga: !!dia.folga, moto: mSel, ts: Date.now() }; o.total = mTot(o); return o;
}
function renderDia() {
  if (!dia) return;
  const nomes = [...mcfg.bairros.map(b => String(b.nome)), ...Object.keys(dia.ent).filter(n => !mcfg.bairros.some(b => b.nome === n))];
  $('#mBai').innerHTML = nomes.map(n => { const b = mcfg.bairros.find(x => x.nome === n), e = dia.ent[n] || { q: 0, t: rep(b) };
    return `<div class="bai"><span><b>${esc(n)}</b><small>${brl(e.t)} por entrega</small></span><span class="num">${e.q ? brl(e.q * e.t) : ''}</span>
    <span class="stp"><button class="mn" data-st="-1" data-b="${esc(n)}" aria-label="Menos uma em ${esc(n)}">−</button><b>${e.q}</b><button data-st="1" data-b="${esc(n)}" aria-label="Mais uma em ${esc(n)}">+</button></span></div>`; }).join('') || '<p class="mut">Cadastre os bairros em ⚙ Configurações.</p>';
  const o = docDia(), q = o.entregas.reduce((s, e) => s + e.q, 0);
  $('#mFolga').textContent = dia.folga ? 'Folga ✔ (tirar)' : 'Folga'; $('#mFolga').classList.toggle('on', !!dia.folga);
  $('#mAuto').innerHTML = dia.auto ? 'Contando sozinho pelos pedidos de entrega lançados no caixa.' : 'Ajustado à mão. <button class="gho mini" id="mVolta">Voltar a contar pelos pedidos</button>';
  $('#mTot').textContent = brl(o.total); $('#mFix').textContent = brl(o.diaria + eTot(o)); $('#mIfT').textContent = brl(o.ifood);
  $('#mDet').textContent = `Diária ${brl(o.diaria)} + ${q} avulsa${q === 1 ? '' : 's'} ${brl(eTot(o))}`;
  renderMsg(); renderEnt();
}
// Lista de entregas do dia (vem das vendas marcadas como entrega)
const PAGN = { pix: 'Pix', debito: 'Débito', credito: 'Crédito', cartao: 'Cartão', dinheiro: 'Dinheiro', ifood: 'iFood' };
function bairroDe(v) {
  if (v.bairro) return String(v.bairro);
  const tx = (Array.isArray(v.itens) ? v.itens : []).map(i => String(i.nome || '')).find(n => /taxa de entrega/i.test(n));
  const m = tx && tx.match(/\(([^)]+)\)/); if (m) return m[1].trim();
  const t = nm(String(v.texto || '')), b = bairrosEnt().find(x => t.includes(nm(x.nome))); return b ? String(b.nome) : 'Sem bairro';
}
function renderEnt() {
  const d = mdt.value, lista = vendas.filter(v => v.data === d && (v.tipo === 'entrega' || v.bairro) && motoV(v) === mSel)
    .map(v => ({ v, b: bairroDe(v) })).sort((a, b) => (+a.v.ts || 0) - (+b.v.ts || 0));
  const sel = $('#mEntF'), atual = sel.value, bs = [...new Set(lista.map(x => x.b))].sort((a, b) => a.localeCompare(b));
  sel.innerHTML = '<option value="">Todos os bairros</option>' + bs.map(b => `<option${b === atual ? ' selected' : ''}>${esc(b)}</option>`).join('');
  const vis = lista.filter(x => !sel.value || x.b === sel.value);
  $('#mEntN').textContent = '(' + lista.length + ')';
  $('#mEnt').innerHTML = vis.length ? vis.map(({ v, b }) => {
    const h = v.ts ? new Date(+v.ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
    const pg = Object.entries(v.pagamento || {}).filter(([, x]) => +x > 0).map(([k]) => PAGN[k] || k).join(' + ') || 'a receber';
    const cli = v.mesa || String(v.texto || '').split(/[:(,]/)[0];
    return `<li><span class="hr">${esc(h)}</span><span><b>${esc(cli)}</b> · ${esc(b)}${v.canal === 'ifood' ? ' · iFood' : ''}<small>${esc(pg)} · ${esc(String(v.texto || ''))}</small></span><span class="num">${brl(v.total)}</span></li>`;
  }).join('') : '<li class="mut">Nenhuma venda de entrega lançada neste dia.</li>';
  const tot = vis.reduce((s, x) => s + (+x.v.total || 0), 0);
  $('#mEntT').textContent = vis.length ? `${vis.length} entrega${vis.length === 1 ? '' : 's'} · ${brl(tot)} em pedidos` : '';
}
// ---------- o dia do motoboy conta sozinho pelos pedidos de entrega ----------
// Cada pedido de entrega = 1 entrega no bairro, paga pelo repasse da tabela. Bairro fora da tabela usa o repasse do "Fora".
// Só o dono grava (o funcionário não mexe na aba Motoboy). Dia ajustado à mão (auto=false) não é mexido.
let vendasOk = false, mdiasOk = false, smTm = null;
function contaPedidos(d, m) {
  const cont = {}, fora = bairrosEnt().find(x => nm(x.nome) === 'fora');
  vendas.filter(v => v.data === d && (v.tipo === 'entrega' || v.bairro) && motoV(v) === m).forEach(v => {
    const dito = bairroDe(v); if (dito === 'Sem bairro') return;
    // "Fora" junta os bairros pagos pelo mesmo repasse do Fora (ex.: Mato Alto, Barbacena) e os que não estão na tabela
    const c = acharBairro(dito), vaiFora = fora && (!c || (c !== fora && rep(c) === rep(fora)));
    const nome = vaiFora ? String(fora.nome) : c ? String(c.nome) : dito;
    (cont[nome] = cont[nome] || { q: 0, t: vaiFora ? rep(fora) : c ? rep(c) : 0 }).q++; });
  return cont;
}
function sincMoto() { if (!DONO || !mcfgOk || !vendasOk || !mdiasOk) return; clearTimeout(smTm); smTm = setTimeout(rodaSinc, 600); }
async function rodaSinc() {
  const lim = ds(new Date(Date.now() - 40 * 864e5)), ord = a => a.sort((x, y) => x.b.localeCompare(y.b));
  const dias = new Set(vendas.filter(v => (v.tipo === 'entrega' || v.bairro) && String(v.data) >= lim).map(v => v.data));
  mdiasAll.filter(x => x.auto === true && String(x.data) >= lim).forEach(x => dias.add(x.data)); // pedido apagado: conta de novo
  for (const d of dias) for (const m of motoboys()) {
    if (m.sp) continue;
    if (mDirty && d === mdt.value && m.id === mSel) continue;
    const f = mdiasAll.find(x => x.data === d && motoV(x) === m.id); if (f && f.auto !== true) continue;
    const entregas = ord(Object.entries(contaPedidos(d, m.id)).map(([b, x]) => ({ b, q: x.q, t: x.t })));
    const antes = f ? ord((f.entregas || []).map(e => ({ b: String(e.b), q: +e.q || 0, t: +e.t || 0 }))) : null;
    if ((antes && JSON.stringify(antes) === JSON.stringify(entregas)) || (!f && !entregas.length)) continue;
    const o = Object.assign({ diaria: +m.diaria || 0, ifood: 0, obs: '' }, f || {}, { data: d, entregas, auto: true, moto: m.id, ts: Date.now() }); delete o.id; o.total = mTot(o);
    try { await db.doc('motodias/' + (f && f.id ? f.id : mId(d, m.id))).set(o); } catch (e) { /* tenta de novo na próxima mudança */ }
  }
}
$('#mAuto').addEventListener('click', e => { if (!e.target.closest('#mVolta') || !dia) return; dia.auto = true; dia.ent = contaPedidos(mdt.value, mSel); agenda(); });
$('#mEntF').addEventListener('change', renderEnt);
$('#mEntBox').open = localStorage.getItem('bc-entregas-aberto') !== '0';
$('#mEntBox').addEventListener('toggle', () => localStorage.setItem('bc-entregas-aberto', $('#mEntBox').open ? '1' : '0'));
const valesMoto = (a, b) => vales.filter(v => v.quem === mSel && (!a || String(v.data) > a) && (!b || String(v.data) <= b));
function saldo() { return mdias.reduce((s, x) => s + mTot(x), 0) - mpags.reduce((s, p) => s + (+p.valor || 0), 0) - valesMoto().reduce((s, v) => s + (+v.valor || 0), 0); }
function renderMsg() {
  if (!dia) return; const o = docDia();
  const mm = motoDe(mSel), L = ['*' + NOME + ' – ' + (motoboys().length > 1 ? 'Motoboy ' + mm.nome : 'Motoboy') + '*', dw(o.data), '', 'Diária: ' + brl(o.diaria)];
  if (o.entregas.length) { L.push('Avulsas:'); o.entregas.forEach(e => L.push(`  ${e.b}: ${e.q} × ${brl(e.t)} = ${brl(e.q * e.t)}`)); }
  L.push('*Diária + avulsas: ' + brl(o.diaria + eTot(o)) + '*', '', '*iFood: ' + brl(o.ifood) + '*', '', '*TOTAL DO DIA: ' + brl(o.total) + '*');
  const f = mdias.find(x => x.data === o.data), sl = saldo() - (f ? mTot(f) : 0) + o.total;
  L.push('Acumulado a receber: ' + brl(sl));
  const t = L.join('\n'); $('#mMsg').textContent = t; $('#mWa').href = 'https://wa.me/' + zapNum(mm.zap) + '?text=' + encodeURIComponent(t);
}
// Toda mudança no dia do motoboy espera o botão "Salvar dia" (o dono pediu confirmação em toda edição)
function agenda() { mDirty = true; $('#mst').textContent = 'Não salvo ainda'; $('#mSalv').hidden = false; $('#mDesf').hidden = false; renderDia(); }
const trocaDia = () => { if (!mDirty) return true; if (confirm('Você mexeu no dia do motoboy e não salvou. Salvar agora?')) salvaDia(); else mDirty = false; return true; };
function salvaDia() {
  const d = mdt.value, o = docDia();
  const m = mSel; $('#mst').textContent = 'Salvando…'; $('#mSalv').disabled = true;
  mQ = mQ.then(() => db.doc('motodias/' + mId(d, m)).set(o)).then(() => { mDirty = false; $('#mst').textContent = 'Salvo ✔'; $('#mSalv').hidden = true; $('#mDesf').hidden = true; })
    .catch(() => { $('#mst').textContent = 'Não salvou. Verifique a internet e toque em Salvar de novo.'; }).then(() => { $('#mSalv').disabled = false; });
}
$('#mBai').addEventListener('click', e => { const b = e.target.closest('[data-st]'); if (!b || !dia) return; const n = b.dataset.b;
  const c = mcfg.bairros.find(x => x.nome === n), cur = dia.ent[n] || { q: 0, t: rep(c) }; dia.auto = false;
  cur.q = Math.max(0, cur.q + (+b.dataset.st)); if (cur.q === 0 && !dia.ent[n]) return; dia.ent[n] = cur; agenda(); });
$('#mDia').addEventListener('input', e => { dia.diaria = +e.target.value || 0; agenda(); });
$('#mIf').addEventListener('input', e => { dia.ifood = +e.target.value || 0; agenda(); });
$('#mObs').addEventListener('input', e => { dia.obs = e.target.value; agenda(); });
mdt.addEventListener('change', () => { trocaDia(); carregaDia(); });
$('#mSalv').onclick = () => salvaDia();
$('#mDesf').onclick = () => { mDirty = false; $('#mSalv').hidden = true; $('#mDesf').hidden = true; carregaDia(); $('#mst').textContent = 'Mudanças desfeitas'; };
window.addEventListener('beforeunload', e => { if (mDirty || document.querySelector('#menu tr.sujo')) { e.preventDefault(); e.returnValue = ''; } });
$('#mCop').onclick = () => { navigator.clipboard.writeText($('#mMsg').textContent).then(() => { $('#mCop').textContent = 'Copiado ✔'; setTimeout(() => { $('#mCop').textContent = 'Copiar'; }, 2000); }, () => { $('#mCop').textContent = 'Segure no texto para copiar'; }); };
function renderAcerto() {
  const sl = saldo(); $('#mSal').textContent = brl(sl);
  const ps = [...mpags].sort((a, b) => String(b.data).localeCompare(String(a.data)) || (+b.ts || 0) - (+a.ts || 0)), ult = ps[0];
  let tx = ult ? 'Último pagamento: ' + dw(ult.data) + ' (' + brl(ult.valor) + ')' : 'Nenhum pagamento registrado ainda';
  const prox = pgCfg() ? pagDias(pgCfg(), hoje(), dAdd(hoje(), 62))[0] : null;
  if (prox) tx += ' · Próximo acerto: ' + dw(prox); else if (ult) { const n = new Date(String(ult.data) + 'T12:00'); n.setDate(n.getDate() + 14); tx += ' · Próximo acerto: ' + dw(ds(n)); }
  const qz = mdias.filter(x => !ult || String(x.data) > String(ult.data)), qi = qz.reduce((s, x) => s + (+x.ifood || 0), 0), qf = qz.reduce((s, x) => s + mTot(x), 0) - qi;
  const qv = valesMoto(ult ? String(ult.data) : null).reduce((s, v) => s + (+v.valor || 0), 0);
  $('#mQz').textContent = qz.length || qv ? `Desde o último pagamento: diária + avulsas ${brl(qf)} · iFood ${brl(qi)}${qv ? ' · vales − ' + brl(qv) : ''}` : '';
  $('#mUlt').textContent = tx; $('#pTudo').textContent = 'Pagar tudo (' + brl(Math.max(0, sl)) + ')';
  const lista = [...qz].sort((a, b) => String(b.data).localeCompare(String(a.data)));
  $('#mDias').innerHTML = lista.length ? lista.map(x => { const q = (Array.isArray(x.entregas) ? x.entregas : []).reduce((s, e) => s + (+e.q || 0), 0);
    return `<li><span>${esc(dw(String(x.data)))}<small>Diária + ${q} avulsas ${brl(mTot(x) - (+x.ifood || 0))} · iFood ${brl(x.ifood)}</small></span><span class="num">${brl(mTot(x))}</span><button class="del" data-ver="${esc(x.data)}">Abrir</button></li>`; }).join('') : '<li class="mut">Nada lançado depois do último pagamento.</li>';
  $('#mPags').innerHTML = ps.length ? ps.slice(0, 20).map(p => `<li><span>${esc(dw(String(p.data)))}<small>${esc(p.obs || '')}</small></span><span class="num">${brl(p.valor)}</span><button class="del" data-del="motopag/${esc(p.id)}">Apagar</button></li>`).join('') : '<li class="mut">—</li>';
}
$('#mDias').addEventListener('click', e => { const b = e.target.closest('[data-ver]'); if (!b) return; mdt.value = b.dataset.ver; carregaDia(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
$('#pTudo').onclick = () => { $('#pVal').value = Math.max(0, saldo()).toFixed(2); };
$('#pAdd').onclick = async () => { const v = +$('#pVal').value; if (!(v > 0)) { $('#pVal').focus(); return; }
  try { await db.collection('motopag').add({ data: $('#pDt').value || hoje(), moto: mSel, valor: v, obs: $('#pObs').value.trim(), ts: Date.now() }); $('#pVal').value = ''; $('#pObs').value = ''; }
  catch (e) { $('#mUlt').textContent = 'Não registrou o pagamento. Verifique a internet.'; } };
// ---------- funcionário: acerto do motoboy no fechamento do caixa (só leitura) ----------
// Conta pelos pedidos de entrega lançados no dia + diária. Ajustes à mão e iFood ficam na aba Motoboy, do dono.
function renderFMoto() { if (DONO) return;
  const d = $('#fDt').value || hoje(), l = motoboys(), temRep = bairrosEnt().some(b => b.repasse !== undefined);
  const ents = vendas.filter(v => v.data === d && (v.tipo === 'entrega' || v.bairro));
  const ms = l.filter(m => l.length === 1 || ents.some(v => motoV(v) === m.id));
  if (!ms.length) { $('#fMoto').innerHTML = ''; return; }
  if (!temRep) { $('#fMoto').innerHTML = '<h3>Acerto do motoboy</h3><p class="mut" style="margin:0">Aparece aqui depois que o dono abrir o app uma vez.</p>'; return; }
  $('#fMoto').innerHTML = `<h3>Acerto do motoboy · ${esc(br(d))}</h3>` + ms.map(m => {
    const c = Object.entries(contaPedidos(d, m.id)).sort((a, b) => a[0].localeCompare(b[0])), dia = +m.diaria || 0;
    const tot = dia + c.reduce((s, [, x]) => s + x.q * x.t, 0), q = c.reduce((s, [, x]) => s + x.q, 0);
    return `${l.length > 1 ? `<p style="margin:8px 0 0"><b>${esc(m.nome)}</b></p>` : ''}<table><tbody>
      ${dia ? `<tr><td>Diária</td><td class="num">${brl(dia)}</td></tr>` : ''}
      ${c.map(([b, x]) => `<tr><td>${esc(b)}: ${x.q} × ${brl(x.t)}</td><td class="num">${brl(x.q * x.t)}</td></tr>`).join('')}
      ${!q ? '<tr><td class="mut">Nenhuma entrega lançada</td><td></td></tr>' : ''}
      <tr><td><b>A pagar${l.length > 1 ? ' ao ' + esc(m.nome) : ''}</b></td><td class="num"><b>${brl(tot)}</b></td></tr></tbody></table>`; }).join('') +
    '<p class="mut" style="margin:6px 0 0;font-size:13px">Pelos pedidos de entrega lançados no caixa. O dono confere na aba Motoboy.</p>';
}
$('#fDt').addEventListener('change', renderFMoto);

// ---------- funcionário: entregas de hoje por motoboy (sem repasse nem pagamentos) ----------
function renderFEnt() { if (DONO) return; renderFMoto();
  const l = motoboys(), sel = $('#fEntM'), atual = sel.value, d = hoje();
  $('#fEntML').hidden = l.length < 2;
  sel.innerHTML = '<option value="">Todos</option>' + l.map(m => `<option value="${esc(m.id)}"${m.id === atual ? ' selected' : ''}>${esc(m.nome)}</option>`).join('');
  const ents = vendas.filter(v => v.data === d && (v.tipo === 'entrega' || v.bairro)).sort((a, b) => (+a.ts || 0) - (+b.ts || 0));
  const grupos = l.filter(m => !sel.value || m.id === sel.value).map(m => ({ m, vs: ents.filter(v => motoV(v) === m.id) }));
  $('#fEnt').innerHTML = !ents.length ? '<p class="mut">Nenhuma entrega lançada hoje.</p>' : grupos.map(({ m, vs }) => `
    ${l.length > 1 ? `<h3 class="mgr"><span>${esc(m.nome)}</span><span class="mut">${vs.length} entrega${vs.length === 1 ? '' : 's'}</span></h3>` : `<p class="mut" style="margin:8px 0 0">${vs.length} entrega${vs.length === 1 ? '' : 's'} hoje</p>`}
    <ul class="lst">${vs.map(v => { const h = v.ts ? new Date(+v.ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
      const pg = Object.entries(v.pagamento || {}).filter(([, x]) => +x > 0).map(([k]) => PAGN[k] || k).join(' + ') || 'a receber';
      return `<li><span><b>${esc(h)}</b> · ${esc(v.mesa || v.rot || 'Cliente')} · ${esc(bairroDe(v))}<small>${esc(pg)}${+v.troco > 0 ? ' · levar troco ' + brl(v.troco) : ''}</small></span><span class="num">${brl(v.total)}</span><span></span></li>`; }).join('') || '<li class="mut">Nenhuma ainda.</li>'}</ul>`).join('');
}
$('#fEntM').addEventListener('change', renderFEnt);
// ---------- vários motoboys ----------
function filtraMoto() { mdias = mdiasAll.filter(x => motoV(x) === mSel); mpags = mpagsAll.filter(x => motoV(x) === mSel); }
function renderMSel() { const l = motoboys(), v = localStorage.getItem('bc-moto-aba'); if (!l.some(m => m.id === mSel)) mSel = l.some(m => m.id === v) ? v : l[0].id;
  $('#mSelL').hidden = l.length < 2; $('#mSel').innerHTML = l.map(m => `<option value="${esc(m.id)}"${m.id === mSel ? ' selected' : ''}>${esc(m.nome)}</option>`).join(''); }
$('#mSel').addEventListener('change', e => { trocaDia(); mSel = e.target.value; localStorage.setItem('bc-moto-aba', mSel); filtraMoto(); carregaDia(); renderAcerto(); renderRel(); });
// cMDirty: tem mudança não salva; nada recarrega a lista por cima dela (ex.: saiu do app para pegar o WhatsApp e voltou)
let cMot = [], cMDirty = false;
const cMAviso = () => { $('#cMMsg').textContent = '⚠ Falta clicar em "Salvar motoboys" para valer.'; };
function renderMot() { if (cMDirty || $('#cMot').contains(document.activeElement)) return; cMot = motoboys().map(m => ({ id: m.id, nome: String(m.nome), zap: String(m.zap || ''), diaria: +m.diaria || 0, sp: !!m.sp })); drawMot(); }
function drawMot() { $('#cMot').innerHTML = cMot.map((m, i) => `<div class="mot"><label>Nome<input data-mo="${i}" data-f="nome" value="${esc(m.nome)}" placeholder="Ex.: João"></label><button class="x" data-mx="${i}" style="align-self:end" aria-label="Tirar ${esc(m.nome || 'motoboy')}">×</button>
  <div class="mz"><label>WhatsApp (com DDD)<input data-mo="${i}" data-f="zap" type="tel" inputmode="tel" autocomplete="off" value="${esc(m.zap)}" placeholder="48 99999-9999"></label><label>Diária R$<input data-mo="${i}" data-f="diaria" type="text" inputmode="decimal" autocomplete="off" data-rs placeholder="0,00" value="${vBR(m.diaria)}"></label></div><label class="chk" style="display:flex;gap:6px;align-items:center;margin-top:4px"><input type="checkbox" data-mo="${i}" data-f="sp"${m.sp ? ' checked' : ''}> Não recebe pelas entregas (ex.: o dono que entrega)</label></div>`).join(''); }
$('#cMot').addEventListener('input', e => { const t = e.target; if (t.dataset.mo === undefined) return; cMDirty = true; cMAviso(); const m = cMot[+t.dataset.mo]; m[t.dataset.f] = t.dataset.f === 'diaria' ? (+t.value || 0) : t.dataset.f === 'sp' ? t.checked : t.value; if (t.dataset.f === 'sp' && t.checked) { m.diaria = 0; drawMot(); } });
$('#cMot').addEventListener('click', e => { const b = e.target.closest('[data-mx]'); if (!b) return; if (cMot.length < 2) { $('#cMMsg').textContent = 'Precisa ter pelo menos um motoboy.'; return; } cMot.splice(+b.dataset.mx, 1); cMDirty = true; cMAviso(); drawMot(); });
$('#cMAdd').onclick = () => { cMDirty = true; cMAviso(); cMot.push({ id: 'm' + Date.now().toString(36), nome: '', zap: '', diaria: 0 }); drawMot(); const l = $('#cMot').querySelector('.mot:last-child input'); if (l) l.focus(); };
$('#cMSal').onclick = async () => { const st = $('#cMMsg'); st.textContent = '';
  const l = cMot.filter(m => m.nome.trim()).map(m => Object.assign({ id: m.id, nome: m.nome.trim().slice(0, 40), zap: m.zap.replace(/[^\d+ ()-]/g, '').trim(), diaria: m.sp ? 0 : +m.diaria || 0 }, m.sp ? { sp: true } : {}));
  if (!l.some(m => !m.sp)) { st.textContent = 'Precisa ter pelo menos um motoboy que recebe pelas entregas.'; return; }
  if (!l.length) { st.textContent = 'Coloque o nome de pelo menos um motoboy.'; return; }
  $('#cMSal').disabled = true;
  try { await db.doc('moto/config').set(Object.assign({}, mraw, { diaria: l[0].diaria, bairros: mcfg.bairros, motoboys: l }));
    await salvaGeral({ motoboys: l.map(m => Object.assign({ id: m.id, nome: m.nome, zap: m.zap }, m.sp ? { sp: true } : {})), zapMoto: (l.find(m => !m.sp) || l[0]).zap });
    cMDirty = false; renderMot(); st.textContent = l.length + ' motoboy' + (l.length === 1 ? '' : 's') + ' salvo' + (l.length === 1 ? '' : 's') + '.'; }
  catch (e) { st.textContent = 'Não salvou (' + ((e && (e.code || e.message)) || 'erro') + '). Confira a internet; se continuar, saia e entre de novo.'; }
  $('#cMSal').disabled = false; };
let cEdit = [], cDirty = false;
function renderCfg() { if (cDirty || $('#cBai').contains(document.activeElement)) return; cEdit = mcfg.bairros.map(b => ({ nome: String(b.nome), taxa: +b.taxa || 0, repasse: rep(b) })); drawCfg(); }
function drawCfg() { $('#cBai').innerHTML = cEdit.map((b, i) => `<tr><td><input data-c="${i}" data-f="nome" value="${esc(b.nome)}" aria-label="Bairro" style="min-width:0;width:100%"></td><td><input data-c="${i}" data-f="taxa" type="text" inputmode="decimal" autocomplete="off" data-rs placeholder="0" value="${vBR(b.taxa)}" style="width:62px" aria-label="Cobra do cliente em ${esc(b.nome)}"></td><td><input data-c="${i}" data-f="repasse" type="text" inputmode="decimal" autocomplete="off" data-rs placeholder="0" value="${vBR(b.repasse)}" style="width:62px" aria-label="Repasse ao motoboy em ${esc(b.nome)}"></td><td><button class="x" data-cx="${i}" aria-label="Tirar bairro">×</button></td></tr>`).join(''); }
$('#cBai').addEventListener('input', e => { const t = e.target; if (t.dataset.c === undefined) return; cDirty = true; const b = cEdit[+t.dataset.c]; b[t.dataset.f] = t.dataset.f === 'nome' ? t.value : (+t.value || 0); });
$('#cBai').addEventListener('click', e => { const b = e.target.closest('[data-cx]'); if (!b) return; cEdit.splice(+b.dataset.cx, 1); cDirty = true; drawCfg(); });
$('#cAdd').onclick = () => { cDirty = true; cEdit.push({ nome: '', taxa: 0, repasse: 0 }); drawCfg(); const l = $('#cBai').querySelector('tr:last-child input'); if (l) l.focus(); };
$('#cSal').onclick = async () => { $('#cMsg').textContent = ''; const o = { bairros: cEdit.filter(b => b.nome.trim()).map(b => ({ nome: b.nome.trim(), taxa: +b.taxa || 0, repasse: +b.repasse || 0 })) };
  $('#cSal').disabled = true; try { await db.doc('moto/config').set(Object.assign({}, mraw, o));
    await salvaGeral({ bairros: o.bairros.map(b => ({ nome: b.nome, taxa: +b.taxa || 0 })) }); cDirty = false; renderCfg(); $('#cSal').textContent = 'Salvo ✔'; setTimeout(() => { $('#cSal').textContent = 'Salvar tabela'; }, 2000); $('#cMsg').textContent = o.bairros.length + ' bairro' + (o.bairros.length === 1 ? '' : 's') + ' salvo' + (o.bairros.length === 1 ? '' : 's') + '.'; } catch (e) { $('#cSal').textContent = 'Erro – tente de novo'; $('#cMsg').textContent = 'Não salvou (' + ((e && (e.code || e.message)) || 'erro') + '). Confira a internet; se continuar, saia e entre de novo.'; } $('#cSal').disabled = false; };
function mLocal(t) {
  const s = nm(t), r = { entregas: {}, ifood: null };
  const N = '(\\d+|' + Object.keys(NUM).join('|') + ')', val = x => parseFloat(String(x).replace(',', '.')) || NUM[x] || 0;
  mcfg.bairros.forEach(b => { const n = nm(b.nome).replace(/ /g, '\\s*');
    const m = s.match(new RegExp(n + '\\s*(?:teve|foi|foram|deu)?\\s*' + N + '\\b')) || s.match(new RegExp('\\b' + N + '\\s*(?:entregas?|pedidos?)?\\s*(?:no|na|em|pro|pra|para|do|da)?\\s*(?:o|a)?\\s*' + n));
    if (m) r.entregas[b.nome] = val(m[1]); });
  const fi = String(t).toLowerCase().match(/i\s?food\D{0,20}?(\d+(?:[.,]\d+)?)/) || String(t).toLowerCase().match(/(\d+(?:[.,]\d+)?)\s*(?:reais)?\s*(?:de|do|no)\s*i\s?food/);
  if (fi) r.ifood = parseFloat(fi[1].replace(',', '.')); return r;
}
async function mIA(t) {
  if (!S) return null;
  const p = `Lanchonete brasileira: o dono informou as entregas do motoboy no dia (pode ser transcrição de voz com erros):\n"""${t}"""\nBairros cadastrados: ${mcfg.bairros.map(b => b.nome).join(', ')}.\nAssocie cada quantidade ao bairro cadastrado mais parecido. Converta números por extenso. "iFood" é um VALOR em reais do dia (não quantidade).\nResponda SÓ com JSON: {"entregas":{"Centro":5},"ifood":64.5}  (ifood null se não foi dito; bairros não citados ficam de fora).`;
  try { return await pedirJSON(p, {}); } catch (e) { return null; }
}
$('#mCalc').onclick = async () => {
  const t = $('#mTxt').value.trim(); if (!t) { $('#mTxt').focus(); return; }
  const b = $('#mCalc'); b.disabled = true; $('#mst').textContent = 'Calculando…';
  const r = mLocal(t); const temLocal = Object.keys(r.entregas).length || r.ifood != null;
  const r2 = temLocal ? r : ((await mIA(t)) || r); b.disabled = false; // o modo simples resolve o comum sem gastar IA
  const ent = {}; let n = 0; Object.entries(r2.entregas || {}).forEach(([k, q]) => { const c = mcfg.bairros.find(x => nm(x.nome) === nm(k)); q = Math.max(0, Math.round(+q || 0));
    if (c && q) { ent[c.nome] = { q, t: rep(c) }; n++; } });
  if (!n && r2.ifood == null) { $('#mst').textContent = 'Não entendi. Ex.: "Centro 5, Bairro Norte 2, iFood 64".'; return; }
  dia.ent = ent; dia.auto = false; if (r2.ifood != null) { dia.ifood = +r2.ifood || 0; $('#mIf').value = dia.ifood; }
  $('#mTxt').value = ''; agenda();
};
// ---------- abas do caixa (Lançar, Vendas, Gaveta; Resumo e Cardápio só para o dono) ----------
let aba = 'vend'; // o app sempre abre na lista de vendas
function mostraAba(a) {
  if (!DONO && (a === 'res' || a === 'card')) a = 'lanc';
  aba = a; sessionStorage.setItem('bc-aba', a);
  document.querySelectorAll('#vCaixa [data-aba]').forEach(s => { s.hidden = s.dataset.aba !== a; });
  document.querySelectorAll('#sub button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.a === a)));
  $('#tabs').hidden = $('#vCaixa').hidden || a === 'gav' || a === 'mesa' || (!DONO && a !== 'vend');
  if (a === 'mesa') meAtualiza();
}
$('#sub').addEventListener('click', e => { const b = e.target.closest('button[data-a]'); if (b) { mostraAba(b.dataset.a); window.scrollTo({ top: 0 }); } });
function rota() {
  // Configurações junta motoboys, bairros, taxas e equipe (o antigo #equipe abre aqui; #cf… são os atalhos de dentro dela)
  const h = location.hash, v = h === '#vales' ? 'vales' : !DONO ? 'caixa' : h === '#motoboy' ? 'motoboy' : (h === '#config' || h === '#equipe' || h.startsWith('#cf')) ? 'config' : 'caixa';
  $('#vCaixa').hidden = v !== 'caixa'; $('#vVales').hidden = v !== 'vales'; $('#vMoto').hidden = v !== 'motoboy'; $('#vConfig').hidden = v !== 'config'; $('#tabs').hidden = v !== 'caixa';
  [['#lkC', 'caixa'], ['#lkV', 'vales'], ['#lkM', 'motoboy'], ['#lkE', 'config']].forEach(([s, n]) => { if (n === v) $(s).setAttribute('aria-current', 'page'); else $(s).removeAttribute('aria-current'); });
  mostraAba(aba);
  if (v === 'config') { renderAc(); if (h.startsWith('#cf')) { const el = document.querySelector(h); if (el) setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' })); } }
}
window.addEventListener('hashchange', rota); rota(); renderMSel(); renderMot(); carregaDia(); renderAcerto(); renderCfg(); renderEq();

// ---------- acesso de funcionários (só dono) ----------
const LINK = location.origin + location.pathname;
function textoConvite(email, jaEntrou) {
  return jaEntrou
    ? `Oi! Seu acesso ao caixa da ${NOME} está liberado no Bateu Caixa.

É só abrir ${LINK} e entrar com o e-mail ${email}.`
    : `Oi! Liberei pra você o caixa da ${NOME} no Bateu Caixa.

1. Abra ${LINK}?criar
2. Crie sua conta com o e-mail ${email}
3. Confirme no e-mail que vai chegar (olhe também o Spam)

Pronto, já vai abrir o caixa da ${NOME}.`;
}
const zap = t => 'https://wa.me/?text=' + encodeURIComponent(t);
let acTexto = '';
async function renderAc() {
  if (!DONO) return;
  if (!ctx.equipeApi) { $('#acL').innerHTML = '<li class="mut">Na demonstração não dá para convidar. Use "Ver como funcionário" na faixa amarela para ver como fica.</li>'; $('#acAdd').disabled = true; return; }
  try { const l = await ctx.equipeApi.listar();
    $('#acL').innerHTML = l.length ? l.map(p => `<li><span>${esc(p.email)}<small><span class="st ${p.entrou ? 'ok">✓ Já está usando' : 'esp">Esperando criar a conta'}</span></small></span>`
      + `<a class="gho mini" href="${zap(textoConvite(p.email, p.entrou))}" target="_blank" rel="noopener">${p.entrou ? 'Mandar link' : 'Reenviar'}</a>`
      + `<button class="del" data-acx="${esc(p.email)}">Tirar acesso</button></li>`).join('') : '<li class="mut">Só você usa o app por enquanto.</li>'; }
  catch (e) { $('#acL').innerHTML = '<li class="mut">Não consegui carregar a lista.</li>'; }
}
const AC_MSG = { email_invalido: 'Esse e-mail parece errado. Confira e tente de novo.', proprio: 'Esse é o seu próprio e-mail.', ja_tem_loja: 'Esse e-mail já tem uma lanchonete própria com dados no app, então não dá para virar funcionário daqui. Use outro e-mail.' };
$('#acAdd').onclick = async () => { const e = $('#acE').value.trim(); if (!e || !ctx.equipeApi) { $('#acE').focus(); return; } $('#acAdd').disabled = true; $('#acEnv').hidden = true;
  try { const r = await ctx.equipeApi.convidar(e);
    if (r === 'ok') { const l = await ctx.equipeApi.listar().catch(() => []), p = l.find(x => x.email === e.toLowerCase());
      acTexto = textoConvite(e.toLowerCase(), p && p.entrou); $('#acZap').href = zap(acTexto);
      $('#acEnvT').textContent = `Acesso liberado para ${e}. Agora mande o convite:`; $('#acEnv').hidden = false; $('#acMsg').textContent = ''; $('#acE').value = ''; renderAc(); }
    else $('#acMsg').textContent = AC_MSG[r] || 'Não consegui liberar. Tente de novo.'; }
  catch (er) { $('#acMsg').textContent = 'Não consegui liberar. Tente de novo.'; }
  $('#acAdd').disabled = false; };
$('#acE').addEventListener('keydown', e => { if (e.key === 'Enter') $('#acAdd').click(); });
$('#acCop').onclick = async () => { try { await navigator.clipboard.writeText(acTexto); $('#acCop').textContent = 'Copiado!'; } catch (e) { $('#acCop').textContent = 'Não deu para copiar'; } setTimeout(() => { $('#acCop').textContent = 'Copiar mensagem'; }, 2500); };
$('#acL').addEventListener('click', async e => { const b = e.target.closest('[data-acx]'); if (!b) return;
  if (!b.classList.contains('arm')) { b.classList.add('arm'); b.textContent = 'Confirmar'; setTimeout(() => { b.classList.remove('arm'); b.textContent = 'Tirar acesso'; }, 3000); return; }
  try { await ctx.equipeApi.remover(b.dataset.acx); $('#acMsg').textContent = 'Acesso removido.'; renderAc(); } catch (er) { $('#acMsg').textContent = 'Não consegui remover.'; } });
renderAc();

// ---------- pagamento do motoboy (Configurações): semanal, quinzenal, mensal ou diário ----------
// Guardado em moto/config.pagto = { freq, ref (data de um pagamento já feito), ate ('vespera' | 'dia') }
const DOWN = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
function dAdd(d, n) { const x = new Date(d + 'T12:00'); x.setDate(x.getDate() + n); return ds(x); }
function pgCfg() { const p = mraw && mraw.pagto; return p && p.freq && p.ref ? p : null; }
// Dias de pagamento entre a e b (inclusive)
function pagDias(p, a, b) {
  const out = []; if (!p || !p.ref) return out;
  if (p.freq === 'diario') { for (let d = a; d <= b; d = dAdd(d, 1)) out.push(d); return out; }
  if (p.freq === 'mensal') { const dm = +p.ref.slice(8); let y = +a.slice(0, 4), m = +a.slice(5, 7) - 2;
    for (let k = 0; k < 30; k++, m++) { const yy = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12, d = ds(new Date(yy, mm, Math.min(dm, new Date(yy, mm + 1, 0).getDate())));
      if (d > b) break; if (d >= a) out.push(d); } return out; }
  const passo = p.freq === 'semanal' ? 7 : 14, dif = Math.round((new Date(a + 'T12:00') - new Date(p.ref + 'T12:00')) / 864e5);
  for (let d = dAdd(p.ref, Math.ceil(dif / passo) * passo); d <= b; d = dAdd(d, passo)) out.push(d); return out;
}
// Dias de trabalho que um pagamento cobre: do fim do pagamento anterior até a véspera (ou o próprio dia)
function periodoDe(p, pd) {
  const fimDe = x => p.ate === 'dia' ? x : dAdd(x, -1), ant = pagDias(p, dAdd(pd, -45), dAdd(pd, -1)).pop();
  return [ant ? dAdd(fimDe(ant), 1) : dAdd(fimDe(pd), -(p.freq === 'semanal' ? 6 : p.freq === 'quinzenal' ? 13 : p.freq === 'mensal' ? 29 : 0)), fimDe(pd)];
}
const pgDoForm = () => ({ freq: $('#pgFreq').value, ref: $('#pgRef').value, ate: $('#pgAte').value });
function pgPrevia() { const p = pgDoForm(); if (!p.ref) { $('#pgPrev').textContent = 'Coloque a data de um pagamento que você já fez.'; return; }
  const ps = pagDias(p, dAdd(hoje(), 1), dAdd(hoje(), 70)).slice(0, 2), qual = { diario: 'Todo dia', semanal: 'Toda ' + DOWN[new Date(p.ref + 'T12:00').getDay()], quinzenal: 'A cada 15 dias, na ' + DOWN[new Date(p.ref + 'T12:00').getDay()], mensal: 'Todo dia ' + (+p.ref.slice(8)) + ' do mês' }[p.freq];
  $('#pgPrev').innerHTML = `<b>${esc(qual)}.</b> Próximos: ` + ps.map(d => { const [a, b] = periodoDe(p, d); return `${esc(dw(d))} (cobre ${br(a).slice(0, 5)} a ${br(b).slice(0, 5)})`; }).join(' · '); }
let pgSujo = false;
function pgLoad() { if (pgSujo) return; const p = pgCfg() || { freq: 'quinzenal', ref: '', ate: 'vespera' };
  $('#pgFreq').value = p.freq; $('#pgRef').value = p.ref || ''; $('#pgAte').value = p.ate || 'vespera'; pgPrevia(); }
$('#pgBox').addEventListener('input', () => { pgSujo = true; $('#pgSal').hidden = false; $('#pgMsg').textContent = 'Não salvo ainda'; pgPrevia(); });
$('#pgBox').addEventListener('change', () => { pgSujo = true; $('#pgSal').hidden = false; $('#pgMsg').textContent = 'Não salvo ainda'; pgPrevia(); });
$('#pgSal').onclick = async () => { const p = pgDoForm(); if (!p.ref) { $('#pgMsg').textContent = 'Coloque a data do último pagamento.'; return $('#pgRef').focus(); }
  $('#pgSal').disabled = true; $('#pgMsg').textContent = 'Salvando…';
  try { await db.doc('moto/config').set(Object.assign({}, mraw, { pagto: p })); mraw.pagto = p; pgSujo = false; $('#pgSal').hidden = true; $('#pgMsg').textContent = 'Salvo ✔'; renderAcerto(); renderRel(); }
  catch (e) { $('#pgMsg').textContent = 'Não salvou. Verifique a internet.'; }
  $('#pgSal').disabled = false; };

// ---------- folga do motoboy: zera a diária do dia (vale no botão Salvar dia) ----------
$('#mFolga').onclick = () => { if (!dia) return; dia.folga = !dia.folga; dia.diaria = dia.folga ? 0 : +motoDe(mSel).diaria || 0; $('#mDia').value = dia.diaria; agenda(); };

// ---------- relatório do mês do motoboy (igual à planilha: um dia por linha) ----------
$('#rMes').value = hoje().slice(0, 7);
function relDados() {
  const mes = $('#rMes').value || hoje().slice(0, 7), ini = mes + '-01', fim = ds(new Date(+mes.slice(0, 4), +mes.slice(5, 7), 0));
  const fora = bairrosEnt().find(x => nm(x.nome) === 'fora');
  // colunas: bairros da tabela (os que somam no "Fora" ficam dentro dele) + nomes que aparecem nos dias
  const cols = bairrosEnt().filter(b => !fora || b === fora || rep(b) !== rep(fora)).map(b => String(b.nome));
  const dias = []; for (let d = ini; d <= fim; d = dAdd(d, 1)) dias.push(d);
  const docs = {}; mdias.filter(x => String(x.data) >= ini && String(x.data) <= fim).forEach(x => { docs[x.data] = x; (x.entregas || []).forEach(e => { if (!cols.includes(String(e.b))) cols.push(String(e.b)); }); });
  const linhas = dias.map(d => { const x = docs[d], q = {}; let qt = 0, tb = 0;
    if (x) (x.entregas || []).forEach(e => { q[e.b] = (q[e.b] || 0) + (+e.q || 0); qt += +e.q || 0; tb += (+e.q || 0) * (+e.t || 0); });
    return { d, x, q, qt, tb, folga: !!(x && x.folga), diaria: x ? +x.diaria || 0 : 0, ifood: x ? +x.ifood || 0 : 0, tot: x ? mTot(x) : 0 }; });
  const p = pgCfg(), pers = p ? pagDias(p, ini, dAdd(fim, 45)).map(pd => { const [a, b] = periodoDe(p, pd); return { pd, a, b }; }).filter(r => r.b >= ini && r.a <= fim) : [];
  pers.forEach(r => { r.tot = mdias.filter(x => String(x.data) >= r.a && String(x.data) <= r.b).reduce((s, x) => s + mTot(x), 0);
    r.vales = vales.filter(v => v.quem === mSel && String(v.data) >= r.a && String(v.data) <= r.b).reduce((s, v) => s + (+v.valor || 0), 0); r.pagar = r.tot - r.vales; });
  return { mes, cols, linhas, pers, fins: new Set(pers.map(r => r.b)) };
}
const DS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
function renderRel() { if (!DONO) return; const R = relDados(), soma = k => R.linhas.reduce((s, l) => s + l[k], 0);
  $('#rCab').innerHTML = `<tr><th>Dia</th><th></th>${R.cols.map(c => `<th class="num">${esc(c)}</th>`).join('')}<th class="num">Diária</th><th class="num">iFood</th><th class="num">Entregas</th><th class="num">Bairros R$</th><th class="num">Total</th></tr>`;
  $('#rCorpo').innerHTML = R.linhas.map((l, i) => { const prev = i && R.fins.has(R.linhas[i - 1].d);
    return `<tr class="${l.folga ? 'folga' : ''}${prev ? ' semana' : ''}"><td>${br(l.d).slice(0, 5)}</td><td>${DS[new Date(l.d + 'T12:00').getDay()]}${l.folga ? ' · <b>folga</b>' : ''}</td>${R.cols.map(c => `<td class="num">${l.q[c] || ''}</td>`).join('')}
      <td class="num">${l.x ? brl(l.diaria) : ''}</td><td class="num">${l.ifood ? brl(l.ifood) : ''}</td><td class="num">${l.x ? l.qt : ''}</td><td class="num">${l.x ? brl(l.tb) : ''}</td><td class="num">${l.x ? brl(l.tot) : '<span class="mut">—</span>'}</td></tr>`; }).join('');
  $('#rPe').innerHTML = `<tr><td colspan="2">Total do mês</td>${R.cols.map(c => `<td class="num">${R.linhas.reduce((s, l) => s + (l.q[c] || 0), 0) || ''}</td>`).join('')}<td class="num">${brl(soma('diaria'))}</td><td class="num">${brl(soma('ifood'))}</td><td class="num">${soma('qt')}</td><td class="num">${brl(soma('tb'))}</td><td class="num">${brl(soma('tot'))}</td></tr>`;
  $('#rPer').innerHTML = !pgCfg() ? '<p class="mut">Diga como você paga o motoboy em <a href="#cfPg">⚙ Configurações → Pagamento do motoboy</a> para ver o total de cada pagamento.</p>'
    : R.pers.length ? '<ul class="lst">' + R.pers.map(r => `<li><span><b>${esc(dw(r.pd))}</b><small>trabalho de ${br(r.a).slice(0, 5)} a ${br(r.b).slice(0, 5)} · ${brl(r.tot)}${r.vales ? ' − vales ' + brl(r.vales) : ''}</small></span><span class="num">${brl(r.pagar)}</span></li>`).join('') + '</ul>' : '<p class="mut">Nenhum pagamento neste mês.</p>';
}
$('#rMes').addEventListener('change', renderRel);
$('#rBaixa').onclick = () => { const R = relDados(), n = v => (+v || 0).toFixed(2).replace('.', ','), q = v => '"' + String(v).replace(/"/g, '""') + '"';
  const L = [[ 'Motoboy: ' + motoDe(mSel).nome, 'Mês: ' + R.mes ].map(q).join(';'), ['Data', 'Dia da semana', 'Folga', ...R.cols, 'Diária (R$)', 'Taxas iFood (R$)', 'Qtd. entregas', 'Total bairros (R$)', 'Total dia (R$)'].map(q).join(';')];
  R.linhas.forEach(l => L.push([br(l.d), DOWN[new Date(l.d + 'T12:00').getDay()], l.folga ? 'sim' : '', ...R.cols.map(c => l.q[c] || ''), l.x ? n(l.diaria) : '', l.ifood ? n(l.ifood) : '', l.x ? l.qt : '', l.x ? n(l.tb) : '', l.x ? n(l.tot) : ''].map(q).join(';')));
  const sm = k => R.linhas.reduce((s, l) => s + l[k], 0);
  L.push(['Total do mês', '', '', ...R.cols.map(c => R.linhas.reduce((s, l) => s + (l.q[c] || 0), 0) || ''), n(sm('diaria')), n(sm('ifood')), sm('qt'), n(sm('tb')), n(sm('tot'))].map(q).join(';'));
  if (R.pers.length) { L.push(''); L.push(['Pagamento', 'Período', 'Trabalhado (R$)', 'Vales (R$)', 'A pagar (R$)'].map(q).join(';'));
    R.pers.forEach(r => L.push([br(r.pd), br(r.a) + ' a ' + br(r.b), n(r.tot), n(r.vales), n(r.pagar)].map(q).join(';'))); }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + L.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  a.download = 'motoboy-' + nm(motoDe(mSel).nome).replace(/ /g, '-') + '-' + R.mes + '.csv'; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); };

// ---------- vales (dono e caixa): anotar por escrito ou falando ----------
// Coleção "vales": { data, nome, quem (id do motoboy, se for motoboy), valor, obs, caixa (saiu da gaveta), por, ts }
$('#vDt').value = hoje(); $('#vMes').value = hoje().slice(0, 7);
const nomesVale = () => [...new Set([...motoboys().map(m => String(m.nome)), ...(DONO ? equipe.map(p => String(p.nome)) : []), ...vales.map(v => String(v.nome || ''))].filter(x => x && x !== 'Motoboy'))];
const escRe = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function lerVale(t) { const n = nm(t); let v = null;
  const m = n.match(/(\d+(?:[ ,]\d{1,2})?)/); if (m) v = +m[1].replace(/[ ,]/, '.');
  else { let s2 = 0, ok = false; n.split(' ').forEach(w => { if (ehN(w)) { s2 += UNI[w]; ok = true; } }); if (ok) v = s2; }
  let quem = nomesVale().find(x => nm(x) && new RegExp('\\b' + escRe(nm(x)) + '\\b').test(n)) || '';
  if (!quem) { const q = n.match(/\b(?:pro|pra|para o|para a|para|ao|do|da)\s+([a-z]{3,})/) || n.match(/^([a-z]{3,})\s+(?:pegou|levou|tirou|quer)/);
    if (q && !ehN(q[1]) && !/^(reais|real|vale|caixa|dinheiro|motoboy)$/.test(q[1])) quem = q[1][0].toUpperCase() + q[1].slice(1); }
  return { v, quem }; }
$('#vTxt').addEventListener('input', () => { const r = lerVale($('#vTxt').value); if (r.quem) $('#vQuem').value = r.quem; if (r.v) $('#vVal').value = r.v; $('#vMsg').textContent = ''; });
const vLimpa = () => { $('#vTxt').value = ''; $('#vQuem').value = ''; $('#vVal').value = ''; $('#vObs').value = ''; $('#vCx').checked = true; $('#vDt').value = $('#dt').value || hoje(); };
$('#vLimpa').onclick = () => { vLimpa(); $('#vMsg').textContent = ''; };
$('#vSal').onclick = async () => { const nome = $('#vQuem').value.trim(), valor = +$('#vVal').value;
  if (!nome) { $('#vMsg').textContent = 'Diga pra quem é o vale.'; return $('#vQuem').focus(); }
  if (!(valor > 0)) { $('#vMsg').textContent = 'Coloque o valor do vale.'; return $('#vVal').focus(); }
  const mo = motoboys().find(m => nm(m.nome) === nm(nome)), d = $('#vDt').value || hoje();
  $('#vSal').disabled = true; $('#vMsg').textContent = 'Salvando…';
  try { await db.collection('vales').add({ data: d, nome: mo ? String(mo.nome) : nome, quem: mo ? mo.id : '', valor, obs: $('#vObs').value.trim(), caixa: $('#vCx').checked, por: QUEM, ts: Date.now() });
    $('#vMsg').textContent = `Vale de ${brl(valor)} pra ${nome} anotado ✔`; vLimpa(); $('#vMes').value = d.slice(0, 7); renderVales(); }
  catch (e) { $('#vMsg').textContent = DONO ? 'Não salvou. Verifique a internet.' : 'Não salvou. Verifique a internet. Se for a primeira vez, peça ao dono para liberar os vales.'; }
  $('#vSal').disabled = false; };
function renderVales() {
  $('#vNomes').innerHTML = nomesVale().map(n => `<option value="${esc(n)}">`).join('');
  const mes = $('#vMes').value || hoje().slice(0, 7), l = vales.filter(v => String(v.data).slice(0, 7) === mes).sort((a, b) => String(b.data).localeCompare(String(a.data)) || (+b.ts || 0) - (+a.ts || 0));
  const por = {}; l.forEach(v => { const k = String(v.nome || '?'); (por[k] = por[k] || { t: 0, n: 0 }).t += +v.valor || 0; por[k].n++; });
  $('#vTot').innerHTML = l.length ? '<table><tbody>' + Object.entries(por).sort((a, b) => b[1].t - a[1].t).map(([k, x]) => `<tr><td><b>${esc(k)}</b> <span class="mut">(${x.n} vale${x.n === 1 ? '' : 's'})</span></td><td class="num"><b>${brl(x.t)}</b></td></tr>`).join('') + `<tr><td>Total do mês</td><td class="num"><b>${brl(l.reduce((s, v) => s + (+v.valor || 0), 0))}</b></td></tr></tbody></table>` : '';
  $('#vLst').innerHTML = l.length ? l.map(v => `<li><span>${esc(br(v.data).slice(0, 5))} · <b>${esc(v.nome)}</b><small>${v.caixa ? 'saiu do caixa' : 'não saiu do caixa'}${v.obs ? ' · ' + esc(v.obs) : ''}${v.por ? ' · anotado por ' + esc(v.por) : ''}</small></span><span class="num">${brl(v.valor)}</span>${DONO ? `<button class="del" data-del="vales/${esc(v.id)}">Apagar</button>` : '<span></span>'}</li>`).join('') : '<li class="mut">Nenhum vale neste mês.</li>';
}
$('#vMes').addEventListener('change', renderVales);
// No fechamento: lembra os vales que saíram da gaveta naquele dia
function fValeDica() { const d = $('#fDt').value || hoje(), t = vales.filter(v => v.data === d && v.caixa).reduce((s, v) => s + (+v.valor || 0), 0);
  $('#fVale').hidden = !t; $('#fVale').innerHTML = t ? `Vales tirados do caixa neste dia: <b>${brl(t)}</b>. Some em "Pago com dinheiro do caixa".` : ''; }
$('#fDt').addEventListener('change', fValeDica);

// ---------- mesas (comanda aberta, dividir e fechar a conta) ----------
// Cada mesa é um documento "mesas/m-<nome>": itens, pagamentos e divisão. Ao fechar vira UMA venda e a mesa volta a ficar livre.
let mesas = [], mesasErro = false, meSel = null, meUlt = null, meFR = null, meFechando = false;
const meId = n => 'm-' + nm(n).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const meNomeDe = t => { t = String(t || '').trim().replace(/\s+/g, ' '); if (/^\d+$/.test(t)) return 'Mesa ' + t; const m = t.match(/^mesa\s*(\d+)$/i); return m ? 'Mesa ' + m[1] : t.charAt(0).toUpperCase() + t.slice(1); };
const meTotal = m => (m.itens || []).reduce((s, i) => s + (+i.qtd || 0) * (+i.preco || 0), 0);
const mePago = m => (m.pagos || []).reduce((s, p) => s + (+p.valor || 0), 0);
const meR = n => Math.round(n * 100) / 100;
const meAbertas = () => mesas.filter(m => !m.fechada).sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR', { numeric: true }));
const meDe = id => mesas.find(m => m.id === id && !m.fechada);
const meMsg = (t, desf) => { $('#meMsg').innerHTML = esc(t) + (desf && meUlt ? ' <button class="gho mini" id="meDesf">Desfazer</button>' : ''); };
async function meAtualiza() { try { await db.recarregarCol('mesas'); } catch (e) {} }
setInterval(() => { if (document.visibilityState === 'visible' && aba === 'mesa' && !$('#vCaixa').hidden && !meFechando) meAtualiza(); }, 15000);
// Toda mudança lê a mesa de novo antes (dono e caixa podem mexer na mesma mesa) e guarda o "antes" para o Desfazer
async function meMuda(id, fn) {
  await meAtualiza();
  const at = mesas.find(m => m.id === id), o = at && !at.fechada ? JSON.parse(JSON.stringify(at)) : null; if (!o) throw new Error('mesa fechada');
  delete o.id; meUlt = { id, antes: JSON.parse(JSON.stringify(o)) };
  o.itens = o.itens || []; o.pagos = o.pagos || []; fn(o); o.ts = Date.now(); await db.doc('mesas/' + id).set(o);
}
function renderMesas() {
  if (!$('#meGrade')) return;
  const L = meAbertas();
  $('#meGrade').innerHTML = mesasErro ? '<p class="mut">As mesas ainda não foram liberadas para esta conta.</p>' : L.length ? L.map(m => { const t = meTotal(m), sd = t - mePago(m);
    return `<button class="mecard" data-mesa="${esc(m.id)}"><b>${esc(m.nome)}</b><span>${(m.itens || []).reduce((s, i) => s + (+i.qtd || 0), 0)} itens · ${brl(t)}</span>${mePago(m) > 0 ? `<span class="sd">falta ${brl(Math.max(0, sd))}</span>` : ''}<small>desde ${m.aberta ? new Date(+m.aberta).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '--:--'}</small></button>`; }).join('')
    : '<p class="mut" style="grid-column:1/-1">Nenhuma mesa aberta. Digite o número ou nome e toque em <b>Abrir mesa</b>.</p>';
  const m = meSel && meDe(meSel);
  $('#meDet').hidden = !m; $('#meLista').hidden = !!m;
  if (!m) { if (meSel && !meFechando) meSel = null; return; }
  const tot = meTotal(m), pago = mePago(m), sd = meR(tot - pago);
  $('#meNome').textContent = m.nome; $('#meDesde').textContent = m.aberta ? 'aberta às ' + new Date(+m.aberta).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
  const foc = document.activeElement && document.activeElement.closest && document.activeElement.closest('#meItens') ? document.activeElement.dataset.mp : null;
  $('#meItens').innerHTML = (m.itens || []).length ? m.itens.map((i, n) => `<li><span class="q"><button data-mq="-1" data-k="${n}" aria-label="Menos">−</button><b>${+i.qtd || 0}</b><button data-mq="1" data-k="${n}" aria-label="Mais">+</button></span>
    <span>${esc(i.nome)}${i.novo ? ' <span class="novo">novo</span>' : ''}${!(+i.preco > 0) || i.novo ? `<br><input data-mp="${n}" type="text" inputmode="decimal" autocomplete="off" data-rs placeholder="Preço R$" value="${vBR(i.preco)}" aria-label="Preço de ${esc(i.nome)}">` : `<small class="mut"> · ${brl(+i.preco)}</small>`}</span>
    <b class="num">${brl((+i.qtd || 0) * (+i.preco || 0))}</b><button class="x" data-mr="${n}" aria-label="Tirar ${esc(i.nome)}">×</button></li>`).join('') : '<li class="mut" style="display:block">Nada pedido ainda. Escreva ou fale abaixo.</li>';
  if (foc != null) { const el = $(`#meItens [data-mp="${foc}"]`); if (el) el.focus(); }
  $('#meTot').innerHTML = `<span>Total</span><b class="num">${brl(tot)}</b>${pago ? `<span>Pago</span><b class="num">${brl(pago)}</b>` : ''}<span class="sl">${sd >= 0 ? 'Falta' : 'Troco'}</span><b class="num sl" style="color:${sd > 0 ? 'var(--red)' : 'var(--ok)'}">${brl(Math.abs(sd))}</b>`;
  $('#mePags').innerHTML = (m.pagos || []).map((p, n) => `<li><span>${new Date(+p.ts || Date.now()).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span><span>${esc(FORMAS[p.forma] || p.forma)}${p.parte ? ' · 1 parte' : ''}${p.quem ? ' · ' + esc(p.quem) : ''}</span><b class="num">${brl(+p.valor)}</b><button class="x" data-mpr="${n}" aria-label="Tirar pagamento">×</button></li>`).join('') || '<li class="mut" style="display:block">Nenhum pagamento ainda.</li>';
  const dv = m.div; if (document.activeElement !== $('#meDiv')) $('#meDiv').value = dv ? dv.n : '';
  if (dv && dv.n > 1) { const feitas = (m.pagos || []).filter(p => p.parte).length, falta = dv.n - feitas, parte = falta > 0 ? meR(Math.max(0, sd) / falta) : 0;
    $('#meDivR').innerHTML = falta > 0 && sd > 0 ? `<b>${brl(parte)}</b> por pessoa · faltam ${falta} de ${dv.n}<div class="mefr">${['dinheiro', 'pix', 'debito', 'credito'].map(f => `<button data-mparte="${f}">1 parte no ${esc(FORMAS[f])}</button>`).join('')}</div>` : `Dividido por ${dv.n}: todas as partes pagas.`; }
  else $('#meDivR').innerHTML = '';
  $('#meFechar').hidden = meFechando; renderMeFecha(m);
}
function renderMeFecha(m) {
  if (!meFechando) { $('#meFecha').innerHTML = ''; return; }
  const tot = meTotal(m), sd = meR(tot - mePago(m)), semP = (m.itens || []).filter(i => !(+i.preco > 0));
  $('#meFecha').innerHTML = `<div class="mefbox"><b>Fechar a conta da ${esc(m.nome)}</b>
    <div class="metot"><span>Total</span><b class="num">${brl(tot)}</b><span>Já pago</span><b class="num">${brl(mePago(m))}</b></div>
    ${semP.length ? `<p class="avs">Coloque o preço de: ${esc(semP.map(i => i.nome).join(', '))}.</p>` : ''}
    ${sd > 0 ? `<p style="margin:8px 0 0">Falta <b>${brl(sd)}</b>. Como pagaram o resto?</p><div class="mefr">${['dinheiro', 'pix', 'debito', 'credito'].map(f => `<button data-mfr="${f}" aria-pressed="${meFR === f}">${esc(FORMAS[f])}</button>`).join('')}</div>`
      : sd < 0 ? `<p style="margin:8px 0 0">Troco: <b>${brl(-sd)}</b></p>` : '<p style="margin:8px 0 0">Tudo pago ✔</p>'}
    <button class="svbt" id="meConf" ${semP.length || !tot || (sd > 0 && !meFR) ? 'disabled' : ''}>✔ Confirmar e fechar</button>
    <div class="row" style="justify-content:center;margin-top:6px"><button class="gho" id="meNaoF" style="flex:0 0 auto">Voltar</button></div></div>`;
}
function meAbre(nome) {
  nome = meNomeDe(nome); if (!nome) return; const id = meId(nome); if (!id || id === 'm-') return;
  meSel = id; meFechando = false; meFR = null; meUlt = null; $('#meNova').value = ''; meMsg('');
  if (meDe(id)) { renderMesas(); return; }
  db.doc('mesas/' + id).set({ nome, itens: [], pagos: [], aberta: Date.now(), ts: Date.now(), por: QUEM }).then(() => { renderMesas(); $('#meTxt').focus(); }, () => meMsg('Não consegui abrir a mesa. Verifique a internet.'));
}
$('#meAbre').onclick = () => meAbre($('#meNova').value);
$('#meNova').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); meAbre($('#meNova').value); } });
$('#meGrade').addEventListener('click', e => { const b = e.target.closest('[data-mesa]'); if (!b) return; meSel = b.dataset.mesa; meFechando = false; meFR = null; meUlt = null; meMsg(''); renderMesas(); window.scrollTo({ top: 0 }); });
$('#meVolta').onclick = () => { meSel = null; meFechando = false; renderMesas(); };
const meNum = t => { const m = t.match(/(\d+(?:[.,]\d+)?)/); if (m) return numBR(m[1]); const w = t.split(' ').find(x => NUM[x]); return w ? NUM[w] : 0; };
const meForma = n => /\bpix\b/.test(n) ? 'pix' : /debito/.test(n) ? 'debito' : /credito/.test(n) ? 'credito' : /cartao/.test(n) ? 'debito' : /dinheiro|especie|nota/.test(n) ? 'dinheiro' : null;
// Entende o que a pessoa escreveu/falou dentro da mesa
async function meEnviar() {
  const t = $('#meTxt').value.trim(), m = meSel && meDe(meSel); if (!t || !m) return; const n = nm(t), forma = meForma(n);
  try {
    if (/\b(fecha|fechar|fechou|fechamento|encerra)/.test(n)) { $('#meTxt').value = ''; meFechando = true; meFR = forma; renderMesas(); $('#meFecha').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    if (/\b(divid|divide|racha|separa)/.test(n)) { const k = Math.round(meNum(n)); if (!(k > 1 && k <= 30)) { meMsg('Por quantas pessoas? Ex.: "dividir em 3".'); return; }
      await meMuda(m.id, o => { o.div = { n: k }; }); $('#meTxt').value = ''; meMsg(`Dividido por ${k}. Quando cada um pagar, toque em "1 parte" ou diga "pagou a parte no pix".`, true); return; }
    if (/\b(pag|deu|recebi|transferiu|passou)/.test(n) && (meNum(n) || /parte/.test(n))) {
      const fresco = meDe(m.id), dv = fresco.div, sd = meR(meTotal(fresco) - mePago(fresco)), feitas = (fresco.pagos || []).filter(p => p.parte).length;
      const ehParte = /parte|metade/.test(n) && dv && dv.n > 1, valor = ehParte ? meR(Math.max(0, sd) / Math.max(1, dv.n - feitas)) : meNum(n.replace(/\b(\d+)\s*(?:pessoas?|partes?)\b/, ''));
      if (!(valor > 0)) { meMsg('Não entendi o valor. Ex.: "pagou 50 no pix".'); return; }
      const quem = (t.match(/^\s*([A-ZÀ-Úa-zà-úç]+)\s+(?:pagou|deu|passou|transferiu)/) || [])[1];
      const f = forma || 'dinheiro';
      await meMuda(m.id, o => { o.pagos.push(Object.assign({ valor, forma: f, ts: Date.now(), por: QUEM }, ehParte ? { parte: true } : {}, quem && !/^(ele|ela|cliente|mesa)$/i.test(quem) ? { quem } : {})); });
      $('#meTxt').value = ''; meMsg(`Pagamento de ${brl(valor)} no ${FORMAS[f]}${forma ? '' : ' (não disse a forma: ficou dinheiro)'} ✔`, true); return; }
    const r = local(t); if (!r.vendas.length) { meMsg('Não entendi. Ex.: "2 x salada e 1 coca 600", "pagou 50 no pix", "dividir em 3", "fechar".'); return; }
    const byId = Object.fromEntries(menu.map(x => [x.id, x]));
    const novos = r.vendas.map(v => { const mm = (v.id && byId[v.id]) || menu.find(x => nm(x.nome) === nm(v.nome));
      return mm ? { nome: mm.nome, cat: mm.cat || 'outro', qtd: +v.qtd || 1, preco: +mm.preco || 0 } : { nome: meNomeDe(v.nome), cat: 'outro', qtd: +v.qtd || 1, preco: 0, novo: true }; });
    await meMuda(m.id, o => { novos.forEach(i => { const j = o.itens.find(x => nm(x.nome) === nm(i.nome)); if (j) j.qtd = (+j.qtd || 0) + i.qtd; else o.itens.push(i); }); });
    $('#meTxt').value = ''; const sp = novos.filter(i => !(i.preco > 0));
    meMsg('Anotado: ' + novos.map(i => i.qtd + ' ' + i.nome).join(', ') + (sp.length ? '. Coloque o preço de ' + sp.map(i => i.nome).join(', ') + ' na lista.' : ' ✔'), true);
  } catch (e) { meMsg(e && e.message === 'mesa fechada' ? 'Essa mesa já foi fechada.' : 'Não consegui salvar. Verifique a internet.'); }
}
$('#meEnv').onclick = meEnviar;
$('#meTxt').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); meEnviar(); } });
$('#mePag').onclick = async () => { const v = numBR($('#meVal').value), f = $('#meForma').value; if (!(v > 0) || !meSel) { meMsg('Coloque o valor pago.'); return; }
  try { await meMuda(meSel, o => { o.pagos.push({ valor: v, forma: f, ts: Date.now(), por: QUEM }); }); $('#meVal').value = ''; meMsg(`Pagamento de ${brl(v)} no ${FORMAS[f]} ✔`, true); } catch (e) { meMsg('Não consegui salvar. Verifique a internet.'); } };
$('#meDiv').addEventListener('change', async () => { const k = Math.round(+$('#meDiv').value || 0); if (!meSel) return;
  try { await meMuda(meSel, o => { if (k > 1) o.div = { n: Math.min(30, k) }; else delete o.div; }); meMsg(k > 1 ? 'Dividido por ' + k + '.' : 'Sem divisão.', true); } catch (e) { meMsg('Não consegui salvar.'); } });
$('#meDet').addEventListener('change', async e => { const t = e.target; if (t.dataset.mp === undefined || !meSel) return; const k = +t.dataset.mp, v = numBR(t.value);
  try { await meMuda(meSel, o => { if (o.itens[k]) o.itens[k].preco = v; }); } catch (er) { meMsg('Não consegui salvar o preço.'); } });
$('#meDet').addEventListener('click', async e => { const b = e.target.closest('button'); if (!b || !meSel) return; const m = meDe(meSel); if (!m && b.id !== 'meVolta') return;
  try {
    if (b.id === 'meDesf' && meUlt) { const u = meUlt; meUlt = null; await db.doc('mesas/' + u.id).set(Object.assign(u.antes, { ts: Date.now() })); meMsg('Desfeito.'); return; }
    if (b.dataset.mq !== undefined) { const k = +b.dataset.k, d = +b.dataset.mq; await meMuda(meSel, o => { const i = o.itens[k]; if (!i) return; i.qtd = (+i.qtd || 0) + d; if (i.qtd <= 0) o.itens.splice(k, 1); }); return; }
    if (b.dataset.mr !== undefined) { const k = +b.dataset.mr; await meMuda(meSel, o => { o.itens.splice(k, 1); }); meMsg('Item tirado.', true); return; }
    if (b.dataset.mpr !== undefined) { const k = +b.dataset.mpr; await meMuda(meSel, o => { o.pagos.splice(k, 1); }); meMsg('Pagamento tirado.', true); return; }
    if (b.dataset.mparte !== undefined) { const f = b.dataset.mparte; let v = 0;
      await meMuda(meSel, o => { const sd = meR(meTotal(o) - mePago(o)), feitas = o.pagos.filter(p => p.parte).length, fal = Math.max(1, ((o.div && o.div.n) || 1) - feitas); v = meR(Math.max(0, sd) / fal); if (v > 0) o.pagos.push({ valor: v, forma: f, ts: Date.now(), parte: true, por: QUEM }); });
      meMsg(`1 parte paga: ${brl(v)} no ${FORMAS[f]} ✔`, true); return; }
    if (b.id === 'meFechar') { meFechando = true; meFR = null; renderMesas(); $('#meFecha').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    if (b.id === 'meNaoF') { meFechando = false; renderMesas(); return; }
    if (b.dataset.mfr !== undefined) { meFR = b.dataset.mfr; renderMesas(); return; }
    if (b.id === 'meConf') { b.disabled = true; await meFecharConta(); return; }
    if (b.id === 'meCanc') { if (!confirm('Cancelar a ' + m.nome + '? Os itens somem e NÃO vira venda.')) return; await meAtualiza(); await db.doc('mesas/' + meSel).set({ nome: m.nome, fechada: true, cancelada: true, ts: Date.now(), por: QUEM }); meSel = null; meFechando = false; renderMesas(); msg(''); return; }
  } catch (er) { meMsg('Não consegui salvar. Verifique a internet.'); }
});
// Fecha a conta: vira UMA venda (com as formas de pagamento somadas) e a mesa fica livre
async function meFecharConta() {
  await meAtualiza(); const m = meDe(meSel); if (!m) { meMsg('Essa mesa já foi fechada.'); meFechando = false; renderMesas(); return; }
  const tot = meR(meTotal(m)), pagos = (m.pagos || []).map(p => Object.assign({}, p)), falta = meR(tot - mePago(m));
  if (falta > 0) { if (!meFR) { renderMesas(); return; } pagos.push({ valor: falta, forma: meFR }); }
  const pg = {}; pagos.forEach(p => { pg[p.forma] = meR((pg[p.forma] || 0) + (+p.valor || 0)); });
  const soma = pagos.reduce((s, p) => s + (+p.valor || 0), 0), troco = meR(soma - tot);
  if (troco > 0 && pg.dinheiro) pg.dinheiro = meR(Math.max(0, pg.dinheiro - troco));
  Object.keys(pg).forEach(k => { if (!(pg[k] > 0)) delete pg[k]; });
  const itens = (m.itens || []).filter(i => +i.qtd > 0).map(i => ({ nome: i.nome, cat: i.cat || 'outro', qtd: +i.qtd, preco: +i.preco || 0 }));
  const venda = Object.assign({ data: hoje(), texto: 'Mesa: ' + m.nome, ts: Date.now(), itens, total: tot, rot: m.nome, mesa: m.nome, pagamento: pg, origem: 'mesa' },
    troco > 0 ? { pagaCom: meR((pg.dinheiro || 0) + troco), troco } : {}, m.div && m.div.n > 1 ? { dividida: m.div.n } : {});
  await db.collection('vendas').add(venda);
  for (const i of (m.itens || []).filter(i => i.novo && +i.preco > 0 && !menu.some(x => nm(x.nome) === nm(i.nome)))) { try { await db.collection('cardapio').add({ nome: i.nome, cat: i.cat || 'outro', preco: +i.preco }); } catch (e) {} }
  await db.doc('mesas/' + m.id).set({ nome: m.nome, fechada: true, ts: Date.now(), por: QUEM });
  meSel = null; meFechando = false; meFR = null; meUlt = null; renderMesas();
  meMsg(''); $('#meGrade').insertAdjacentHTML('beforebegin', `<p class="okbox" id="meOk" style="margin-top:10px">${esc(m.nome)} fechada: ${brl(tot)}${troco > 0 ? ' · troco ' + brl(troco) : ''} ✔ Entrou nas vendas.</p>`);
  setTimeout(() => { const o = $('#meOk'); if (o) o.remove(); }, 8000);
}

// ---------- voz (microfone do navegador, grátis) ----------
// Cada caixa de texto com microfone: [botão, texto do botão, onde aparece o que está sendo ouvido]
const MIC = { mnCmd: ['#mnCmdM', '#mnCmdM span', '#mnCmdP'], meTxt: ['#meMic', '#meMic span', '#mePart'], txt: ['#mic', '#micL', '#part'], mTxt: ['#mMic', '#mMic span', '#mPart'], abG: ['#abGM', '#abGM span', '#abGP'], fG: ['#fGM', '#fGM span', '#fGP'], vTxt: ['#vMic', '#vMic span', '#vPart'] };
let dAlvo = 'txt';
const falar = alvo => () => { if (!DI) return; if (listening) { DI.stop(); return; } dAlvo = alvo;
  DI.start().catch(() => { Object.values(MIC).forEach(m => { $(m[0]).hidden = true; }); msg('Microfone não liberado — use o microfone do teclado.'); }); };
Object.keys(MIC).forEach(k => { $(MIC[k][0]).onclick = falar(k); });
DI = Dados.ditado();
if (DI) {
  Object.values(MIC).forEach(m => { $(m[0]).hidden = false; });
  // Desliga sozinho depois de alguns segundos de silêncio
  let ultParc = '', silTm = null, porSilencio = false;
  const vigia = (ms = 5000) => { clearTimeout(silTm); silTm = setTimeout(() => { if (listening) { porSilencio = true; DI.stop(); } }, ms); };
  const junta = (alvo, text) => { const a = $('#' + alvo); a.value = (a.value ? a.value.trimEnd() + ' ' : '') + text; a.dispatchEvent(new Event('input', { bubbles: true })); };
  DI.onPartial(({ text }) => { if (text) { ultParc = text; vigia(); } $(MIC[dAlvo][2]).textContent = text; });
  DI.onFinal(({ text }) => { ultParc = ''; junta(dAlvo, text); $(MIC[dAlvo][2]).textContent = ''; vigia(); });
  DI.onState(({ state }) => { listening = state === 'listening'; const m = MIC[dAlvo]; $(m[0]).classList.toggle('on', listening);
    $(m[1]).textContent = listening ? 'Parar' : 'Falar';
    if (listening) { porSilencio = false; vigia(8000); return; } // no começo dá mais tempo para a pessoa pensar
    clearTimeout(silTm);
    // a última frase que ainda não tinha sido confirmada não se perde
    if (ultParc.trim()) { junta(dAlvo, ultParc.trim()); ultParc = ''; }
    $(m[2]).textContent = '';
    if (dAlvo !== 'txt') return;
    if (enviarAoParar) { enviarAoParar = false; enviarTexto(); return; }
    if ($('#txt').value.trim() && !pend) msg(porSilencio ? 'O microfone desligou sozinho. Confira o texto e toque em Enviar.' : 'Terminou de falar? Toque em Enviar.'); });
}
if (S) { $('#cam').hidden = false; $('#arq').hidden = false; $('#mFotoL').hidden = false; }

// ---------- dados ----------
render(); renderMenu();
const tm = setTimeout(() => msg('Ainda carregando os dados…'), 10000);
const sub = (c, f) => db.collection(c).onSnapshot(s => { clearTimeout(tm); if ($('#msg').textContent.startsWith('Ainda')) msg('');
  f(s.docs.map(x => Object.assign({ id: x.id }, x.data()))); render(); }, () => { clearTimeout(tm); msg('Não consegui carregar os dados. Verifique a internet.'); });
sub('cardapio', a => { menu = a.sort((x, y) => Object.keys(CATS).indexOf(x.cat) - Object.keys(CATS).indexOf(y.cat) || String(x.nome).localeCompare(String(y.nome))); renderMenu(); });
db.doc('cfg/equipe').onSnapshot(s => { const p = s.exists ? s.data().pessoas : null; equipe = Array.isArray(p) ? p.filter(x => x && x.nome && +x.diaria > 0).map(x => ({ nome: String(x.nome), diaria: +x.diaria })) : []; renderEq(); }, () => {});
sub('fechamentos', a => { fechs = a; fLoad(); });
if (DONO) sub('custos', a => { custos = Object.fromEntries(a.map(x => [x.id, x])); renderMenu(); });
db.doc('cfg/geral').onSnapshot(s => { geral = s.exists ? Object.assign({}, s.data()) : {}; geralOk = true; sincBairros(); renderFEnt(); txLoad(); fCalc(); render();
  if (s.exists) { const v = +s.data().meta, t = +s.data().troco; if (v > 0 && v < 100) meta = v; if (t > 0 && t !== trocoPad) { trocoPad = t; fLoad(); } }
  if (document.activeElement !== $('#meta')) $('#meta').value = meta; render(); }, () => {});
sub('vendas', a => { vendas = a; vendasOk = true; renderEnt(); renderFEnt(); sincMoto(); }); sub('despesas', a => { desp = a; });
sub('motodias', a => { mdiasAll = a; filtraMoto(); mdiasOk = true; if (!mDirty) carregaDia(); renderAcerto(); renderRel(); sincMoto(); });
sub('motopag', a => { mpagsAll = a; filtraMoto(); renderAcerto(); renderMsg(); });
// mesas: se o banco ainda não liberou para o caixa, não atrapalha o resto do app
db.collection('mesas').onSnapshot(s => { mesas = s.docs.map(x => Object.assign({ id: x.id }, x.data())); renderMesas(); }, () => { mesasErro = true; renderMesas(); });
sub('vales', a => { vales = a; renderVales(); renderAcerto(); renderMsg(); renderRel(); fValeDica(); });
db.doc('moto/config').onSnapshot(s => { if (s.exists) { const x = s.data(); mraw = Object.assign({}, x); delete mraw.id; mcfg = { diaria: +x.diaria || 0, bairros: Array.isArray(x.bairros) ? x.bairros : [], motoboys: Array.isArray(x.motoboys) ? x.motoboys : null }; }
  mcfgOk = true; renderMSel(); filtraMoto(); sincBairros(); sincMoto(); renderCfg(); renderMot(); renderAcerto(); pgLoad(); renderRel(); if (!mDirty) carregaDia(); }, () => {});
// Ao voltar para o app (ex.: lançou em outro celular), busca de novo
let ultimaVolta = Date.now();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - ultimaVolta > 30000 && !mDirty && !pend) { ultimaVolta = Date.now(); db.recarregar().catch(() => {}); } });
}

boot();
})();
