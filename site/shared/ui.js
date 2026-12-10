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

/**
 * Caixa de confirmação do próprio app (no lugar da janelinha do navegador).
 * confirmar('Cancelar a corrida?', 'texto opcional', { ok: 'Cancelar corrida', cancelar: 'Voltar', perigo: true }) -> true/false
 * pedirTexto('Nova senha', { rotulo, tipo, ok }) -> texto digitado ou null
 */
function caixa({ titulo, texto = '', ok = 'OK', cancelar = 'Voltar', perigo = false, campo = null }) {
  return new Promise((resolve) => {
    const antes = document.activeElement;
    const fundo = document.createElement('div');
    fundo.className = 'dlg-fundo';
    fundo.innerHTML = `<div class="dlg" role="dialog" aria-modal="true" aria-label="${esc(titulo)}">
      <h3>${esc(titulo)}</h3>${texto ? `<p>${esc(texto)}</p>` : ''}
      ${campo ? `<label class="field"><span>${esc(campo.rotulo || '')}</span><input id="dlgCampo" type="${campo.tipo || 'text'}" autocomplete="off" ${campo.min ? `minlength="${+campo.min}"` : ''}></label>` : ''}
      <div class="dlg-bt"><button type="button" class="dlg-n">${esc(cancelar)}</button><button type="button" class="dlg-s ${perigo ? 'perigo' : ''}">${esc(ok)}</button></div></div>`;
    document.body.appendChild(fundo);
    requestAnimationFrame(() => fundo.classList.add('on'));
    const campoEl = fundo.querySelector('#dlgCampo');
    const fechar = (v) => {
      document.removeEventListener('keydown', tecla, true);
      fundo.classList.remove('on');
      setTimeout(() => fundo.remove(), 180);
      try { if (antes && antes.focus) antes.focus(); } catch (e) { /* ignora */ }
      resolve(v);
    };
    const confirma = () => {
      if (!campoEl) return fechar(true);
      const v = campoEl.value.trim();
      if (!v || (campo.min && v.length < campo.min)) { campoEl.classList.add('erro'); campoEl.focus(); return; }
      fechar(v);
    };
    const tecla = (e) => { if (e.key === 'Escape') { e.preventDefault(); fechar(campoEl ? null : false); } else if (e.key === 'Enter' && campoEl) { e.preventDefault(); confirma(); } };
    document.addEventListener('keydown', tecla, true);
    fundo.addEventListener('pointerdown', (e) => { if (e.target === fundo) fechar(campoEl ? null : false); });
    fundo.querySelector('.dlg-n').addEventListener('click', () => fechar(campoEl ? null : false));
    fundo.querySelector('.dlg-s').addEventListener('click', confirma);
    (campoEl || fundo.querySelector('.dlg-s')).focus();
  });
}
export const confirmar = (titulo, texto = '', opc = {}) => caixa({ titulo, texto, ...opc });
export const pedirTexto = (titulo, { rotulo = '', tipo = 'text', min = 0, ok = 'Salvar', texto = '', cancelar = 'Voltar' } = {}) => caixa({ titulo, texto, ok, cancelar, campo: { rotulo, tipo, min } });

/** Marca grande (logo + nome em destaque) para as telas de entrada. `sub` é a palavra pequena abaixo de RUSH. */
export const marcaGrande = (sub = 'CORRIDAS') => `<div class="marca-g">${LOGO.replace('width="60" height="60"', 'width="104" height="104"')}<b>RUSH</b><span>${sub}</span></div>`;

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

export const LOGO = `<svg width="60" height="60" viewBox="0 0 512 512" aria-hidden="true"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:var(--teal2)"/><stop offset="1" style="stop-color:var(--teal)"/></linearGradient><clipPath id="lc"><rect width="512" height="512" rx="118"/></clipPath></defs><rect width="512" height="512" rx="118" fill="url(#lg)"/><g clip-path="url(#lc)"><circle cx="430" cy="82" r="160" fill="#fff" opacity=".08"/></g><g transform="translate(50 0)"><g transform="translate(262 256) skewX(-11) translate(-262 -256)"><path d="M196 388V124H292a78 78 0 0 1 0 156H196" fill="none" stroke="#fff" stroke-width="58" stroke-linecap="round" stroke-linejoin="round"/><path d="M286 282L362 388" fill="none" stroke="#fff" stroke-width="58" stroke-linecap="round"/></g><g fill="none" style="stroke:var(--coral)" stroke-width="22" stroke-linecap="round"><path d="M62 170H132"/><path d="M40 252H112"/><path d="M62 334H132"/></g><circle cx="296" cy="202" r="24" style="fill:var(--coral)"/><circle cx="296" cy="202" r="9" fill="#fff"/></g></svg>`;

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
  return msgAmigavel(e, 'Não foi possível ' + (fase === 'cadastro' ? 'criar a conta' : 'entrar') + ' agora. Tente de novo.');
}

/**
 * Transforma qualquer erro (rede, sessão, banco) numa frase curta e simples. Frases que o próprio banco escreve para a pessoa
 * ("Você já tem uma corrida em andamento") passam como estão; texto técnico nunca aparece na tela.
 */
export function msgAmigavel(e, padrao = 'Algo deu errado. Tente de novo.') {
  const m = String((e && (e.message || e.msg || e.error_description)) || (typeof e === 'string' ? e : '')).trim();
  const c = String((e && (e.code || e.error_code || e.status)) || '');
  if (m) { try { console.warn('[erro]', m, c); } catch (x) { /* ignora */ } }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'Sem internet agora. Confira a conexão e tente de novo.';
  if (/failed to fetch|networkerror|load failed|network request|fetch failed|err_internet|offline/i.test(m)) return 'Sem conexão agora. Confira a internet e tente de novo.';
  if (/jwt|token.*(expired|invalid)|not authenticated|session.*(missing|expired)|refresh_token/i.test(m) || c === '401') return 'Sua sessão acabou. Entre de novo para continuar.';
  if (/timeout|timed out|aborted|statement timeout/i.test(m) || c === '57014' || c === '504') return 'Demorou mais que o normal. Tente de novo.';
  if (/permission denied|row-level security|violates row|policy|insufficient/i.test(m) || c === '42501' || c === '403') return 'Isso não está disponível para você agora.';
  if (/duplicate key|already exists|unique/i.test(m) || c === '23505') return 'Esse dado já está cadastrado.';
  if (/does not exist|schema cache|pgrst|could not find|undefined function|syntax error|violates|constraint|column|relation|function public\./i.test(m) || /^5\d\d$/.test(c)) return 'O app está se atualizando. Tente de novo em instantes.';
  // frase escrita em português para a pessoa (começa com maiúscula, tem espaços, sem cara de código)
  if (m && m.length <= 160 && /^[A-ZÁÀÂÃÉÊÍÓÔÕÚÇ]/.test(m) && /\s/.test(m) && !/[{}<>_]|::|\bat\b.*\(|error:/i.test(m)) return m;
  return padrao;
}
