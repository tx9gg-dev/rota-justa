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

export const LOGO = `<svg width="56" height="56" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="18" fill="#0B5F63"/><path d="M15 50 C 15 38, 30 42, 32 32 S 40 26, 46 28" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/><circle cx="15" cy="50" r="4" fill="#DFF1EC"/><path d="M46 8c-6 0-10 4.4-10 10 0 7.5 10 17 10 17s10-9.5 10-17c0-5.6-4-10-10-10z" fill="#FF6B57"/><circle cx="46" cy="18" r="3.5" fill="#fff"/></svg>`;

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
