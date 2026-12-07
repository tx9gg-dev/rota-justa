import assert from 'node:assert/strict';
import { obterRotaDetalhada, passoAtual, resumoRota } from '../site/shared/nav-runtime.js';
const original=globalThis.fetch;
globalThis.fetch=async (url)=>({ok:true,json:async()=>({routes:[{distance:1250,duration:240,geometry:{coordinates:[[-51.6458,-23.6],[-51.644,-23.599],[-51.642,-23.598]]},legs:[{steps:[
 {distance:400,duration:80,name:'Rua Paraná',maneuver:{type:'depart',location:[-51.6458,-23.6]}},
 {distance:500,duration:100,name:'Avenida Brasil',maneuver:{type:'turn',modifier:'right',location:[-51.644,-23.599]}},
 {distance:350,duration:60,name:'',maneuver:{type:'arrive',location:[-51.642,-23.598]}}
]}]}]})});
try{
 const r=await obterRotaDetalhada([-23.6,-51.6458],[-23.598,-51.642]);
 assert.equal(r.passos.length,3);
 assert.equal(r.passos[1].instrucao,'Vire à direita');
 assert.equal(r.pontos.length,3);
 assert.equal(passoAtual([-23.599,-51.644],r,0),1);
 assert.equal(resumoRota(r,1).rua,'Avenida Brasil');
 console.log('OK: rota OSRM, instruções, avanço de etapas e resumo');
}finally{globalThis.fetch=original;}
