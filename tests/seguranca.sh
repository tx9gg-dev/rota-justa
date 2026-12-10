#!/bin/bash
# Testa o banco (schema + v3 + v4) num PostgreSQL de verdade com Supabase simulado.
# Precisa de um Postgres 15+ rodando: PGHOST, PGPORT e PGUSER (superusuário). Cria e apaga o banco "rj_teste".
set -e
d=$(dirname "$0")/..
psql -q -c "drop database if exists rj_teste" -c "create database rj_teste" >/dev/null
export PGDATABASE=rj_teste
psql -q -v ON_ERROR_STOP=1 -f $d/tests/supabase-falso.sql >/dev/null 2>&1
for f in schema admin v3 v4; do psql -q -v ON_ERROR_STOP=1 -f $d/supabase/$f.sql >/dev/null 2>&1; done
psql -q -v ON_ERROR_STOP=1 -f $d/tests/seguranca.sql 2>&1 | grep -E "SEGURANCA OK|ERROR|assert"
psql -q -v ON_ERROR_STOP=1 -f $d/supabase/v5.sql >/dev/null 2>&1; psql -q -f $d/tests/v5.sql 2>&1 | grep -E "V5 OK|ERROR"
psql -q -v ON_ERROR_STOP=1 -f $d/supabase/v6.sql >/dev/null 2>&1; psql -q -f $d/tests/v6.sql 2>&1 | grep -E "V6 OK|ERROR"
for f in v7 v8 v9 v10 v11 v12 v13; do psql -q -v ON_ERROR_STOP=1 -f $d/supabase/$f.sql >/dev/null 2>&1; done
psql -q -f $d/tests/v8.sql 2>&1 | grep -E "V8 OK|ERROR"
psql -q -f $d/tests/v9.sql 2>&1 | grep -E "V9 OK|ERROR"
psql -q -f $d/tests/v10.sql 2>&1 | grep -E "V10 OK|ERROR"
psql -q -f $d/tests/v11.sql 2>&1 | grep -E "V11 OK|ERROR|assert"
psql -q -f $d/tests/v12.sql 2>&1 | grep -E "V12 OK|ERROR|assert"
psql -q -f $d/tests/v13.sql 2>&1 | grep -E "V13 OK|ERROR|assert"
