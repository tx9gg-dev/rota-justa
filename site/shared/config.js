// Configuração pública do app. A chave "anon" do Supabase PODE ficar no código:
// quem protege os dados são as regras RLS do banco (supabase/schema.sql).
// NUNCA coloque aqui a chave "service_role".
export const SUPABASE_URL = 'https://lwowiatxtljqnnajhuux.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_W4qeZiztI-5DkwhPU9rPhw_GzbYjtrV';

// Mapa com nomes de ruas, mercados, praças e pontos de referência (CARTO Voyager + OpenStreetMap).
// Gratuito para começar; com muito movimento, troque por MapTiler/Mapbox (conta própria, com chave).
// (Antes: Esri.) Para o app publicado, troque por MapTiler/Mapbox
// (conta própria, com chave) e confira os termos de uso do provedor.
export const TILE_URL = 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';
export const TILE_ATTR = '© OpenStreetMap · © CARTO';

export const CENTER = [-23.6000, -51.6458]; // Jandaia do Sul (aproximado)
export const CIDADE_BASE = 'Jandaia do Sul';

// Mude a data quando os termos mudarem: todo mundo precisa aceitar de novo.
export const VERSAO_TERMOS = '2026-12-05';

export const configured = !SUPABASE_URL.includes('SEU-PROJETO');
