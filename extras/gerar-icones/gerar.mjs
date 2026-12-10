// Gera o logo Rush Corridas (SVG) e todos os PNGs (app, Play Store, compartilhamento).
// Uso (na raiz do projeto): NODE_PATH=$(npm root -g) node extras/gerar-icones/gerar.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { writeFileSync } from 'node:fs';

const TEMAS = {
  passageiro: { g1: '#1AA6A6', g2: '#05383C', acento: '#FF6B57', acento2: '#FF9272', ponto: '#0B5F63', arq: 'logo.svg', prefixo: '' },
  motorista: { g1: '#2B4866', g2: '#0A1520', acento: '#FF6B57', acento2: '#FF9272', ponto: '#26405A', arq: 'logo-motorista.svg', prefixo: 'motorista-' },
};

/** O "R" em itálico (velocidade) com o ponto de localização dentro e três linhas de vento. Cabe em 512x512. */
const marca = (t, esc = 1) => `<g transform="translate(256 256) scale(${esc}) translate(-206 -256)">
  <g transform="translate(262 256) skewX(-11) translate(-262 -256)">
    <path d="M196 388V124H292a78 78 0 0 1 0 156H196" fill="none" stroke="#fff" stroke-width="58" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M286 282L362 388" fill="none" stroke="#fff" stroke-width="58" stroke-linecap="round"/>
  </g>
  <g fill="none" stroke="${t.acento}" stroke-width="22" stroke-linecap="round">
    <path d="M62 170H132"/><path d="M40 252H112"/><path d="M62 334H132"/>
  </g>
  <circle cx="296" cy="202" r="24" fill="${t.acento}"/><circle cx="296" cy="202" r="9" fill="#fff"/>
</g>`;

const defs = (t) => `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t.g1}"/><stop offset="1" stop-color="${t.g2}"/></linearGradient><clipPath id="c"><rect width="512" height="512" rx="118"/></clipPath></defs>`;
const icone = (t, { redondo = true, esc = 1 } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${defs(t)}
<rect width="512" height="512" ${redondo ? 'rx="118"' : ''} fill="url(#g)"/>
<g clip-path="${redondo ? 'url(#c)' : 'none'}"><circle cx="430" cy="82" r="160" fill="#fff" opacity=".07"/></g>
${marca(t, esc)}</svg>`;

const b = await chromium.launch();
const ctx = await b.newContext({ deviceScaleFactor: 1 });
const p = await ctx.newPage();
async function png(html, w, h, saida, transparente = true) {
  await p.setViewportSize({ width: w, height: h });
  await p.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block}</style>${html}`);
  await p.screenshot({ path: saida, omitBackground: transparente, clip: { x: 0, y: 0, width: w, height: h } });
}
const svgTam = (svg, n) => svg.replace('<svg ', `<svg width="${n}" height="${n}" `);

for (const [nome, t] of Object.entries(TEMAS)) {
  writeFileSync(`site/icons/${t.arq}`, icone(t) + '\n');
  const pre = t.prefixo;
  await png(svgTam(icone(t), 192), 192, 192, `site/icons/${pre ? pre + '192.png' : 'icon-192.png'}`);
  await png(svgTam(icone(t), 512), 512, 512, `site/icons/${pre ? pre + '512.png' : 'icon-512.png'}`);
  await png(svgTam(icone(t, { redondo: false, esc: 0.78 }), 512), 512, 512, `site/icons/${pre ? pre + 'maskable-512.png' : 'icon-maskable-512.png'}`, false);
  await png(svgTam(icone(t, { redondo: false, esc: 0.9 }), 180), 180, 180, `site/icons/${pre ? 'apple-touch-icon-motorista.png' : 'apple-touch-icon.png'}`, false);
  await png(svgTam(icone(t), 64), 64, 64, `site/icons/${pre ? 'favicon-motorista-64.png' : 'favicon-64.png'}`);
  if (!pre) await png(svgTam(icone(t), 32), 32, 32, 'site/icons/favicon-32.png');
  await png(svgTam(icone(t), 512), 512, 512, `extras/play-store/icone-512-${nome}.png`);
}

// imagens grandes: destaque da Play Store (1024x500) e compartilhamento (1200x630)
const fundo = (t) => `linear-gradient(135deg, ${t.g1} -30%, ${t.g2} 70%)`;
const grande = (t, w, h, titulo, sub, botao, escIcone) => `<div style="position:relative;width:${w}px;height:${h}px;overflow:hidden;background:${fundo(t)};font-family:Inter,system-ui,sans-serif;color:#fff">
  <div style="position:absolute;right:-${w * 0.1}px;top:-${h * 0.3}px;width:${h * 1.1}px;height:${h * 1.1}px;border-radius:50%;background:#fff;opacity:.08"></div>
  <div style="position:absolute;left:${w * 0.18}px;bottom:-${h * 0.55}px;width:${h * 0.9}px;height:${h * 0.9}px;border-radius:50%;background:${t.acento};opacity:.18"></div>
  <div style="position:absolute;left:${w * 0.07}px;top:${(h - escIcone) / 2}px;filter:drop-shadow(0 16px 24px rgba(0,0,0,.35))">${svgTam(icone(t), escIcone)}</div>
  <div style="position:absolute;left:${w * 0.07 + escIcone + w * 0.045}px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center;gap:${h * 0.03}px">
    <div style="font-size:${h * 0.15}px;font-weight:800;letter-spacing:-.03em;line-height:1">${titulo}</div>
    <div style="font-size:${h * 0.058}px;line-height:1.3;opacity:.92;max-width:${w * 0.45}px">${sub}</div>
    <div style="margin-top:${h * 0.03}px;align-self:flex-start;background:${t.acento};padding:${h * 0.026}px ${h * 0.05}px;border-radius:999px;font-weight:700;font-size:${h * 0.044}px">${botao}</div>
  </div></div>`;
await png(grande(TEMAS.passageiro, 1024, 500, 'Rush Corridas', 'Corrida rápida na sua cidade, com preço fechado antes de chamar.', 'Peça agora', 220), 1024, 500, 'extras/play-store/imagem-de-destaque-passageiro-1024x500.png', false);
await png(grande(TEMAS.motorista, 1024, 500, 'Rush Motorista', 'Receba corridas perto de você e fique com o valor combinado.', 'Dirija com a Rush', 220), 1024, 500, 'extras/play-store/imagem-de-destaque-motorista-1024x500.png', false);
await png(grande(TEMAS.passageiro, 1200, 630, 'Rush Corridas', 'Corrida rápida na sua cidade, com preço fechado antes de chamar.', 'Peça sua corrida agora', 300), 1200, 630, 'site/icons/og-image.png', false);
await b.close();
console.log('ícones gerados');
