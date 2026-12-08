// Temas de cor e configurações do app (nome, WhatsApp, aviso). As escolhas ficam na tabela
// config_app e valem para passageiro, motorista e admin. Um cache local evita "piscar" a cor antiga.
const CACHE = 'rj-config';

export const PRESETS = {
  turquesa: { nome: 'Turquesa', teal: '#0B5F63', teal2: '#0F7C80', mint: '#DFF1EC', coral: '#FF6B57', coral2: '#FF8A6B', sand: '#FFF6EE', line: '#E3EEEC', ink: '#10282A', muted: '#6B8587' },
  azul: { nome: 'Azul', teal: '#1E4FBF', teal2: '#2F6BE0', mint: '#E3ECFD', coral: '#FF9F1C', coral2: '#FFB547', sand: '#F4F7FD', line: '#E0E8F6', ink: '#0F1E3D', muted: '#62749B' },
  verde: { nome: 'Verde', teal: '#166534', teal2: '#1E8A4C', mint: '#E0F3E6', coral: '#F59E0B', coral2: '#FBBF24', sand: '#F6FBF5', line: '#E0EEE3', ink: '#10281A', muted: '#648270' },
  roxo: { nome: 'Roxo', teal: '#5B21B6', teal2: '#7C3AED', mint: '#EDE7FB', coral: '#FF4D8D', coral2: '#FF7BAA', sand: '#FAF6FF', line: '#EAE3F7', ink: '#1E1236', muted: '#76699A' },
  grafite: { nome: 'Grafite', teal: '#1F2937', teal2: '#374151', mint: '#E7EAEE', coral: '#F59E0B', coral2: '#FBB93B', sand: '#F6F6F4', line: '#E4E6EA', ink: '#111827', muted: '#6B7280' },
  vinho: { nome: 'Vinho', teal: '#8E1B3A', teal2: '#B02A4D', mint: '#FBE6EB', coral: '#F97316', coral2: '#FB923C', sand: '#FFF7F7', line: '#F2E0E4', ink: '#2A0E16', muted: '#8C6670' },
};

const hex = (c) => /^#[0-9a-fA-F]{6}$/.test(c || '');
const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const toHex = (a) => '#' + a.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
/** Mistura a cor `c` com `alvo` (0 a 1 = quanto vai para o alvo). */
export const misturar = (c, alvo, t) => { const a = rgb(c), b = rgb(alvo); return toHex(a.map((v, i) => v + (b[i] - v) * t)); };

/** Cores finais de uma configuração: preset + cores personalizadas por cima. */
export function coresDe(cfg = {}) {
  const base = { ...(PRESETS[cfg.tema] || PRESETS.turquesa) };
  if (hex(cfg.cor1)) {
    base.teal = cfg.cor1; base.teal2 = misturar(cfg.cor1, '#ffffff', 0.18);
    base.mint = misturar(cfg.cor1, '#ffffff', 0.88); base.sand = misturar(cfg.cor1, '#ffffff', 0.96);
    base.line = misturar(cfg.cor1, '#ffffff', 0.85); base.ink = misturar(cfg.cor1, '#000000', 0.8);
    base.muted = misturar(cfg.cor1, '#808080', 0.55);
  }
  if (hex(cfg.cor2)) { base.coral = cfg.cor2; base.coral2 = misturar(cfg.cor2, '#ffffff', 0.2); }
  return base;
}

/* ------------------------------------------------------------------ claro / escuro */
const CH_APAR = 'rj-aparencia';
/** Preferência do aparelho: 'auto' (segue o celular, padrão), 'claro' ou 'escuro'. Vale para o app todo, mapa incluído. */
export function lerAparencia() {
  try {
    const v = localStorage.getItem(CH_APAR);
    if (v === 'claro' || v === 'escuro' || v === 'auto') return v;
    const antigo = localStorage.getItem('rj-mapa');   // quem já tinha escolhido o mapa escuro/claro mantém a escolha
    if (antigo === 'escuro' || antigo === 'claro') return antigo;
  } catch (e) { /* sem armazenamento */ }
  return 'auto';
}
const sistemaEscuro = () => { try { return window.matchMedia('(prefers-color-scheme: dark)').matches; } catch (e) { return false; } };
export const escuroAgora = () => { const v = lerAparencia(); return v === 'escuro' || (v === 'auto' && sistemaEscuro()); };

/** Luminância relativa (0 a 1) e contraste entre duas cores (1 a 21), como nas regras de acessibilidade (WCAG). */
export function luz(c) { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; const [r, g, b] = rgb(c); return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); }
export function contraste(a, b) { const x = luz(a), y = luz(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }

export const FUNDO_ESCURO = { sand: '#0D1517', sheet: '#131E21', mint: '#1E3237', line: '#2B4147', ink: '#E9F2F0', muted: '#93A9AB' };

/** Cores do modo escuro: fundos neutros (iguais para todos os temas) e destaques tirados da cor do tema escolhido no admin. */
export function coresEscuras(cfg = {}) {
  const c = coresDe(cfg);
  const clarear = (cor, min) => { let t = 0, o = cor; while (contraste(o, FUNDO_ESCURO.sheet) < min && t < 1) { t += 0.05; o = misturar(cor, '#ffffff', t); } return o; };
  // botões e blocos coloridos: a cor do tema, clareada só se ficar escura demais para aparecer no fundo escuro
  const teal = contraste(c.teal, FUNDO_ESCURO.sheet) < 1.9 ? clarear(c.teal, 1.9) : c.teal;
  return { ...c, ...FUNDO_ESCURO, teal, teal2: misturar(teal, '#ffffff', 0.14), coral: clarear(c.coral, 4.5), coral2: clarear(c.coral2, 4.5), on: clarear(c.teal2 || c.teal, 5.2) };
}

let ultimaCfg = {};
export function aplicarTema(cfg = {}, alvo = document.documentElement) {
  ultimaCfg = cfg;
  const escuro = alvo === document.documentElement && escuroAgora();
  const c = escuro ? coresEscuras(cfg) : { ...coresDe(cfg), on: coresDe(cfg).teal };
  for (const k of ['teal', 'teal2', 'mint', 'coral', 'coral2', 'sand', 'line', 'ink', 'muted', 'on']) alvo.style.setProperty('--' + k, c[k]);
  if (alvo === document.documentElement) document.documentElement.dataset.tema = escuro ? 'escuro' : 'claro';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', escuro ? FUNDO_ESCURO.sand : c.teal);
  if (cfg.nome) {
    document.querySelectorAll('.brandchip').forEach((e) => { e.textContent = cfg.nome; });
    if (document.title.startsWith('Rota Justa')) document.title = document.title.replace('Rota Justa', cfg.nome);
  }
}

/** Troca a aparência ('auto' | 'claro' | 'escuro'), reaplica as cores e avisa o mapa. */
export function definirAparencia(v) {
  try { localStorage.setItem(CH_APAR, v === 'claro' || v === 'escuro' ? v : 'auto'); } catch (e) { /* ignora */ }
  aplicarTema(ultimaCfg);
  window.dispatchEvent(new CustomEvent('rj-aparencia', { detail: { escuro: escuroAgora() } }));
}
// no modo automático, acompanha o celular quando ele muda de claro para escuro (ex.: à noite)
try {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (lerAparencia() === 'auto') { aplicarTema(ultimaCfg); window.dispatchEvent(new CustomEvent('rj-aparencia', { detail: { escuro: escuroAgora() } })); }
  });
} catch (e) { /* navegador antigo */ }

export function configLocal() {
  try { return JSON.parse(localStorage.getItem(CACHE) || '{}'); } catch (e) { return {}; }
}

/** Aplica o cache na hora e depois busca a versão nova no banco. */
export async function carregarConfig(sb) {
  const cache = configLocal();
  aplicarTema(cache);
  try {
    const { data } = await sb.from('config_app').select('*').eq('id', 1).maybeSingle();
    if (data) {
      try { localStorage.setItem(CACHE, JSON.stringify(data)); } catch (e) { /* ignora */ }
      aplicarTema(data);
      return data;
    }
  } catch (e) { /* sem rede: fica o cache */ }
  return cache;
}

aplicarTema(configLocal());
