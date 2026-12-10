// Tarifas de EXEMPLO. A fonte da verdade é a tabela tarifas_cidades no banco
// (o servidor recalcula o preço ao criar a corrida). Este arquivo só serve de
// pré-visualização e de plano B. As mesmas contas estão em supabase/schema.sql.
// Corrida dentro da cidade (sem tarifa de cidade): R$ 12,00 até 1,5 km; depois soma R$ 2,50 por km.
// Os valores de verdade vêm do banco (config_app); estes são o plano B.
export const LOCAL = { base: 12, franquia: 1.5, km: 2.5 };
export const LOCAL_MIN = LOCAL.base;
export const arred10 = (x) => Math.round(x * 10) / 10;   // centavos de 10 em 10
export const FATOR_ESTRADA = 1.3; // distância em linha reta -> distância de estrada (estimativa)

export const TARIFAS_PADRAO = {
  Cambira:        { cidade: 'Cambira',     lat: -23.5847, lng: -51.5736, base: 30,  raio_km: 4,  km_extra: 2.0 },
  Marumbi:        { cidade: 'Marumbi',     lat: -23.7094, lng: -51.6417, base: 32,  raio_km: 3,  km_extra: 2.0 },
  Mandaguari:     { cidade: 'Mandaguari',  lat: -23.5469, lng: -51.6700, base: 36,  raio_km: 5,  km_extra: 2.0 },
  Apucarana:      { cidade: 'Apucarana',   lat: -23.5510, lng: -51.4610, base: 38,  raio_km: 6,  km_extra: 2.0 },
  'Bom Sucesso':  { cidade: 'Bom Sucesso', lat: -23.7050, lng: -51.7679, base: 44,  raio_km: 3,  km_extra: 2.0 },
  'Maringá':      { cidade: 'Maringá',     lat: -23.4205, lng: -51.9331, base: 76,  raio_km: 8,  km_extra: 2.0 },
  Londrina:       { cidade: 'Londrina',    lat: -23.3045, lng: -51.1696, base: 120, raio_km: 10, km_extra: 2.2 },
};

export function hav(a, b) {
  const rad = (x) => (x * Math.PI) / 180;
  const R = 6371;
  const dLat = rad(b[0] - a[0]);
  const dLng = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
export const kmEstrada = (a, b) => hav(a, b) * FATOR_ESTRADA;

/**
 * origem/destino: {lat,lng}. tarifa: linha de tarifas_cidades quando o destino está
 * numa cidade com tarifa própria (senão null).
 *
 * Cidade com tarifa: preço = base (cobre até raio_km a partir do centro da cidade)
 *                    + km_extra por km que passar disso. Rua longe do centro paga mais.
 * Sem tarifa: R$ 12,00 até 1,5 km e mais R$ 2,50 por km depois disso (centavos de 10 em 10).
 */
export function calcularPreco({ origem, destino, tarifa = null, dividida = false, ajustePct = 0, local = LOCAL }) {
  const km = kmEstrada([origem.lat, origem.lng], [destino.lat, destino.lng]);
  let preco;
  let detalhe;
  if (tarifa) {
    const kmCentro = kmEstrada([tarifa.lat, tarifa.lng], [destino.lat, destino.lng]);
    const extra = Math.max(0, kmCentro - tarifa.raio_km);
    const valorExtra = extra * tarifa.km_extra;
    preco = Math.round(tarifa.base + valorExtra);
    detalhe = {
      tipo: 'cidade', cidade: tarifa.cidade, base: Number(tarifa.base), raio_km: Number(tarifa.raio_km),
      km_do_centro: +kmCentro.toFixed(1), km_extra: +extra.toFixed(1),
      valor_km_extra: Number(tarifa.km_extra), valor_extra: +valorExtra.toFixed(2),
    };
  } else {
    const L = { ...LOCAL, ...local };
    const extra = Math.max(0, km - L.franquia);
    preco = arred10(Number(L.base) + extra * Number(L.km));
    detalhe = { tipo: km <= 20 ? 'local' : 'outro', km: +km.toFixed(1), base: Number(L.base), franquia_km: Number(L.franquia), extra_km: +extra.toFixed(1), valor_km: Number(L.km) };
  }

  // Preço automático (noite, festa, chuva, demanda): o servidor manda a % de agora, já com teto.
  // Entre cidades o aumento automático nunca passa de 15% (a chuva na corrida curta pode chegar a 30%).
  const pct = tarifa ? Math.min(Number(ajustePct) || 0, 15) : (Number(ajustePct) || 0);
  let base = preco;
  if (pct !== 0) {
    preco = tarifa ? Math.max(base * 0.85, Math.round(base * (1 + pct / 100))) : Math.max(10, arred10(base * (1 + pct / 100)));
    detalhe.preco_base = base; detalhe.ajuste_pct = pct;
  }
  const podeDividir = !!tarifa || km > 15;
  const precoFinal = dividida && podeDividir ? (tarifa ? Math.round(preco * 0.65) : arred10(preco * 0.65)) : preco;
  return { preco, precoFinal, km: +km.toFixed(1), detalhe, podeDividir };
}
