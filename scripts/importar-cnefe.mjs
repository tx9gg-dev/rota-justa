#!/usr/bin/env node
// Prepara os endereços do IBGE (CNEFE, Censo 2022) para o Rota Justa.
// Lê o CSV grande do estado e escreve um CSV pequeno, só com as ruas COM NÚMERO perto da cidade que você escolher.
//
// Uso (uma vez por cidade):
//   node scripts/importar-cnefe.mjs --entrada 41_PR.csv --cidade "Jandaia do Sul" --perto -23.6000,-51.6458 --raio 12 --saida enderecos-jandaia.csv
//
// Depois: Supabase > Table Editor > enderecos_base > Insert > Import data from CSV (envie cada CSV gerado).
// Detalhes em docs/ENDERECOS.md. Opções: --raio (km, padrão 10), --latin1 (se os acentos saírem quebrados), --bairros-do-ibge.
import { createReadStream, createWriteStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';

export const semAcento = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const MIUDAS = new Set(['da', 'das', 'de', 'do', 'dos', 'e']);
const SIGLAS = new Set(['ii', 'iii', 'iv', 'vi', 'vii', 'viii', 'ix', 'xi', 'xii', 'xiii', 'xiv', 'xv', 'xvi', 'xvii', 'xviii', 'xix', 'xx', 'xxi', 'xxii', 'xxiii', 'xxiv', 'xxv']);
export function bonito(t) {
  return String(t || '').toLowerCase().replace(/\s+/g, ' ').trim().split(' ').map((w, i) => {
    if (i > 0 && MIUDAS.has(w)) return w;
    if (SIGLAS.has(w)) return w.toUpperCase();
    return w.charAt(0).toUpperCase() + w.slice(1);
  }).join(' ');
}
export function hav(a, b, c, d) {
  const r = (x) => (x * Math.PI) / 180;
  const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
export function partes(linha, sep) {
  const out = []; let cur = ''; let asp = false;
  for (let i = 0; i < linha.length; i++) {
    const ch = linha[i];
    if (asp) { if (ch === '"') { if (linha[i + 1] === '"') { cur += '"'; i++; } else asp = false; } else cur += ch; }
    else if (ch === '"') asp = true;
    else if (ch === sep) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}
const num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : NaN; };
const csv = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';

/** Converte uma linha do CNEFE (já separada por colunas) em endereço, ou null se não servir. */
export function linhaParaEndereco(c, ix, { lat0, lng0, raio, cidade }) {
  const numero = parseInt(String(c[ix.numero] || '').trim(), 10);
  if (!Number.isInteger(numero) || numero < 1 || numero > 99999) return null;      // sem número ou S/N
  const lat = num(c[ix.lat]); const lng = num(c[ix.lng]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (hav(lat0, lng0, lat, lng) > raio) return null;
  const nomeVia = ix.via.map((i) => String(c[i] || '').trim()).filter(Boolean).join(' ');
  if (semAcento(nomeVia).length < 3) return null;
  const rua = bonito(nomeVia);
  const bairro = ix.bairro >= 0 ? bonito(c[ix.bairro]) : '';
  return { cidade, bairro, rua, rua_norm: semAcento(rua), numero, lat: +lat.toFixed(6), lng: +lng.toFixed(6) };
}

const CANDIDATAS = {
  numero: ['NUM_ENDERECO'],
  lat: ['LATITUDE', 'NV_GEO_COORD_LAT'],
  lng: ['LONGITUDE', 'NV_GEO_COORD_LON'],
  bairro: ['DSC_LOCALIDADE', 'NOM_LOCALIDADE'],
  via: [['NOM_TIPO_SEGLOGR', 'NOM_TITULO_SEGLOGR', 'NOM_SEGLOGR'], ['NOM_TIPO_LOGR', 'NOM_TITULO_LOGR', 'NOM_LOGR']],
};
export function acharColunas(cab) {
  const idx = (n) => cab.indexOf(n);
  const um = (lista) => { for (const n of lista) if (idx(n) >= 0) return idx(n); return -1; };
  let via = [];
  for (const g of CANDIDATAS.via) { if (idx(g[g.length - 1]) >= 0) { via = g.map(idx).filter((i) => i >= 0); break; } }
  return { numero: um(CANDIDATAS.numero), lat: um(CANDIDATAS.lat), lng: um(CANDIDATAS.lng), bairro: um(CANDIDATAS.bairro), via };
}

async function main() {
  const a = process.argv.slice(2);
  const arg = (n, d) => { const i = a.indexOf('--' + n); return i >= 0 ? a[i + 1] : d; };
  const entrada = arg('entrada'); const saida = arg('saida', 'enderecos.csv'); const cidade = arg('cidade');
  const perto = (arg('perto') || '').split(',').map(Number);
  const raio = Number(arg('raio', 10));
  if (!entrada || !cidade || perto.length !== 2 || perto.some((n) => !Number.isFinite(n))) {
    console.error('Uso: node scripts/importar-cnefe.mjs --entrada ARQUIVO.csv --cidade "Nome da cidade" --perto LAT,LNG [--raio 10] [--saida enderecos.csv] [--latin1]');
    process.exit(1);
  }
  const rl = createInterface({ input: createReadStream(entrada, { encoding: a.includes('--latin1') ? 'latin1' : 'utf8' }), crlfDelay: Infinity });
  const out = createWriteStream(saida, { encoding: 'utf8' });
  out.write('cidade,bairro,rua,rua_norm,numero,lat,lng\n');
  let ix = null; let sep = ';'; let lidas = 0; let gravadas = 0; const vistos = new Set();
  for await (const linha of rl) {
    if (!linha.trim()) continue;
    if (!ix) {
      sep = (linha.match(/;/g) || []).length >= (linha.match(/,/g) || []).length ? ';' : ',';
      const cab = partes(linha.replace(/^﻿/, ''), sep).map((h) => h.trim().toUpperCase());
      ix = acharColunas(cab);
      if (ix.numero < 0 || ix.lat < 0 || ix.lng < 0 || !ix.via.length) {
        console.error('Não achei as colunas esperadas (número, latitude, longitude, nome da rua). Colunas do arquivo:\n' + cab.join(' | '));
        process.exit(2);
      }
      continue;
    }
    lidas++;
    const e = linhaParaEndereco(partes(linha, sep), ix, { lat0: perto[0], lng0: perto[1], raio, cidade });
    if (!e) continue;
    const chave = e.rua_norm + '|' + e.numero + '|' + e.lat + '|' + e.lng;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    out.write([csv(e.cidade), csv(e.bairro), csv(e.rua), csv(e.rua_norm), e.numero, e.lat, e.lng].join(',') + '\n');
    gravadas++;
  }
  await new Promise((r) => out.end(r));
  console.log(`Pronto: ${gravadas} endereços com número em ${saida} (${lidas} linhas lidas).`);
  if (!gravadas) console.log('Nenhum endereço perto desse ponto: confira --perto (latitude,longitude) e --raio.');
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main();
