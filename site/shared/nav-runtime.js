import { prepararRota, distancia, projetar, fmtDist, fmtMin, minutosAte } from './nav.js';

const OSRM_LISTA = ['https://router.project-osrm.org/route/v1/driving/', 'https://routing.openstreetmap.de/routed-car/route/v1/driving/'];
const nomeManobra = (m={}) => {
  const tipo=m.type, mod=m.modifier;
  if(tipo==='arrive') return 'Você chegou ao destino';
  if(tipo==='depart') return 'Siga em frente';
  if(tipo==='roundabout'||tipo==='rotary') return `Na rotatória, pegue a ${m.exit||''}ª saída`.replace('  ',' ');
  if(tipo==='turn') return ({left:'Vire à esquerda',right:'Vire à direita',slight_left:'Mantenha à esquerda',slight_right:'Mantenha à direita',sharp_left:'Vire acentuadamente à esquerda',sharp_right:'Vire acentuadamente à direita',uturn:'Faça o retorno',straight:'Siga em frente'}[mod]||'Continue');
  if(tipo==='merge') return 'Entre na via';
  if(tipo==='on ramp') return 'Acesse a alça';
  if(tipo==='off ramp') return 'Saia pela alça';
  if(tipo==='fork') return mod==='left'?'Mantenha à esquerda na bifurcação':mod==='right'?'Mantenha à direita na bifurcação':'Siga pela bifurcação';
  if(tipo==='end of road') return mod==='left'?'Vire à esquerda no fim da via':'Vire à direita no fim da via';
  if(tipo==='new name') return 'Continue pela via';
  return 'Continue em frente';
};
export async function obterRotaDetalhada(origem,destino,{signal}={}){
  const coords=`${origem[1]},${origem[0]};${destino[1]},${destino[0]}`;
  let route=null;
  for(const base of OSRM_LISTA){            // se o primeiro servidor cair, tenta o seguinte
    try{
      const r=await fetch(`${base}${coords}?overview=full&geometries=geojson&steps=true&language=pt-BR`,{signal,headers:{Accept:'application/json'}});
      if(!r.ok) continue;
      const j=await r.json(); route=j.routes?.[0];
      if(route?.geometry?.coordinates?.length) break;
      route=null;
    }catch(e){ if(e&&e.name==='AbortError') throw e; }
  }
  if(!route?.geometry?.coordinates?.length) throw new Error('Serviço de rotas indisponível');
  const pontos=route.geometry.coordinates.map(([lng,lat])=>[lat,lng]);
  const passos=(route.legs||[]).flatMap(l=>l.steps||[]).map((s,i)=>({
    indice:i, instrucao:nomeManobra(s.maneuver), rua:s.name||s.ref||'via',
    distancia:Number(s.distance)||0, duracao:Number(s.duration)||0,
    coord:s.maneuver?.location?[s.maneuver.location[1],s.maneuver.location[0]]:null,
    tipo:s.maneuver?.type, modifier:s.maneuver?.modifier
  })).filter(s=>s.coord);
  if(!passos.length) passos.push({indice:0,instrucao:'Siga pela rota',rua:'',distancia:route.distance,duracao:route.duration,coord:destino,tipo:'arrive'});
  return {pontos,passos,distancia:route.distance,duracao:route.duration,geometria:prepararRota(pontos)};
}
export function passoAtual(pos,rota,anterior=0){
  if(!rota?.passos?.length||!pos)return 0;
  let best=anterior,dist=Infinity;
  const inicio=Math.max(0,anterior-1);
  for(let i=inicio;i<rota.passos.length;i++){
    const d=distancia(pos,rota.passos[i].coord);
    if(d<dist){dist=d;best=i;}
    if(i>anterior+3&&d>dist+150)break;
  }
  if(best<anterior) return anterior;
  const atual=rota.passos[anterior];
  if(atual&&distancia(pos,atual.coord)<30&&anterior<rota.passos.length-1)return anterior+1;
  return best;
}
export function resumoRota(rota,indice,pos){
  const p=rota?.passos?.[Math.min(indice||0,(rota?.passos?.length||1)-1)];
  if(!p)return {instrucao:'Siga pela rota',rua:'',distancia:'',tempo:''};
  const ate=pos?distancia(pos,p.coord):p.distancia;
  const proj=pos&&rota.geometria?projetar(pos,rota.geometria):null;
  const restante=proj?Math.max(0,rota.geometria.total-proj.percorrido):rota.distancia;
  const tempo=rota.distancia>0?(rota.duracao*(restante/rota.distancia)):p.duracao;
  return {instrucao:p.instrucao,rua:p.rua,distancia:fmtDist(ate),tempo:fmtMin(minutosAte(restante,Math.max(8,rota.distancia/Math.max(1,rota.duracao)*3.6)))};
}
