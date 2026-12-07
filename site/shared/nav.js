// Utilitários de navegação GPS. Não depende de serviço pago; rota detalhada vem do servidor de rotas.
const R=6371000, rad=x=>x*Math.PI/180;
export function distancia(a,b){const d1=rad(b[0]-a[0]),d2=rad(b[1]-a[1]),q=Math.sin(d1/2)**2+Math.cos(rad(a[0]))*Math.cos(rad(b[0]))*Math.sin(d2/2)**2;return 2*R*Math.asin(Math.sqrt(q));}
export function rumo(a,b){const y=Math.sin(rad(b[1]-a[1]))*Math.cos(rad(b[0])),x=Math.cos(rad(a[0]))*Math.sin(rad(b[0]))-Math.sin(rad(a[0]))*Math.cos(rad(b[0]))*Math.cos(rad(b[1]-a[1]));return (Math.atan2(y,x)*180/Math.PI+360)%360;}
export function prepararRota(pts){if(!Array.isArray(pts)||pts.length<2)return {pontos:[],acumulado:[],total:0};const acumulado=[0];for(let i=1;i<pts.length;i++)acumulado.push(acumulado[i-1]+distancia(pts[i-1],pts[i]));return {pontos:pts.map(p=>[+p[0],+p[1]]),acumulado,total:acumulado.at(-1)};}
export function projetar(ll,r){if(!r?.pontos?.length)return null;let melhor=null;for(let i=1;i<r.pontos.length;i++){const a=r.pontos[i-1],b=r.pontos[i],lat=rad(ll[0]),sx=111320*Math.cos(lat),sy=111320,ax=(a[1]-ll[1])*sx,ay=(a[0]-ll[0])*sy,bx=(b[1]-ll[1])*sx,by=(b[0]-ll[0])*sy,dx=bx-ax,dy=by-ay,t=Math.max(0,Math.min(1,-(ax*dx+ay*dy)/(dx*dx+dy*dy||1))),dist=Math.hypot(ax+t*dx,ay+t*dy);if(!melhor||dist<melhor.dist)melhor={dist,indice:i,fracao:t,coord:[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],percorrido:r.acumulado[i-1]+distancia(a,b)*t};}return melhor;}
export function restante(ll,r){const p=projetar(ll,r);return p?Math.max(0,r.total-p.percorrido):r?.total||0;}
export function minutosAte(metros,velocidadeKmh=25){return Math.max(0,Math.ceil(metros/1000/Math.max(5,velocidadeKmh)*60));}
export const fmtDist=m=>m>=1000?(m/1000).toFixed(1).replace('.',',')+' km':Math.round(m)+' m';
export const fmtMin=m=>m<=1?'1 min':`${Math.round(m)} min`;
