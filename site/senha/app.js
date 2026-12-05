import { sb, configured } from '../shared/supabase.js';
import { $, esc, LOGO } from '../shared/ui.js';

const app = $('#app');
const cab = (t, p) => `<div style="text-align:center;margin-bottom:14px">${LOGO}<h1 style="color:var(--teal);margin:8px 0 2px;font-size:24px">${t}</h1><p class="hint">${p}</p></div>`;
const voltar = '<a class="ghostbtn" href="../">Voltar ao início</a>';

function pedir(msg = '', ok = false) {
  app.innerHTML = cab('Esqueci minha senha', 'Digite o e-mail da sua conta. Enviamos um link para criar uma senha nova.') +
    `<form class="card" id="f" novalidate>
      ${msg ? `<div class="${ok ? 'note' : 'err'}">${esc(msg)}</div>` : ''}
      <label class="field"><span>E-mail</span><input id="em" type="email" autocomplete="email" autocapitalize="none"></label>
      <button class="btn teal" type="submit">Enviar link</button>${voltar}</form>`;
  $('#f').onsubmit = async (e) => {
    e.preventDefault();
    const email = $('#em').value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return pedir('E-mail inválido.');
    e.target.querySelector('button').disabled = true;
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    if (error) return pedir('Não foi possível enviar agora. Tente de novo em alguns minutos.');
    pedir('Se esse e-mail tiver conta, o link chega em instantes. Olhe também o spam.', true);
  };
}

function nova(msg = '') {
  app.innerHTML = cab('Senha nova', 'Escolha uma senha com pelo menos 8 caracteres.') +
    `<form class="card" id="f" novalidate>
      ${msg ? `<div class="err">${esc(msg)}</div>` : ''}
      <label class="field"><span>Senha nova</span><input id="s1" type="password" autocomplete="new-password"></label>
      <label class="field"><span>Repita a senha</span><input id="s2" type="password" autocomplete="new-password"></label>
      <button class="btn teal" type="submit">Salvar senha</button></form>`;
  $('#f').onsubmit = async (e) => {
    e.preventDefault();
    const a = $('#s1').value;
    if (a.length < 8) return nova('A senha precisa ter pelo menos 8 caracteres.');
    if (a !== $('#s2').value) return nova('As duas senhas não são iguais.');
    const { error } = await sb.auth.updateUser({ password: a });
    if (error) return nova('Não foi possível salvar. Peça um link novo e tente de novo.');
    await sb.auth.signOut();
    app.innerHTML = cab('Senha alterada', 'Pronto! Agora entre com a senha nova.') +
      '<div class="card"><a class="btn teal" href="../passageiro/">Entrar como passageiro</a><a class="btn teal" href="../motorista/">Entrar como motorista</a></div>';
  };
}

if (!configured || !sb) app.innerHTML = '<div class="err">O app ainda não está ligado ao Supabase.</div>';
else {
  const veioDoLink = /type=recovery|access_token|code=/.test(location.hash + location.search);
  let mostrou = false;
  sb.auth.onAuthStateChange((ev) => { if (ev === 'PASSWORD_RECOVERY') { mostrou = true; nova(); } });
  if (veioDoLink) setTimeout(() => { if (!mostrou) pedir('O link venceu ou já foi usado. Peça um novo.'); }, 2500);
  else pedir();
}
