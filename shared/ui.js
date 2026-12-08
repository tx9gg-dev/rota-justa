export const $ = (s, r = document) => r.querySelector(s);

export const esc = (s) =>
  String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const brl = (n) =>
  'R$ ' + Number(n).toLocaleString('pt-BR', { minimumFractionDigits: Number.isInteger(+n) ? 0 : 2, maximumFractionDigits: 2 });

export const fmtData = (t) =>
  new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export const km1 = (n) => String(n).replace('.', ',');

export function toast(msg, ms = 4000) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.className = 'show';
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (el.className = ''), ms);
}

export function avatar(p, sz = 46) {
  const url = p && p.foto_url;
  const ini = ((p && p.nome) || '?').trim().charAt(0).toUpperCase() || '?';
  const bg = url ? `background-image:url('${esc(url)}');color:transparent` : '';
  return `<div class="av" style="width:${sz}px;height:${sz}px;font-size:${Math.round(sz * 0.42)}px;${bg}">${esc(ini)}</div>`;
}

/** Delegação de cliques: qualquer elemento com data-act chama handler(act, dataset, el). */
export function ouvir(root, handler) {
  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act]');
    if (t && root.contains(t)) handler(t.dataset.act, t.dataset, t, e);
  });
}

/** Reduz uma foto para um quadrado de 400px (JPEG) antes de enviar. */
export function reduzirFoto(file, lado = 400) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = c.height = lado;
      const s = Math.min(img.width, img.height);
      c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, lado, lado);
      URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('foto'))), 'image/jpeg', 0.85);
    };
    img.onerror = () => reject(new Error('Não consegui ler a imagem'));
    img.src = url;
  });
}

export const LOGO = `<svg width="60" height="60" viewBox="0 0 512 512" aria-hidden="true"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:var(--teal2)"/><stop offset="1" style="stop-color:var(--teal)"/></linearGradient><linearGradient id="lp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--coral2)"/><stop offset="1" style="stop-color:var(--coral)"/></linearGradient><clipPath id="lc"><rect width="512" height="512" rx="118"/></clipPath></defs><rect width="512" height="512" rx="118" fill="url(#lg)"/><g clip-path="url(#lc)"><circle cx="420" cy="92" r="150" fill="#fff" opacity=".08"/></g><path d="M112 432C112 376 236 392 262 338 282 296 330 322 366 322" fill="none" stroke="#fff" stroke-width="62" stroke-linecap="round" stroke-linejoin="round"/><path d="M112 432C112 376 236 392 262 338 282 296 330 322 366 322" fill="none" style="stroke:var(--teal)" stroke-width="7" stroke-linecap="round" stroke-dasharray="2 30"/><path d="M372 56c-56 0-98 42-98 98 0 76 98 166 98 166s98-90 98-166c0-56-42-98-98-98z" fill="url(#lp)" stroke="#fff" stroke-width="12" stroke-linejoin="round"/><circle cx="372" cy="154" r="38" fill="#fff"/><path d="M354 154l13 13 25-27" fill="none" style="stroke:var(--coral)" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

/** Traduz erros do login e cadastro do Supabase para uma frase que a pessoa entende. */
export function msgAuth(e, fase = 'cadastro') {
  const m = String((e && (e.message || e.msg)) || '').toLowerCase();
  const c = e && (e.code || e.error_code);
  console.error('Erro de autenticação:', e);
  if (/already|registered|exists/.test(m) || c === 'user_already_exists') return 'Este e-mail já tem conta. Toque em Entrar, ou em "Esqueci minha senha".';
  if (/database error|saving new user/.test(m)) return 'O banco recusou o cadastro (CPF já usado ou configuração do banco). Código: ' + (c || 'database');
  if (/rate limit|too many|over_.*limit/.test(m) || c === 'over_email_send_rate_limit' || c === 'over_request_rate_limit') return 'Muitas tentativas. Espere alguns minutos e tente de novo.';
  if (/password/.test(m) && fase === 'cadastro') return 'A senha foi recusada. Use pelo menos 8 caracteres, com letras e números.';
  if (/email.*not.*confirmed|not confirmed/.test(m)) return 'Falta confirmar o e-mail. Abra o link que enviamos para a sua caixa de entrada.';
  if (/invalid login|invalid_credentials/.test(m) || c === 'invalid_credentials') return 'CPF/e-mail ou senha incorretos.';
  if (/failed to fetch|network/.test(m)) return 'Sem conexão com o servidor. Confira a internet.';
  return 'Não foi possível ' + (fase === 'cadastro' ? 'criar a conta' : 'entrar') + ': ' + ((e && e.message) || 'erro desconhecido');
}
