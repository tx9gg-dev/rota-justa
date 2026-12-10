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

export function aplicarTema(cfg = {}, alvo = document.documentElement) {
  const c = coresDe(cfg);
  const esc = lerModo();
  // no modo escuro, mint/sand/line/ink/muted vêm do CSS (data-modo=escuro); a cor da marca continua a do tema
  for (const k of ['teal', 'teal2', 'coral', 'coral2']) alvo.style.setProperty('--' + k, c[k]);
  for (const k of ['mint', 'sand', 'line', 'ink', 'muted']) { if (esc) alvo.style.removeProperty('--' + k); else alvo.style.setProperty('--' + k, c[k]); }
  if (esc) alvo.style.setProperty('--tx', misturar(c.teal, '#ffffff', 0.6)); else alvo.style.removeProperty('--tx');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', esc ? '#12181b' : c.teal);
  if (cfg.nome) {
    document.querySelectorAll('.brandchip').forEach((e) => { if (!/Motorista/.test(e.textContent)) e.textContent = cfg.nome; });
    if (document.title.startsWith('Rush Corridas') && !/Motorista/.test(document.title)) document.title = document.title.replace('Rush Corridas', cfg.nome);
  }
}

/* modo claro/escuro do app inteiro (a mesma chave do botão do mapa) */
export function lerModo() { try { return localStorage.getItem('rj-mapa') === 'escuro'; } catch (e) { return false; } }
export function setModo(v) {
  try { localStorage.setItem('rj-mapa', v ? 'escuro' : 'claro'); } catch (e) { /* ignora */ }
  document.documentElement.dataset.modo = v ? 'escuro' : 'claro';
  aplicarTema(configLocal());
}
document.documentElement.dataset.modo = lerModo() ? 'escuro' : 'claro';

/** O nome antigo ("Rota Justa"/"Rush") que ainda esteja no banco ou no cache vira "Rush Corridas". */
export function limparNome(cfg) {
  if (cfg && typeof cfg.nome === 'string' && (/rota\s*justa/i.test(cfg.nome) || /^\s*rush\s*$/i.test(cfg.nome))) return { ...cfg, nome: 'Rush Corridas' };
  return cfg;
}
export function configLocal() {
  try { return limparNome(JSON.parse(localStorage.getItem(CACHE) || '{}')); } catch (e) { return {}; }
}

/** Aplica o cache na hora e depois busca a versão nova no banco. */
export async function carregarConfig(sb) {
  const cache = configLocal();
  aplicarTema(cache);
  try {
    const { data } = await sb.from('config_app').select('*').eq('id', 1).maybeSingle();
    if (data) {
      const cfg = limparNome(data);
      try { localStorage.setItem(CACHE, JSON.stringify(cfg)); } catch (e) { /* ignora */ }
      aplicarTema(cfg);
      return cfg;
    }
  } catch (e) { /* sem rede: fica o cache */ }
  return cache;
}

aplicarTema(configLocal());

/* tamanho do texto: normal ou grande (guardado neste aparelho) */
// o ajuste "texto grande" foi retirado: o texto do app sempre usa o tamanho normal
export function lerFonte() { return false; }
export function setFonte(v) {
  try { localStorage.setItem('rj-fonte', v ? 'grande' : 'normal'); } catch (e) { /* ignora */ }
  document.documentElement.dataset.fonte = v ? 'grande' : 'normal';
}
if (typeof document !== 'undefined') document.documentElement.dataset.fonte = lerFonte() ? 'grande' : 'normal';
