-- Prueft supabase/rangliste.sql gegen ein echtes, LEERES Postgres. Nie im Supabase-Projekt ausfuehren.
--
--   createdb rangliste_test
--   psql -v ON_ERROR_STOP=1 -d rangliste_test -f supabase/rangliste.test.sql
--
-- Laeuft ohne Fehler durch = alles gut. Am Ende wird alles zurueckgerollt.

\set ON_ERROR_STOP 1
begin;

-- Was Supabase von Haus aus mitbringt.
do $$ begin
  if to_regclass('public.scores') is not null then raise exception 'Nur in einer leeren Datenbank ausfuehren.'; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
end $$;
create schema if not exists extensions;
grant usage on schema extensions to anon, authenticated;

\ir rangliste.sql
\ir rangliste.sql

create function pg_temp.gleich(was text, ist text, soll text) returns void language plpgsql as $$
begin
  if ist is distinct from soll then raise exception '%: ist %, soll %', was, ist, soll; end if;
end $$;

-- Eintragen wie der Browser: liefert 'ok' oder den Fehlercode.
create function pg_temp.trage(spiel text, wer text, wert numeric) returns text language sql as $$
  select coalesce(a ->> 'fehler', 'ok') from submit_score(spiel, wer, repeat(md5(wer), 2), wert) a;
$$;

-- "Heute" ist der Tag, der irgendwo auf der Welt schon begonnen hat (UTC+14).
create function pg_temp.online_seit(tage integer) returns void language sql as $$
  update spiel_grenzen set start_tag = (now() at time zone 'Pacific/Kiritimati')::date - (tage - 1)
  where game in ('sudoku', 'sudoku.serie');
$$;

select pg_temp.gleich('Starttag', (select string_agg(distinct start_tag::text, ',') from spiel_grenzen where game like 'sudoku%'), '2026-12-19');

select pg_temp.online_seit(3);
select pg_temp.gleich('Serie so lang wie online',  pg_temp.trage('sudoku.serie', 'Anna', 3), 'ok');
select pg_temp.gleich('Serie laenger als online',  pg_temp.trage('sudoku.serie', 'Bert', 4), 'wert');
select pg_temp.gleich('Gesamt an der Grenze',      pg_temp.trage('sudoku', 'Anna', 300), 'ok');
select pg_temp.gleich('Gesamt ueber der Grenze',   pg_temp.trage('sudoku', 'Bert', 301), 'wert');
select pg_temp.gleich('Abgelehnt belegt keinen Namen', (select count(*)::text from spieler where name_key = 'bert'), '0');

-- Am naechsten Tag geht mehr.
select pg_temp.online_seit(4);
select pg_temp.gleich('Serie einen Tag spaeter',   pg_temp.trage('sudoku.serie', 'Bert', 4), 'ok');

-- Vor dem Start geht nichts, statt einer negativen Grenze.
select pg_temp.online_seit(0);
select pg_temp.gleich('Vor dem Start', pg_temp.trage('sudoku.serie', 'Cora', 1), 'wert');
select pg_temp.online_seit(4);

-- Ein kleinerer Wert ersetzt den Rekord nicht.
update scores set aktualisiert = now() - interval '1 hour';
select pg_temp.trage('sudoku.serie', 'Bert', 2);
select pg_temp.gleich('Rekord bleibt', (select score::text from scores where game = 'sudoku.serie' and name_key = 'bert'), '4');

-- Andere Spiele haben keine Tagesgrenze.
select pg_temp.gleich('Tetris',           pg_temp.trage('tetris', 'Anna', 9999999), 'ok');
select pg_temp.gleich('Breakout zu hoch', pg_temp.trage('breakout', 'Anna', 1081), 'wert');
select pg_temp.gleich('EconomySim',       pg_temp.trage('marketsim', 'Anna', 1e20), 'ok');

-- Umbenennen nimmt beide Tafeln mit, Loeschen geht je Tafel und ganz.
select pg_temp.gleich('Umbenennen', name_aendern('Anna', repeat(md5('Anna'), 2), 'Anna_2') ->> 'ok', 'true');
select pg_temp.gleich('Beide mitgenommen', (select count(*)::text from scores where name_key = 'anna_2' and game like 'sudoku%'), '2');
select pg_temp.gleich('Eine Tafel loeschen', eintrag_entfernen('Anna_2', repeat(md5('Anna'), 2), 'sudoku.serie') ->> 'geloescht', '1');
select pg_temp.gleich('Alles loeschen', eintrag_entfernen('Anna_2', repeat(md5('Anna'), 2), null) ->> 'geloescht', '3');

-- Der Browser (anon) darf eintragen, aber nicht direkt schreiben.
set local role anon;
select pg_temp.gleich('anon traegt ein', submit_score('sudoku', 'Dora', repeat('d', 48), 5) ->> 'ok', 'true');
do $$ begin
  update public.spiel_grenzen set pro_tag = 1e9;
  raise exception 'anon durfte die Grenzen aendern';
exception when insufficient_privilege then null;
end $$;
reset role;

rollback;
\echo 'Rangliste: alle Pruefungen bestanden.'
