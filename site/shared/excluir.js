// Excluir a própria conta (exigência da Google Play e da LGPD). O banco faz o trabalho em excluir_minha_conta() (supabase/v10.sql).
import { ic } from './icones.js';

export function htmlExcluir() {
  return `<button class="back" data-act="excluir-voltar">‹ Voltar</button>
  <h2>Excluir minha conta</h2>
  <div class="note">${ic('alerta')}<span>Essa ação <b>não pode ser desfeita</b>.</span></div>
  <p class="hint">Vamos apagar seu CPF, celular, e-mail, foto, contato de emergência, endereços favoritos e documentos. Seu nome some das corridas antigas, que ficam guardadas sem identificação por motivos legais e de segurança. Você não conseguirá mais entrar com esta conta.</p>
  <label class="field"><span>Para confirmar, digite EXCLUIR</span><input id="exTxt" autocomplete="off" autocapitalize="characters" placeholder="EXCLUIR"></label>
  <button class="btn" style="background:#C2412D;box-shadow:none" data-act="excluir-ok">Excluir minha conta para sempre</button>
  <button class="ghostbtn" data-act="excluir-voltar">Cancelar</button>`;
}

/** Devolve null se deu certo, ou o texto do erro. */
export async function excluirConta(sb, campo) {
  if (!campo || String(campo.value).trim().toUpperCase() !== 'EXCLUIR') return 'Digite EXCLUIR para confirmar.';
  const { error } = await sb.rpc('excluir_minha_conta');
  if (!error) return null;
  return error.message.includes('excluir_minha_conta') ? 'Falta rodar o v10.sql no Supabase.' : error.message;
}
