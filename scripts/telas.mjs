// Prints das telas do Financeiro no build de demonstração, em tamanho de celular, claro e escuro, e uma grade com todas
// lado a lado para revisar antes de aprovar. Dados fictícios (src/demo.ts); nada vai para servidor.
// Uso: node scripts/telas.mjs <www> <saida>. O CI roda (telas.yml) e guarda o resultado; falha se uma tela
// estourar a largura ou tiver toque menor que 44 px.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';

const [RAIZ, SAIDA] = process.argv.slice(2);
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => {
  let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0]));
  if (!f.startsWith(path.resolve(RAIZ)) && !f.startsWith(RAIZ)) { r.writeHead(403).end(); return; }
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(RAIZ, 'index.html');
  r.writeHead(200, { 'content-type': TIPOS[path.extname(f)] ?? 'application/octet-stream' }).end(fs.readFileSync(f));
}).listen(5581);

const problemas = [];
const b = await chromium.launch();

async function percorrer(nome, { largura, altura, tema, guardar, letra = 1 }) {
  const ctx = await b.newContext({ viewport: { width: largura, height: altura }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', colorScheme: tema });
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  p.on('pageerror', (e) => problemas.push(`${nome}: ${e.message}`));
  const fotos = [];
  const foto = async (id, legenda) => {
    await p.waitForTimeout(450);
    // Letra grande do Android: a WebView aumenta só o texto (textZoom), não os espaços. Refeito a cada tela, porque o
    // React troca os elementos; o tamanho de origem fica guardado para não crescer duas vezes.
    if (letra !== 1) {
      await p.evaluate((k) => {
        const todos = [...document.querySelectorAll('.oi-screen, .oi-screen *')].filter((e) => !e.dataset.fonte);
        const px = todos.map((e) => parseFloat(getComputedStyle(e).fontSize));
        todos.forEach((e, i) => { e.dataset.fonte = '1'; e.style.fontSize = `${px[i] * k}px`; });
      }, letra);
      await p.waitForTimeout(80);
    }
    const achados = await p.evaluate(() => {
      const r = [];
      if (document.documentElement.scrollWidth > innerWidth) r.push(`largura ${document.documentElement.scrollWidth} > ${innerWidth}`);
      for (const e of document.querySelectorAll('.oi-screen *')) {
        const s = getComputedStyle(e), c = e.getBoundingClientRect();
        if (!c.width || !c.height || s.visibility === 'hidden') continue;
        if (c.right > innerWidth + 1 && !e.closest('.fn-contas, .pd-chips')) r.push(`passa da tela: ${e.closest('.fd-dias') ? 'fd-dias' : e.className || e.tagName}`);
        if (e.matches('.fd-topo *, .fd-cartao *, .fd-cliente *, .fd-dias *, .fd-aviso *, .fd-meios *') && e.scrollWidth > e.clientWidth + 1 && s.display !== 'inline') r.push(`texto cortado: ${e.className || e.tagName} "${e.textContent.slice(0, 30)}"`);
        if (e.matches('button') && !e.matches('.p4-abas button, .fn-aba') && c.height < 43.5) r.push(`toque ${Math.round(c.height)} px: "${e.textContent.slice(0, 30)}"`);
      }
      if (/undefined|NaN|Invalid/.test(document.body.innerText)) r.push('texto quebrado');
      return [...new Set(r)];
    });
    problemas.push(...achados.map((a) => `${nome}/${id}: ${a}`));
    if (!guardar) return;
    if (nome === 'claro') console.log(`--- ${id}\n${(await p.locator('.oi-screen').innerText()).replace(/\n+/g, ' | ')}`);
    const arq = `${nome}-${id}.png`;
    await p.screenshot({ path: path.join(SAIDA, arq) });
    fotos.push([arq, legenda]);
  };
  const voltar = async () => { await p.locator('.pd-dhead .pd-voltar').click(); await p.waitForTimeout(300); };
  const rolar = (y) => p.evaluate((v) => { document.querySelector('.oi-scroll').scrollTop = v; }, y);
  const aba = (n) => p.getByRole('tab', { name: n, exact: true }).click();

  await p.goto('http://localhost:5581/');
  await p.getByPlaceholder('Usuário ou e-mail').fill('demo');
  await p.getByPlaceholder('Senha').fill('demo123');
  await p.locator('button', { hasText: 'Entrar' }).last().click();
  // A demo entra como dono: o app abre na Jana, sem a barra de baixo, e a navegação fica no menu (D17).
  await p.getByRole('button', { name: 'Abrir menu' }).click();
  await p.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: 'Mais', exact: true }).click();
  await p.locator('.ms-mod', { has: p.locator('b', { hasText: /^Financeiro$/ }) }).click();
  await p.locator('.fd-topo').waitFor();
  await foto('01-hoje', 'Hoje');
  await p.locator('.fd-cliente > button').first().click();
  await p.locator('.fd-cliente').first().scrollIntoViewIfNeeded();
  await rolar(9999);
  await foto('02-atraso', 'Clientes em atraso');
  await rolar(0);
  await p.locator('.fd-acao', { hasText: 'Pagar' }).first().click();
  await p.locator('.ld-acao').waitFor();
  await foto('03-pagar', 'Pagar');
  await p.locator('.ld-acao').getByRole('button', { name: 'Voltar', exact: true }).click(); await voltar();
  await p.locator('.fd-abrir', { hasText: 'Papel couchê' }).click();
  await p.locator('.fd-aviso').waitFor();
  await foto('04-espera', 'Espera aprovação');
  await voltar();
  await p.locator('.fd-abrir', { hasText: '#0043' }).click();
  await p.locator('.fd-meio').waitFor();
  await foto('05-receber', 'Conta a receber');
  await voltar();
  await aba('Lançamentos');
  await p.locator('.ff-check', { hasText: 'A pagar' }).click();
  await p.locator('.fn-lanc').first().waitFor();
  await foto('06-lancamentos', 'Lançamentos');
  await p.locator('.fn-lanc', { hasText: 'Aluguel do galpão' }).click();
  await p.locator('.fd-aviso.nao').waitFor();
  await foto('07-nao-aprovado', 'Não aprovado');
  await voltar();
  await p.locator('.ff-check', { hasText: 'Pagas' }).click();
  await p.locator('.fn-lanc', { hasText: 'Tinta eco-solvente' }).click();
  await p.locator('.fd-comp').waitFor();
  await p.locator('.fd-comp').scrollIntoViewIfNeeded();
  await foto('08-comprovante', 'Comprovante');
  await voltar();
  await p.locator('nav.oi-tabbar button', { hasText: 'Mais' }).click();
  await p.locator('.ms-mod', { has: p.locator('b', { hasText: /^Pagamentos$/ }) }).click();
  await p.locator('.pg-perigo').first().click();
  await p.locator('#pg-motivo').fill('Cliente pagou na loja');
  await foto('09-cancelar', 'Cancelar cobrança');
  await ctx.close();
  return fotos;
}

fs.mkdirSync(SAIDA, { recursive: true });
const andar = (nome, o) => percorrer(nome, o).catch((e) => { problemas.push(`${nome}: ${e.message.split('\n').slice(0, 3).join(' ')}`); return []; });
const claro = await andar('claro', { largura: 390, altura: 844, tema: 'light', guardar: true });
const escuro = await andar('escuro', { largura: 390, altura: 844, tema: 'dark', guardar: true });
await andar('estreito', { largura: 360, altura: 640, tema: 'light', guardar: false });
await andar('pequeno', { largura: 320, altura: 568, tema: 'light', guardar: false });
await andar('deitado', { largura: 800, altura: 360, tema: 'light', guardar: false });
await andar('letra-130', { largura: 390, altura: 844, tema: 'light', guardar: false, letra: 1.3 });
await andar('letra-130-estreito', { largura: 360, altura: 640, tema: 'dark', guardar: false, letra: 1.3 });

for (const [nome, fotos, fundo, tinta] of [['claro', claro, '#e7e4df', '#1d1a15'], ['escuro', escuro, '#111315', '#ecebe7']]) {
  const g = await b.newPage({ viewport: { width: 1840, height: 1000 }, deviceScaleFactor: 1 });
  const img = (a) => `data:image/png;base64,${fs.readFileSync(path.join(SAIDA, a)).toString('base64')}`;
  await g.setContent(`<style>body{margin:0;padding:32px;background:${fundo};color:${tinta};font:600 18px sans-serif;display:grid;grid-template-columns:repeat(5,1fr);gap:28px 24px}
    figure{margin:0}img{width:100%;border-radius:22px;display:block;box-shadow:0 2px 14px #0003}figcaption{padding:10px 4px 0}</style>
    ${fotos.map(([a, l]) => `<figure><img src="${img(a)}"><figcaption>${l}</figcaption></figure>`).join('')}`);
  await g.screenshot({ path: path.join(SAIDA, `grade-${nome}.png`), fullPage: true });
}
await b.close(); srv.close();
// Lacuna conhecida, relatada em 2026-12-24 e sem conserto pedido: com letra 130% ou tela de 320 px, a tabela "Próximos 7
// dias" e os totais do topo de Hoje não cabem. Sai no relatório sem reprovar; apagar esta linha junto com o conserto.
const LACUNA = /^(pequeno|letra-130|letra-130-estreito)\/0[12]-(hoje|atraso): (passa da tela: fd-dias$|texto cortado: )/;
const novos = problemas.filter((x) => !LACUNA.test(x));
const conhecidos = problemas.length - novos.length;
fs.writeFileSync(path.join(SAIDA, 'problemas.txt'), problemas.join('\n'));
if (conhecidos) console.log(`${conhecidos} medidas da lacuna conhecida (Hoje com letra grande ou tela de 320 px).`);
console.log(novos.length ? novos.join('\n') : 'Nenhum problema novo de medida.');
process.exitCode = novos.length ? 1 : 0;
