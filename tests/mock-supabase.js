// Supabase FALSO, só para o teste de fumaça (tests/smoke.mjs). Não vai para o site.
const flag = (k, d) => { try { return localStorage.getItem(k) || d; } catch (e) { return d; } };
const role = flag('mockRole', 'passageiro');
const semSessao = flag('mockSessao', 'sim') === 'nao';
const motFlag = flag('mockMot', 'nenhum');
const online = flag('mockOnline', 'nao') === 'sim';
const comPedido = flag('mockPedidos', 'nao') === 'sim';

const frotaOn = flag('mockFrota', 'nao') === 'sim';
const corridaFlag = flag('mockCorrida', 'nao');
const histFlag = flag('mockHist', 'nao');
const db = { corrida: null, favs: (() => { try { return localStorage.getItem('mockFavs') === 'sim' ? [{ id: 'f0', rotulo: 'Casa', nome: 'Rua das Flores, 10', lat: -23.601, lng: -51.651, criado_em: '2026-12-01T10:00:00Z' }] : []; } catch (e) { return []; } })() };
const COR = () => ({ id: 'c9', status: corridaFlag, passageiro_id: 'u1', motorista_id: 'u1', preco: 13.8, pagamento: 'pix', origem_nome: 'Rua Origem', origem_lat: -23.6, origem_lng: -51.64, destino_nome: 'Rua Destino', destino_lat: -23.59, destino_lng: -51.63 });
const TARIFAS = [
  { cidade: 'Maringá', lat: -23.4205, lng: -51.9331, base: 95, raio_km: 8, km_extra: 2.2, ativa: true },
  { cidade: 'Cambira', lat: -23.5847, lng: -51.5736, base: 38, raio_km: 4, km_extra: 2.2, ativa: true },
];

function run(q) {
  if (q.table === 'locais_favoritos' && q.op === 'insert') { db.favs.push({ id: 'f' + db.favs.length, criado_em: new Date().toISOString(), ...q.vals }); return { data: null, error: null }; }
  if (q.op !== 'select') return { data: null, error: null };
  switch (q.table) {
    case 'profiles': return { data: { id: 'u1', role, nome: 'Tiago Silva', foto_url: null } };
    case 'dados_privados': return { data: { id: 'u1', cpf: '52998224725', telefone: '43999998888' } };
    case 'tarifas_cidades': return { data: TARIFAS };
    case 'corrida_codigos': return { data: { codigo: '4821' } };
    case 'motoristas':
      if (motFlag === 'nenhum') return { data: null };
      return { data: { id: 'u1', status: motFlag, veiculo_modelo: 'Onix', veiculo_cor: 'Prata', placa: 'ABC1D23', online, nota_media: 5, total_corridas: 0, lat: -23.61, lng: -51.65 } };
    case 'motoristas_docs': return { data: null };
    case 'locais_favoritos': return { data: db.favs };
    case 'corridas':
      if (corridaFlag !== 'nao' && (q.f.passageiro_id || q.f.motorista_id) && !q.f.status) return { data: [COR()] };
      if (histFlag === 'sim' && q.f.status === 'finalizada') return { data: [
        { id: 'h1', status: 'finalizada', preco: 25, pagamento: 'pix', criado_em: '2026-12-07T14:10:00Z', destino_nome: 'Mercado Central', destino_lat: -23.605, destino_lng: -51.646, origem_nome: 'Casa', origem_lat: -23.6, origem_lng: -51.64 },
        { id: 'h2', status: 'finalizada', preco: 12, pagamento: 'dinheiro', criado_em: '2026-12-05T09:30:00Z', destino_nome: 'Farmácia Popular', destino_lat: -23.601, destino_lng: -51.643, origem_nome: 'Casa', origem_lat: -23.6, origem_lng: -51.64 },
        { id: 'h3', status: 'finalizada', preco: 38, pagamento: 'pix', criado_em: '2026-12-01T20:00:00Z', destino_nome: 'Rodoviária', destino_lat: -23.61, destino_lng: -51.66, origem_nome: 'Casa', origem_lat: -23.6, origem_lng: -51.64 }] };
      if (corridaFlag !== 'nao' && q.f.id) return { data: COR() };
      if (q.f.id && db.corrida) return { data: db.corrida };
      if (q.f.status === 'buscando' && comPedido) return { data: [{ id: 'p1', status: 'buscando', preco: 103, pagamento: 'pix', origem_nome: 'Centro', origem_lat: -23.6, origem_lng: -51.64, destino_nome: 'Rua Longe', destino_lat: -23.5, destino_lng: -51.95, cidade_destino: 'Maringá', dividida: false }] };
      return { data: q.single ? null : [] };
    default: return { data: q.single ? null : [] };
  }
}

function builder(table) {
  const q = { table, op: 'select', f: {}, single: false };
  const b = {
    select() { return b; }, in() { return b; }, order() { return b; }, limit() { return b; }, gte() { return b; },
    eq(k, v) { q.f[k] = v; return b; },
    maybeSingle() { q.single = true; return b; }, single() { q.single = true; return b; },
    update() { q.op = 'update'; return b; }, upsert() { q.op = 'upsert'; return b; }, insert(v) { q.op = 'insert'; q.vals = v; return b; },
    then(res, rej) { return Promise.resolve(run(q)).then((r) => ({ error: null, ...r })).then(res, rej); },
  };
  return b;
}

export function createClient() {
  const canal = { on() { return canal; }, subscribe() { return canal; } };
  return {
    auth: {
      getSession: async () => ({ data: { session: semSessao ? null : { user: { id: 'u1' } } } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signInWithPassword: async () => ({ error: null }),
      signUp: async () => ({ data: { session: null }, error: null }),
      signOut: async () => ({ error: null }),
    },
    from: (t) => builder(t),
    rpc: async (nome, args) => {
      window.__rpc = window.__rpc || [];
      window.__rpc.push({ nome, args });
      if (nome === 'criar_corrida') {
        db.corrida = {
          id: 'c1', status: 'buscando', passageiro_id: 'u1', motorista_id: null, preco: 103, pagamento: args.p_pagamento,
          origem_nome: args.p_origem_nome, origem_lat: args.p_origem_lat, origem_lng: args.p_origem_lng,
          destino_nome: args.p_destino_nome, destino_lat: args.p_destino_lat, destino_lng: args.p_destino_lng,
        };
        return { data: 'c1', error: null };
      }
      if (nome === 'motoristas_proximos') return { data: frotaOn ? [{ lat: -23.601, lng: -51.641 }, { lat: -23.605, lng: -51.645 }] : [], error: null };
      if (nome === 'buscar_endereco') return { data: flag('mockBase', 'nao') === 'sim' ? [{ nome: 'Rua das Flores, 123', bairro: 'Centro', cidade: 'Jandaia do Sul', lat: -23.6012, lng: -51.6461, aprox: true }] : [], error: null };
      if (nome === 'ajuste_agora') return { data: { pct: 0, motivos: [], teto: 20 }, error: null };
      return { data: true, error: null };
    },
    channel: () => canal,
    removeChannel() {},
    storage: { from: () => ({ upload: async () => ({ error: null }), getPublicUrl: () => ({ data: { publicUrl: 'https://x/y.jpg' } }) }) },
  };
}
