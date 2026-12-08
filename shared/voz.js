import {pref} from './prefs.js';
let voz=null;function escolher(){try{voz=speechSynthesis.getVoices().find(v=>/^pt[-_]BR/i.test(v.lang))||null}catch{voz=null}}
if(typeof window!=='undefined'&&'speechSynthesis'in window){escolher();speechSynthesis.addEventListener?.('voiceschanged',escolher)}
export const temVoz=()=>typeof window!=='undefined'&&'speechSynthesis'in window&&typeof SpeechSynthesisUtterance==='function';
export function falar(texto,{forcar=false}={}){if(!temVoz()||(!forcar&&!pref('voz')))return false;try{const u=new SpeechSynthesisUtterance(String(texto));u.lang='pt-BR';u.rate=1.02;if(voz)u.voice=voz;speechSynthesis.cancel();speechSynthesis.speak(u);return true}catch{return false}}
export function calarVoz(){try{speechSynthesis.cancel()}catch{}}
let trava=null,quer=false;async function pedir(){if(!quer||trava||!navigator.wakeLock)return;try{trava=await navigator.wakeLock.request('screen');trava.addEventListener('release',()=>trava=null)}catch{trava=null}}
export function manterTela(ligar){quer=!!ligar&&pref('manter_tela');if(quer)pedir();else if(trava){trava.release();trava=null}}
if(typeof document!=='undefined')document.addEventListener('visibilitychange',()=>{if(!document.hidden)pedir()});
