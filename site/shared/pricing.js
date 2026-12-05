// Tarifas de EXEMPLO. A fonte da verdade é a tabela tarifas_cidades no banco
// (o servidor recalcula o preço ao criar a corrida). Este arquivo só serve de
// pré-visualização e de plano B. As mesmas contas estão em supabase/schema.sql.
export const FATOR_ESTRADA = 1.3; // distância em linha reta -> distância de estrada (estimativa)

export const TARIFAS_PADRAO = {
  Cambira:        { cidade: 'Cambira',     lat: -23.5847, lng: -51.5736, base: 38,  raio_km: 4,  km_extra: 2.2 },
  Marumbi:        { cidade: 'Marumbi',     lat: -23.7094, lng: -51.6417, base: 40,  raio_km: 3,  km_extra: 2.2 },
  Mandaguari:     { cidade: 'Mandaguari',  lat: -23.5469, lng: -51.6700, base: 45,  raio_km: 5,  km_extra: 2.2 },
  Apucarana:      { cidade: 'Apucarana',   lat: -23.5510, lng: -51.4610, base: 48,  raio_km: 6,  km_extra: 2.2 },
  'Bom Sucesso':  { cidade: 'Bom Sucesso', lat: -23.7050, lng: -51.7679, base: 55,  raio_km: 3,  km_extra: 2.2 },
  'Maringá':      { cidade: 'Maringá',     lat: -23.4205, lng: -51.9331, base: 95,  raio_km: 8,  km_extra: 2.2 },
  Londrina:       { cidade: 'Londrina',    lat: -23.3045, lng: -51.1696, base: 150, raio_km: 10, km_extra: 2.5 },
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
 * Sem tarifa, até 20 km: corrida local = 6 + 2,50/km (mínimo 8).
 * Sem tarifa, mais de 20 km: 8 + 1,90/km.
 */
export function calcularPreco({ origem, destino, tarifa = null, dividida = false }) {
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
  } else if (km <= 20) {
    preco = Math.max(8, Math.round(6 + 2.5 * km));
    detalhe = { tipo: 'local', km: +km.toFixed(1) };
  } else {
    preco = Math.round(8 + 1.9 * km);
    detalhe = { tipo: 'outro', km: +km.toFixed(1) };
  }
  const podeDividir = !!tarifa || km > 15;
  const precoFinal = dividida && podeDividir ? Math.round(preco * 0.65) : preco;
  return { preco, precoFinal, km: +km.toFixed(1), detalhe, podeDividir };
}
