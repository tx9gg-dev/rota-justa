// Configuração pública do app. A chave "anon" do Supabase PODE ficar no código:
// quem protege os dados são as regras RLS do banco (supabase/schema.sql).
// NUNCA coloque aqui a chave "service_role".
export const SUPABASE_URL = 'https://lwowiatxtljqnnajhuux.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_W4qeZiztI-5DkwhPU9rPhw_GzbYjtrV';

// Mapa estilo Google Maps (ruas, comércios, praças, pontos de referência), grátis e sem chave:
// OpenFreeMap (vetorial) sobre dados do OpenStreetMap. O CARTO Voyager passou a exigir chave.
// Se o vetorial não carregar, o app usa o mapa de imagens da OpenStreetMap (TILE_URL).
export const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';
export const MAP_STYLE_ESCURO = 'https://tiles.openfreemap.org/styles/dark';
export const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const TILE_ATTR = 'OpenFreeMap © OpenMapTiles · Dados © OpenStreetMap';
// Para o app publicado com muito movimento, avalie MapTiler/Mapbox (conta própria) e confira os termos.

export const CENTER = [-23.6000, -51.6458]; // Jandaia do Sul (aproximado)
export const CIDADE_BASE = 'Jandaia do Sul';

// Mude a data quando os termos mudarem: todo mundo precisa aceitar de novo.
export const VERSAO_TERMOS = '2026-12-05';
export const VERSAO_APP = 'v6.0';

export const configured = !SUPABASE_URL.includes('SEU-PROJETO');
