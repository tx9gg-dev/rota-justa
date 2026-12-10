#!/usr/bin/env node
// (Opcional) Versão de terminal do importador. O jeito mais fácil é a aba "Endereços" do painel admin.
// Uso: node scripts/importar-cnefe.mjs --entrada ARQUIVO.csv --cidade "Jandaia do Sul" --perto -23.6000,-51.6458 --raio 10 --saida jandaia.csv
// Depois: Supabase > Table Editor > enderecos_base > Insert > Import data from CSV.
import { createWriteStream, openAsBlob } from 'node:fs';
import { basename } from 'node:path';
import { lerEnderecos } from '../site/shared/cnefe.js';

const a = process.argv.slice(2);
const arg = (n, d) => { const i = a.indexOf('--' + n); return i >= 0 ? a[i + 1] : d; };
const entrada = arg('entrada'); const saida = arg('saida', 'enderecos.csv'); const cidade = arg('cidade');
const perto = (arg('perto') || '').split(',').map(Number);
if (!entrada || !cidade || perto.length !== 2 || perto.some((n) => !Number.isFinite(n))) {
  console.error('Uso: node scripts/importar-cnefe.mjs --entrada ARQUIVO.csv --cidade "Nome da cidade" --perto LAT,LNG [--raio 10] [--saida enderecos.csv] [--latin1]');
  process.exit(1);
}
const arquivo = Object.assign(await openAsBlob(entrada), { name: basename(entrada) });
let r;
try {
  r = await lerEnderecos(arquivo, { cidade, lat0: perto[0], lng0: perto[1], raio: Number(arg('raio', 10)), latin1: a.includes('--latin1') });
} catch (e) {
  if (e.colunas) { console.error('Não achei as colunas esperadas (número, latitude, longitude, nome da rua). Colunas do arquivo:\n' + e.colunas.join(' | ')); process.exit(2); }
  throw e;
}
const csv = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
const out = createWriteStream(saida, { encoding: 'utf8' });
out.write('cidade,bairro,rua,rua_norm,numero,lat,lng\n');
for (const e of r.enderecos) out.write([csv(e.cidade), csv(e.bairro), csv(e.rua), csv(e.rua_norm), e.numero, e.lat, e.lng].join(',') + '\n');
await new Promise((ok) => out.end(ok));
console.log(`Pronto: ${r.enderecos.length} endereços com número em ${saida} (${r.lidas} linhas lidas).`);
if (!r.enderecos.length) console.log('Nenhum endereço perto desse ponto: confira --perto (latitude,longitude) e --raio.');
