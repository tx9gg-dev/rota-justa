// Avisos no celular (Web Push): ativar, desativar e saber o estado deste aparelho.
import { VAPID_PUBLIC } from './config.js';

const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
const instalado = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
const lembrar = (v) => { try { localStorage.setItem('rj-push', v ? '1' : '0'); } catch (e) { /* ignora */ } };
const lembrado = () => { try { return localStorage.getItem('rj-push') === '1'; } catch (e) { return false; } };

/** 'sem-config' | 'ios-instalar' | 'nao-suporta' | 'negado' | 'inativo' | 'ativo' */
export function estadoPush() {
  if (!VAPID_PUBLIC) return 'sem-config';
  const ok = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (!ok) return ios && !instalado() ? 'ios-instalar' : 'nao-suporta';
  if (Notification.permission === 'denied') return 'negado';
  return lembrado() && Notification.permission === 'granted' ? 'ativo' : 'inativo';
}

const chave = (b64) => {
  const p = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + p).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
};

/** Pede permissão (só funciona depois de um toque do usuário), inscreve este aparelho e salva no banco. */
export async function ativarPush(sb, silencioso = false) {
  const e = estadoPush();
  if (e !== 'inativo' && e !== 'ativo') return e;
  try {
    const reg = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    if (Notification.permission !== 'granted') {
      if (silencioso) return 'inativo';
      const r = await Notification.requestPermission();
      if (r !== 'granted') return r === 'denied' ? 'negado' : 'inativo';
    }
    const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave(VAPID_PUBLIC) }));
    const j = sub.toJSON();
    const { error } = await sb.rpc('salvar_push', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
    if (error) throw error;
    lembrar(true);
    return 'ativo';
  } catch (err) {
    console.warn('push', err);
    return 'erro';
  }
}

/** Teste completo: o aparelho toca o som e o servidor manda um aviso de verdade. Devolve um texto simples para mostrar. */
export async function testarAviso(sb) {
  const e = estadoPush();
  if (e !== 'ativo') return e === 'inativo' ? 'Ative os avisos primeiro (botão ao lado) e teste de novo.' : (textoPush[e] || textoPush.erro);
  const { data, error } = await sb.rpc('testar_aviso');
  if (error) return /testar_aviso/.test(error.message || '') ? 'Falta rodar o v13.sql no Supabase.' : 'Não consegui testar agora.';
  return {
    enviado: 'Aviso de teste enviado. Deve chegar em alguns segundos. Se não chegar, a função "enviar-push" do Supabase não está funcionando (veja docs/PUSH.md).',
    'servidor-nao-configurado': 'Os avisos ainda não foram ligados no servidor. O administrador precisa seguir o passo a passo em docs/PUSH.md.',
    'sem-aparelho': 'Este aparelho não está inscrito. Desligue e ligue os avisos de novo.',
    'sem-pg-net': 'Falta ativar a extensão pg_net no Supabase (docs/PUSH.md).',
    'muito-rapido': 'Espere uns segundos e teste de novo.',
  }[data] || 'Não consegui testar agora.';
}

export async function desativarPush(sb) {
  lembrar(false);
  try {
    const reg = await navigator.serviceWorker.getRegistration('/sw.js');
    const sub = reg && (await reg.pushManager.getSubscription());
    if (sub) { const url = sub.endpoint; await sub.unsubscribe(); await sb.from('push_subs').delete().eq('endpoint', url); }
  } catch (e) { /* ignora */ }
  return estadoPush();
}

export const textoPush = {
  'sem-config': 'Ainda não configurado pelo administrador.',
  'ios-instalar': 'No iPhone: toque em Compartilhar › Adicionar à Tela de Início e abra o app por lá.',
  'nao-suporta': 'Este navegador não recebe avisos. Tente o Chrome ou instale o app.',
  negado: 'Bloqueado no aparelho. Libere nas configurações do navegador.',
  inativo: 'Receba aviso quando o motorista aceitar, chegar ou mandar mensagem.',
  ativo: 'Ativado neste aparelho.',
  erro: 'Não deu certo agora. Tente de novo.',
};
