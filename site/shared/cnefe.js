// Leitura dos endereços do IBGE (CNEFE, Censo 2022): usado pelo painel admin (no navegador) e pelo script de terminal.
// Sem dependências: só funções puras + leitura de ZIP/CSV com as APIs do navegador (também existem no Node 20+).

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


/** Lê um arquivo .zip ou .csv e devolve as linhas de texto, uma a uma (sem carregar tudo na memória). */
export async function* linhasDoArquivo(arquivo, { latin1 = false } = {}) {
  let blob = arquivo;
  if (/\.zip$/i.test(arquivo.name || '')) blob = await extrairCsvDoZip(arquivo);
  const dec = new TextDecoder(latin1 ? 'latin1' : 'utf-8');
  const leitor = blob.stream().getReader();
  let resto = '';
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    resto += dec.decode(value, { stream: true });
    let i;
    let ini = 0;
    while ((i = resto.indexOf('\n', ini)) >= 0) { yield resto.slice(ini, i).replace(/\r$/, ''); ini = i + 1; }
    resto = resto.slice(ini);
  }
  resto += dec.decode();
  if (resto) yield resto.replace(/\r$/, '');
}

/** Abre um ZIP (sem biblioteca) e devolve o primeiro .csv/.txt de dentro como Blob. */
export async function extrairCsvDoZip(zip) {
  const fim = await zip.slice(Math.max(0, zip.size - 65557)).arrayBuffer();
  const v = new DataView(fim);
  let e = -1;
  for (let i = fim.byteLength - 22; i >= 0; i--) if (v.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('Esse arquivo não parece ser um ZIP válido.');
  const total = v.getUint16(e + 10, true);
  const cdTam = v.getUint32(e + 12, true);
  const cdIni = v.getUint32(e + 16, true);
  const cd = new DataView(await zip.slice(cdIni, cdIni + cdTam).arrayBuffer());
  let p = 0;
  for (let n = 0; n < total; n++) {
    if (cd.getUint32(p, true) !== 0x02014b50) break;
    const metodo = cd.getUint16(p + 10, true);
    const tamZip = cd.getUint32(p + 20, true);
    const lnome = cd.getUint16(p + 28, true), lextra = cd.getUint16(p + 30, true), lcom = cd.getUint16(p + 32, true);
    const offLocal = cd.getUint32(p + 42, true);
    const nome = new TextDecoder().decode(new Uint8Array(cd.buffer, p + 46, lnome));
    p += 46 + lnome + lextra + lcom;
    if (!/\.(csv|txt)$/i.test(nome) || nome.startsWith('__MACOSX')) continue;
    const loc = new DataView(await zip.slice(offLocal, offLocal + 30).arrayBuffer());
    const dados = zip.slice(offLocal + 30 + loc.getUint16(26, true) + loc.getUint16(28, true), offLocal + 30 + loc.getUint16(26, true) + loc.getUint16(28, true) + tamZip);
    if (metodo === 0) return dados;
    if (metodo === 8) return new Response(dados.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
    throw new Error('Esse ZIP usa uma compressão que o painel não entende. Descompacte e envie o .csv.');
  }
  throw new Error('Não achei um arquivo .csv dentro do ZIP.');
}

/** Lê o arquivo inteiro e devolve os endereços perto da cidade (ou lança erro com a lista de colunas se o formato for outro). */
export async function lerEnderecos(arquivo, { cidade, lat0, lng0, raio = 30, latin1 = false, aoProgredir } = {}) {
  let ix = null, sep = ';', lidas = 0;
  const vistos = new Set(), saida = [];
  for await (const linha of linhasDoArquivo(arquivo, { latin1 })) {
    if (!linha.trim()) continue;
    if (!ix) {
      sep = (linha.match(/;/g) || []).length >= (linha.match(/,/g) || []).length ? ';' : ',';
      const cab = partes(linha.replace(/^\uFEFF/, ''), sep).map((h) => h.trim().toUpperCase());
      ix = acharColunas(cab);
      if (ix.numero < 0 || ix.lat < 0 || ix.lng < 0 || !ix.via.length) {
        const err = new Error('colunas'); err.colunas = cab; throw err;
      }
      continue;
    }
    if (++lidas % 20000 === 0 && aoProgredir) { aoProgredir(lidas, saida.length); await new Promise((r) => setTimeout(r, 0)); }
    const e = linhaParaEndereco(partes(linha, sep), ix, { lat0, lng0, raio, cidade });
    if (!e) continue;
    const chave = e.rua_norm + '|' + e.numero + '|' + e.lat + '|' + e.lng;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    saida.push(e);
  }
  return { enderecos: saida, lidas };
}
