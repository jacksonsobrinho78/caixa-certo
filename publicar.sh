#!/usr/bin/env bash
# Publica o app em bateucaixa.com.br. Uso: ./publicar.sh "o que mudou"
# 1) sobe o número da versão (sw.js e app.js) 2) roda o teste automático; se falhar, NÃO publica
# 3) commit + envia para o GitHub Pages 4) espera a versão nova aparecer no ar
set -e
cd "$(dirname "$0")"
[ -n "$1" ] || { echo 'Diga o que mudou: ./publicar.sh "texto"'; exit 1; }
atual=$(grep -o "bateucaixa-v[0-9]*" app/sw.js | grep -o "[0-9]*$"); nova=$((atual + 1))
sed -i "s/bateucaixa-v$atual/bateucaixa-v$nova/" app/sw.js
sed -i "s/const VERSAO = 'v[0-9]*'/const VERSAO = 'v$nova'/" app/app.js
if ! node testes/teste-leitura.mjs; then
  sed -i "s/bateucaixa-v$nova/bateucaixa-v$atual/" app/sw.js; sed -i "s/const VERSAO = 'v$nova'/const VERSAO = 'v$atual'/" app/app.js
  echo "TESTE FALHOU: nada foi publicado."; exit 1
fi
git add -A app supabase testes publicar.sh
git commit -qm "v$nova: $1

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git subtree push --prefix app origin gh-pages
git push -q origin HEAD
for i in $(seq 1 40); do curl -s "https://bateucaixa.com.br/sw.js?x=$RANDOM" | grep -q "bateucaixa-v$nova'" && { echo "NO AR: v$nova"; exit 0; }; sleep 10; done
echo "Publicado, mas o site ainda não mostrou a v$nova (pode demorar alguns minutos)."
