import { sb, configured } from '../shared/supabase.js';
import { $, esc, LOGO } from '../shared/ui.js';
import { carregarConfig } from '../shared/tema.js';

const app = $('#app');
async function iniciar() {
  const cfg = configured ? await carregarConfig(sb) : {};
  const fone = String(cfg.whatsapp || '').replace(/\D/g, '');
  const nome = cfg.nome || 'Rush Corridas';
  const link = fone ? `https://wa.me/${fone.length <= 11 ? '55' + fone : fone}?text=${encodeURIComponent('Olá! Esqueci minha senha do ' + nome + '. Meu nome e CPF: ')}` : '';
  app.innerHTML = `<div style="text-align:center;margin-bottom:14px">${LOGO}<h1 style="color:var(--teal);margin:8px 0 2px;font-size:24px">Esqueci minha senha</h1>
    <p class="hint">Por segurança, quem redefine é a nossa equipe. Chame no WhatsApp, diga seu nome e CPF, e a gente cria uma senha nova na hora.</p></div>
    <div class="card" style="padding:18px">
      ${link ? `<a class="btn teal" style="text-align:center;text-decoration:none" href="${esc(link)}" target="_blank" rel="noopener">Chamar no WhatsApp</a>` : '<div class="note">O contato de suporte ainda não foi cadastrado. Fale com a empresa pelo canal que você já conhece.</div>'}
      <a class="ghostbtn" href="../">Voltar</a>
    </div>`;
}
iniciar();
