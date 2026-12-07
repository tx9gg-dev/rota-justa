import assert from 'node:assert/strict';
import {prepararRota,projetar,restante,minutosAte,rumo} from '../site/shared/nav.js';
const A=[-23.6,-51.65],B=[-23.6,-51.645],C=[-23.595,-51.645];
const r=prepararRota([A,B,C]);assert.ok(r.total>1000&&r.total<1100);
const ponto=[-23.5975,-51.645];const p=projetar(ponto,r);assert.ok(p&&p.dist<2);assert.ok(restante(ponto,r)>250&&restante(ponto,r)<300);
assert.ok(Math.abs(rumo(B,[-23.6,-51.644])-90)<1);assert.equal(minutosAte(1000,60),1);
console.log('OK: navegação GPS, projeção e distância restante');
