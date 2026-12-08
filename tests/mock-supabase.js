// Supabase FALSO, só para o teste de fumaça (tests/smoke.mjs). Não vai para o site.
const flag = (k, d) => { try { return localStorage.getItem(k) || d; } catch (e) { return d; } };
const role = flag('mockRole', 'passageiro');
const semSessao = flag('mockSessao', 'sim') === 'nao';
const motFlag = flag('mockMot', 'nenhum');
const online = flag('mockOnline', 'nao') === 'sim';
const comPedido = flag('mockPedidos', 'nao') === 'sim';
const statusCorrida = flag('mockCorrida', 'nao');           // 'aceita' | 'chegou' | 'em_andamento' | 'nao'
const comProx = flag('mockProx', 'nao') === 'sim';          // motoristas por perto
const POS_MOT = { lat: -23.599, lng: -51.65, rumo: 90, vel_kmh: 30 };   // o teste muda esta posição com __emit('motoristas', ...)
const CORR = { id: 'c1', status: statusCorrida, passageiro_id: 'u1', motorista_id: 'm1', preco: 12, pagamento: 'pix', origem_nome: 'Rua A, 10', origem_lat: -23.6, origem_lng: -51.6458, destino_nome: 'Rua B, 200', destino_lat: -23.61, destino_lng: -51.63, criado_em: '2026-12-08T10:00:00Z', distancia_km: 2.1 };

const db = { corrida: null };
const TARIFAS = [
  { cidade: 'Maringá', lat: -23.4205, lng: -51.9331, base: 95, raio_km: 8, km_extra: 2.2, ativa: true },
  { cidade: 'Cambira', lat: -23.5847, lng: -51.5736, base: 38, raio_km: 4, km_extra: 2.2, ativa: true },
];

function run(q) {
  if (q.op !== 'select') return { data: null, error: null };
  switch (q.table) {
    case 'profiles': if (q.f.id === 'm1') return { data: { nome: 'Carlos Souza', foto_url: null } }; return { data: { id: 'u1', role, nome: 'Tiago Silva', foto_url: null } };
    case 'dados_privados': return { data: { id: 'u1', cpf: '52998224725', telefone: '43999998888' } };
    case 'tarifas_cidades': return { data: TARIFAS };
    case 'corrida_codigos': return { data: { codigo: '4821' } };
    case 'motoristas':
      if (q.f.id === 'm1') return { data: { veiculo_modelo: 'Onix', veiculo_cor: 'Prata', placa: 'ABC1D23', nota_media: 4.9, ...POS_MOT } };
      if (motFlag === 'nenhum') return { data: null };
      return { data: { id: 'u1', status: motFlag, veiculo_modelo: 'Onix', veiculo_cor: 'Prata', placa: 'ABC1D23', online, nota_media: 5, total_corridas: 0 } };
    case 'motoristas_docs': return { data: null };
    case 'corridas':
      if (statusCorrida !== 'nao' && (q.f.passageiro_id || q.f.motorista_id) && !q.f.id) return { data: [{ ...CORR }] };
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
    update() { q.op = 'update'; return b; }, upsert() { q.op = 'upsert'; return b; }, insert() { q.op = 'insert'; return b; },
    then(res, rej) { return Promise.resolve(run(q)).then((r) => ({ error: null, ...r })).then(res, rej); },
  };
  return b;
}

export function createClient() {
  const ouvintes = [];
  window.__emit = (tabela, linha) => { if (tabela === 'motoristas') Object.assign(POS_MOT, linha); if (tabela === 'corridas') Object.assign(CORR, linha); return emitir(tabela, tabela === 'corridas' ? { ...CORR } : linha); };
  const emitir = (tabela, linha) => ouvintes.filter((o) => o.tabela === tabela).forEach((o) => o.fn({ new: linha }));
  const canal = { on(ev, cfg, fn) { ouvintes.push({ tabela: cfg && cfg.table, fn }); return canal; }, subscribe() { return canal; } };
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
      if (nome === 'motoristas_proximos') return { data: comProx ? [{ id: 'a1', lat: -23.601, lng: -51.647, rumo: 90 }, { id: 'a2', lat: -23.598, lng: -51.644, rumo: 180 }] : [], error: null };
      if (nome === 'ajuste_agora') return { data: { pct: 0, motivos: [], teto: 20 }, error: null };
      return { data: true, error: null };
    },
    channel: () => canal,
    removeChannel() {},
    storage: { from: () => ({ upload: async () => ({ error: null }), getPublicUrl: () => ({ data: { publicUrl: 'https://x/y.jpg' } }) }) },
  };
}
