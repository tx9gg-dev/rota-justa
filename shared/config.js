// Configuracao publica do app. A chave "anon" do Supabase PODE ficar no codigo:
// quem protege os dados sao as regras RLS do banco (supabase/schema.sql).
// NUNCA coloque aqui a chave "service_role".
export const SUPABASE_URL = 'https://lwowiatxtljqnnajhuux.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_W4qeZiztI-5DkwhPU9rPhw_GzbYjtrV';

// ---- MAPA ----------------------------------------------------------------------------------------
// Padrao (gratis, sem chave): OpenFreeMap (vetorial) sobre dados do OpenStreetMap; se falhar, imagens da OpenStreetMap.
// Aparencia do mapa gratis. Troque so a palavra e compare: 'liberty' (atual), 'bright' (mais colorido, estilo "Google"), 'positron' (clarinho e limpo).
export const ESTILO_MAPA = 'liberty';
export const MAP_STYLE = `https://tiles.openfreemap.org/styles/${ESTILO_MAPA}`;
export const MAP_STYLE_ESCURO = 'https://tiles.openfreemap.org/styles/dark';
export const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const TILE_ATTR = 'OpenFreeMap &copy; OpenMapTiles | Dados &copy; OpenStreetMap';

// Mapa do GOOGLE (opcional, para testar). Deixe a chave vazia para usar o mapa padrao acima.
// Passo a passo, custos e cuidados: docs/MAPA-GOOGLE.md. Resumo:
//  - crie uma chave no Google Cloud, ative so a "Map Tiles API" e RESTRINJA a chave ao seu endereco (referenciadores HTTP);
//  - a chave pode ficar aqui (ela e publica por natureza), por isso a restricao por endereco e obrigatoria;
//  - se a chave falhar ou o limite acabar, o app volta sozinho para o mapa padrao.
export const GOOGLE_MAPS_KEY = '';   // DESLIGADO de proposito (o Google cobra). Nao coloque chave aqui.
// 'auto' = usa o Google quando houver chave; 'osm' = forca o mapa padrao mesmo com chave (para comparar);
export const MAPA_PROVEDOR = 'auto';

export const CENTER = [-23.6000, -51.6458]; // Jandaia do Sul (aproximado)
export const CIDADE_BASE = 'Jandaia do Sul';

// Mude a data quando os termos mudarem: todo mundo precisa aceitar de novo.
export const VERSAO_TERMOS = '2026-12-05';
export const VERSAO_APP = 'v8';

export const configured = !SUPABASE_URL.includes('SEU-PROJETO');
