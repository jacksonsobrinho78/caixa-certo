// Teste automático: roda ANTES de cada publicação (publicar.sh). Se algo falhar, a versão não sobe.
// Uso: node testes/teste-leitura.mjs
// Confere: arquivos do app sem erro de sintaxe; todos os scripts no cache do app; instruções da IA abaixo do limite
// do servidor para cardápios pequenos e enormes (texto e foto); números do cardápio voltam para o item certo;
// função "ler" no ar respondendo.
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), app = p => path.join(raiz, 'app', p);
let falhas = 0; const ok = (cond, nome, extra = '') => { console.log((cond ? '  ok   ' : '  FALHOU ') + nome + (extra ? ' — ' + extra : '')); if (!cond) falhas++; };

console.log('1. Arquivos do app');
const html = readFileSync(app('index.html'), 'utf8'), sw = readFileSync(app('sw.js'), 'utf8');
const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]).filter(s => !/^https?:/.test(s));
for (const s of scripts) {
  ok(existsSync(app(s)), s + ' existe');
  try { execFileSync(process.execPath, ['--check', app(s)], { stdio: 'pipe' }); ok(true, s + ' sem erro de sintaxe'); }
  catch (e) { ok(false, s + ' sem erro de sintaxe', String(e.stderr).split('\n').slice(0, 4).join(' ')); }
  ok(sw.includes(`'${s}'`), s + ' está no cache do app (sw.js)');
}
const vSw = (sw.match(/bateucaixa-(v\d+)/) || [])[1], vApp = (readFileSync(app('app.js'), 'utf8').match(/const VERSAO = '(v\d+)'/) || [])[1];
ok(vSw && vSw === vApp, 'versão do app.js igual à do sw.js', vApp + ' / ' + vSw);

console.log('2. Tamanho das instruções da IA');
const fn = readFileSync(path.join(raiz, 'supabase/functions/ler/index.ts'), 'utf8');
const limServ = +(fn.match(/prompt\.length > (\d+)/) || [])[1];
await import('file://' + app('leitura.js').replace(/\\/g, '/'));
const L = globalThis.Leitura;
ok(limServ > 0 && L.LIMITE + 1000 <= limServ, `limite do app (${L.LIMITE}) com folga abaixo do servidor (${limServ})`);
const cats = ['dog', 'lanche', 'combo', 'porcao', 'bebida', 'doce', 'outro'];
const nomes = ['X-Salada', 'X-Bacon Especial da Casa com Cheddar Cremoso', 'Dog Duplo Prensado', 'Coca-Cola 2 Litros', 'Porção de Fritas Grande com Cheddar e Bacon', 'Açaí 500ml com Leite Ninho'];
const cardapio = n => Array.from({ length: n }, (_, k) => ({ id: 'id' + k.toString(36).padStart(18, 'x'), nome: nomes[k % nomes.length] + ' ' + (k + 1), cat: cats[k % cats.length], preco: 10 + (k % 40) + 0.5 }));
const base = { hoje: '2026-12-10', cats: ['Insumos / mercado', 'Gás', 'Embalagens'], equipe: [{ nome: 'Ana', diaria: 80 }], bairros: Array.from({ length: 40 }, (_, k) => ({ nome: 'Bairro ' + k, taxa: 5 })) };
const textoLongo = 'mesa 3: 2 x salada 1, 1 dog duplo 3, coca 2 litros 4; entrega pro João no Bairro 2, pagou no pix. '.repeat(25);
for (const n of [0, 30, 202, 600, 2000]) for (const [rot, extra] of [['texto', { texto: textoLongo }], ['foto', { texto: '', imagem: true }]]) {
  const r = L.montar({ ...base, ...extra, menu: cardapio(n) });
  ok(r.tamanho <= L.LIMITE && r.prompt.length === r.tamanho, `cardápio ${n} itens, ${rot}: ${r.tamanho} letras (${r.modo})`);
  ok(!r.prompt.includes('§MENU§'), `cardápio ${n} itens, ${rot}: lista entrou nas instruções`);
  if (n) { const linhas = r.prompt.split('\n').filter(l => /^\d+ \| /.test(l));
    ok(linhas.length === r.lista.length && linhas.every((l, k) => l.startsWith((k + 1) + ' | ' + r.lista[k].nome + ' |')), `cardápio ${n} itens, ${rot}: número de cada linha aponta para o item certo`); }
}
// cardápio enorme no texto: o item pedido tem que estar entre os mandados
{ const m = cardapio(2000); m.push({ id: 'alvo', nome: 'Pastel de Palmito', cat: 'outro', preco: 12 });
  const r = L.montar({ ...base, texto: '3 pastel de palmito', menu: m });
  ok(r.lista.some(i => i.id === 'alvo'), 'cardápio enorme: o item escrito vai para a IA', r.modo + ', ' + r.lista.length + ' itens'); }

console.log('3. Função "ler" no ar');
const cfg = readFileSync(app('config.js'), 'utf8'), url = (cfg.match(/https:\/\/[a-z0-9]+\.supabase\.co/) || [])[0];
const anon = (cfg.match(/eyJ[\w-]+\.[\w-]+\.[\w-]+/) || [])[0];
try {
  const r = await fetch(url + '/functions/v1/ler', { method: 'POST', headers: { 'content-type': 'application/json', apikey: anon, authorization: 'Bearer ' + anon }, body: '{}' });
  const j = await r.json().catch(() => ({}));
  ok(r.status === 401 && (j.erro === 'login' || /jwt|auth/i.test(JSON.stringify(j))), 'função responde e exige login', r.status + ' ' + JSON.stringify(j).slice(0, 80));
} catch (e) { ok(false, 'função responde', String(e)); }

console.log(falhas ? `\n${falhas} FALHA(S): não publique.` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
