// Preferências locais deste dispositivo; não armazena dados pessoais no servidor.
const CHAVE='rj-prefs';
export const PADRAO={pagamento:'pix',voz:true,nav_auto:true,manter_tela:true,vibrar:true,som:true};
export function lerPrefs(){try{return {...PADRAO,...JSON.parse(localStorage.getItem(CHAVE)||'{}')}}catch{return {...PADRAO}}}
export function salvarPref(chave,valor){if(!Object.hasOwn(PADRAO,chave))return lerPrefs();const p={...lerPrefs(),[chave]:valor};try{localStorage.setItem(CHAVE,JSON.stringify(p))}catch{}return p;}
export const pref=k=>lerPrefs()[k];
