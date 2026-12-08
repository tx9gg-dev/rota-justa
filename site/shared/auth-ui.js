// Tela de entrar / criar conta (igual nos dois apps; só muda o texto). Mantém os ids dos campos (#ident, #senha, #nome, #cpf, #tel...).
import { IC } from './icones.js';
import { LOGO } from './ui.js';

const TEXTO = {
  passageiro: { titulo: 'Corrida com preço justo', sub: 'Você vê o valor antes de chamar e paga direto ao motorista.', pontos: [['cadeado', 'Preço fechado antes'], ['carteira', 'Pagamento direto'], ['escudo', 'Código de segurança']] },
  motorista: { titulo: 'Dirija com preço justo', sub: 'Você vê o valor antes de aceitar e recebe direto do passageiro.', pontos: [['cadeado', 'Valor travado'], ['carteira', 'Recebe direto'], ['escudo', 'Passageiro verificado']] },
};

/** Campo de senha com botão de mostrar/ocultar. */
export const campoSenha = (rotulo, autocomplete) => `<label class="field"><span>${rotulo}</span>
  <span class="pw"><input id="senha" type="password" autocomplete="${autocomplete}"><button type="button" class="ver" data-ver aria-label="Mostrar senha" aria-pressed="false">${IC.olho}</button></span></label>`;

export function htmlAuth({ papel = 'passageiro', aba = 'login', formulario = '' }) {
  const t = TEXTO[papel] || TEXTO.passageiro;
  const cad = aba === 'cadastro';
  return `<div class="auth">
    <header class="auth-hero">
      <div class="auth-logo">${LOGO}</div>
      <h1>${t.titulo}</h1>
      <p>${t.sub}</p>
      <ul class="auth-pontos">${t.pontos.map(([i, n]) => `<li>${IC[i]}<span>${n}</span></li>`).join('')}</ul>
    </header>
    <section class="auth-card">
      <div class="tabs" role="tablist"><button role="tab" data-act="aba" data-v="login" class="${cad ? '' : 'on'}" aria-selected="${!cad}">Entrar</button><button role="tab" data-act="aba" data-v="cadastro" class="${cad ? 'on' : ''}" aria-selected="${cad}">Criar conta</button></div>
      ${formulario}
    </section>
  </div>`;
}

// mostrar / ocultar a senha (vale para qualquer tela do app)
if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-ver]');
    if (!b) return;
    const inp = b.parentElement.querySelector('input');
    if (!inp) return;
    const ver = inp.type === 'password';
    inp.type = ver ? 'text' : 'password';
    b.innerHTML = ver ? IC.olhoOff : IC.olho;
    b.setAttribute('aria-pressed', String(ver)); b.setAttribute('aria-label', ver ? 'Ocultar senha' : 'Mostrar senha');
  });
}
