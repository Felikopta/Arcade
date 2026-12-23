-- Oeffentliche Rangliste fuer die Arcade.
--
-- Einmal im Supabase-Dashboard unter "SQL Editor" einfuegen und ausfuehren.
-- Das Skript darf mehrmals laufen: Es legt nur an, was fehlt, und ersetzt die Funktion.
--
-- Grundidee:
--  - Der Browser darf die Tabelle "scores" nur LESEN.
--  - Schreiben geht ausschliesslich ueber die Funktion submit_score(), die jeden
--    Eintrag prueft (Name, Obergrenze pro Spiel, Tempo, Besitz des Namens).
--  - Ein Name gehoert dem Browser, der ihn zuerst benutzt hat. Der Browser
--    schickt dazu einen geheimen Zufallsschluessel mit, gespeichert wird nur sein Hash.

create extension if not exists pgcrypto with schema extensions;

-- ------------------------------------------------------------------ Tabellen

-- Wer welchen Namen besitzt. Nicht oeffentlich lesbar (enthaelt die Hashes).
create table if not exists public.spieler (
  name_key   text primary key,            -- Name in Kleinbuchstaben, verhindert "Felix" und "felix"
  name       text not null,               -- so wie der Spieler ihn geschrieben hat
  token_hash text not null,
  erstellt   timestamptz not null default now()
);

-- Ein Bestwert pro Spiel und Name. Das ist die oeffentliche Rangliste.
create table if not exists public.scores (
  game        text not null,
  name_key    text not null references public.spieler (name_key) on delete cascade,
  name        text not null,
  score       numeric not null check (score > 0), -- numeric: EconomySim kommt weit ueber bigint hinaus
  aktualisiert timestamptz not null default now(),
  primary key (game, name_key)
);

create index if not exists scores_rangliste on public.scores (game, score desc);

-- Welche Spiele in die Rangliste duerfen, und der hoechste Wert, der ueberhaupt moeglich ist.
create table if not exists public.spiel_grenzen (
  game      text primary key,
  max_score numeric not null
);

-- Sprungbremse fuer Spiele, deren Wert im Browser leicht zu faelschen ist (EconomySim).
-- Ab sprung_ab darf ein Name seinen Bestwert pro Stunde seit dem letzten Eintrag
-- hoechstens um sprung_faktor vervielfachen. Leer = keine Bremse.
alter table public.spiel_grenzen add column if not exists sprung_ab     numeric;
alter table public.spiel_grenzen add column if not exists sprung_faktor numeric;
-- Aeltere Installationen hatten hier bigint (hoechstens 9,2 Trillionen). EconomySim braucht mehr.
alter table public.scores        alter column score     type numeric;
alter table public.spiel_grenzen alter column max_score type numeric;
alter table public.spiel_grenzen alter column sprung_ab type numeric;

-- Mindestabstand zwischen zwei Eintraegen eines Namens in diesem Spiel.
alter table public.spiel_grenzen add column if not exists pause_sekunden integer not null default 10;

insert into public.spiel_grenzen (game, max_score) values
  ('breakout', 1080),    -- 108 Ziegel in 4 Levels, je 10 Punkte
  ('tetris',   9999999)  -- grosszuegig, eine echte Partie bleibt weit darunter
on conflict (game) do nothing;

-- EconomySim: Wert = Net Worth in Dollar. Der waechst ohne Ende (Spieler haben schon
-- 250 Qa = 2,5 * 10^17), darum gibt es praktisch keine Obergrenze (10^100), nur die
-- Sprungbremse: ein neuer Name startet bei hoechstens 1 Mrd., danach hoechstens x10
-- pro Stunde seit der letzten Verbesserung. Dazu nur ein Eintrag pro Minute.
insert into public.spiel_grenzen (game, max_score, sprung_ab, sprung_faktor, pause_sekunden) values
  ('marketsim', 1e100, 1000000000, 10, 60)
on conflict (game) do update
  set max_score = excluded.max_score,
      sprung_ab = excluded.sprung_ab,
      sprung_faktor = excluded.sprung_faktor,
      pause_sekunden = excluded.pause_sekunden;

-- Obergrenze, die mit der Zeit waechst: hoechstens pro_tag fuer jeden Tag seit start_tag
-- (der Starttag zaehlt mit). Leer = nur max_score. Gilt zusaetzlich zu max_score.
alter table public.spiel_grenzen add column if not exists start_tag date;
alter table public.spiel_grenzen add column if not exists pro_tag   numeric;

-- Steingarten (online seit 19.12.2026) hat zwei Tafeln:
--   sudoku        alle geloesten Raetsel, Tagesraetsel und Freies Spiel; hoechstens 100 am Tag
--   sudoku.serie  laengste Serie in Tagen; nie laenger, als es das Spiel gibt
insert into public.spiel_grenzen (game, max_score, start_tag, pro_tag) values
  ('sudoku',       1000000, '2026-12-19', 100),
  ('sudoku.serie', 100000,  '2026-12-19', 1)
on conflict (game) do update
  set max_score = excluded.max_score,
      start_tag = excluded.start_tag,
      pro_tag = excluded.pro_tag;

-- Gesperrte Woerter. ganz = false: darf nirgends im Namen stecken ("xFickx").
-- ganz = true: nur der ganze Name ist gesperrt ("Arsch" ja, "Barsch" nein).
-- Verglichen wird mit name_formen() unten, also auch Leetspeak ("F1ck"), Umlaute als
-- ae/oe/ue/ss, Unterstriche weg und doppelte Buchstaben zusammengezogen ("Fiiick").
-- Neue Woerter im Dashboard unter "Table Editor" ergaenzen: klein schreiben, ae statt ae-Umlaut.
-- Dieselbe Liste steht in src/shell/namen.ts (ein Test prueft, dass sie hier auch steht).
create table if not exists public.gesperrte_woerter (
  wort text primary key
);
alter table public.gesperrte_woerter add column if not exists ganz boolean not null default false;

-- "nigg" hiess zusammengezogen "nig" und traf damit "Knight". Steht jetzt ausgeschrieben drin.
delete from public.gesperrte_woerter where wort = 'nigg';

insert into public.gesperrte_woerter (wort, ganz) values
  ('fick', false), ('fotze', false), ('hure', false), ('wichs', false), ('wixer', false),
  ('schlampe', false), ('schwuchtel', false), ('spast', false), ('missgeburt', false),
  ('arschloch', false), ('arschgeige', false), ('arschkriech', false), ('kacke', false),
  ('scheiss', false), ('pisser', false), ('nutte', false), ('pimmel', false), ('titten', false),
  ('muschi', false), ('vergewalt', false), ('kinderporn', false), ('paedo', false),
  ('porno', false), ('behindert', false), ('bastard', false), ('drecksau', false),
  ('dreckssau', false), ('votze', false), ('wixx', false), ('hurens', false), ('nazi', false),
  ('hitler', false), ('siegheil', false), ('heilhitler', false), ('holocaust', false),
  ('auschwitz', false), ('nsdap', false), ('judensau', false), ('kanake', false),
  ('kanacke', false), ('zigeuner', false), ('neger', false), ('nigger', false), ('nigga', false),
  ('kuklux', false), ('fuck', false), ('phuck', false), ('shit', false), ('bitch', false),
  ('biatch', false), ('cunt', false), ('whore', false), ('slut', false), ('faggot', false),
  ('retard', false), ('pussy', false), ('penis', false), ('vagina', false), ('dildo', false),
  ('wanker', false), ('twat', false), ('asshole', false), ('dickhead', false), ('jizz', false),
  ('motherf', false), ('killyourself', false), ('sexy', false), ('porn', false), ('boobs', false),
  ('cocksuck', false), ('admin', false), ('moderator', false),
  ('arsch', true), ('mongo', true), ('spasti', true), ('schwanz', true), ('sau', true),
  ('opfer', true), ('fuehrer', true), ('kz', true), ('ss', true), ('hh', true), ('kkk', true),
  ('ass', true), ('anal', true), ('anus', true), ('sex', true), ('tits', true), ('cum', true),
  ('dick', true), ('cock', true), ('wank', true), ('fag', true), ('rape', true), ('rapist', true),
  ('kys', true), ('nig', true), ('mod', true), ('support', true), ('system', true),
  ('official', true), ('offiziell', true), ('root', true), ('owner', true), ('team', true)
on conflict (wort) do update set ganz = excluded.ganz;

-- Die Schreibweisen eines Namens, gegen die die Sperrliste geprueft wird.
-- Muss zu nameFormen() in src/shell/namen.ts passen.
create or replace function public.name_formen(p text) returns text[]
language sql
immutable
as $f$
  with s as (
    select replace(replace(replace(replace(lower(coalesce(p, '')), 'ä', 'ae'), 'ö', 'oe'), 'ü', 'ue'), 'ß', 'ss') as s
  ), v as (
    -- 0 o, 1 i bzw. l, 3 e, 4 a, 5 s, 7 t, 8 b, 9 g; 2, 6 und _ fallen weg.
    select translate(s, '0134578926_', 'oieastbg') as i,
           translate(s, '0134578926_', 'oleastbg') as l
    from s
  )
  select array[i, l,
               regexp_replace(i, '(.)\1+', '\1', 'g'),
               regexp_replace(l, '(.)\1+', '\1', 'g')]
  from v;
$f$;

-- true, wenn der Name ein gesperrtes Wort enthaelt bzw. ist. Wie nameGesperrt() im Browser.
create or replace function public.name_gesperrt(p text) returns boolean
language sql
stable
security definer
set search_path = public
as $f$
  select exists (
    select 1
    from gesperrte_woerter g,
         lateral unnest(array[g.wort, regexp_replace(g.wort, '(.)\1+', '\1', 'g')]) as z(wort),
         lateral unnest(
           case when g.ganz
             then name_formen(p) || name_formen(regexp_replace(p, '[0-9_]+$', ''))
             else name_formen(p)
           end
         ) as f(form)
    where case when g.ganz then f.form = z.wort else position(z.wort in f.form) > 0 end
  );
$f$;

revoke all on function public.name_gesperrt(text) from public, anon, authenticated;

-- ------------------------------------------------------------ Zugriffsregeln

alter table public.spieler           enable row level security;
alter table public.scores            enable row level security;
alter table public.spiel_grenzen     enable row level security;
alter table public.gesperrte_woerter enable row level security;

-- Nur die Rangliste und die Grenzen sind oeffentlich lesbar. Schreiben darf der Browser nirgends direkt.
drop policy if exists "Rangliste lesen" on public.scores;
create policy "Rangliste lesen" on public.scores for select to anon, authenticated using (true);

drop policy if exists "Grenzen lesen" on public.spiel_grenzen;
create policy "Grenzen lesen" on public.spiel_grenzen for select to anon, authenticated using (true);

grant select on public.scores, public.spiel_grenzen to anon, authenticated;
revoke insert, update, delete on public.scores, public.spiel_grenzen from anon, authenticated;
revoke all on public.spieler, public.gesperrte_woerter from anon, authenticated;

-- ------------------------------------------------------------------ Funktion

-- Antwort immer als JSON: {"ok": true, "rang": 3, "bestwert": 1200, "gebremst": false}
-- oder {"ok": false, "fehler": "<code>"}. Die Codes uebersetzt src/shell/leaderboard.ts.
-- Frueher nahm die Funktion bigint. Die alte Fassung muss weg, sonst gibt es zwei.
drop function if exists public.submit_score(text, text, text, bigint);

create or replace function public.submit_score(
  p_game  text,
  p_name  text,
  p_token text,
  p_score numeric
) returns json
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_name     text := btrim(coalesce(p_name, ''));
  v_key      text := lower(btrim(coalesce(p_name, '')));
  v_hash     text;
  v_grenze   record;
  v_max      numeric;
  v_stunden  numeric;
  v_erlaubt  numeric;
  v_wert     numeric;
  v_gebremst boolean := false;
  v_besitzer text;
  v_alt      record;
  v_best     numeric;
  v_rang     bigint;
begin
  -- Spiel bekannt? Wert im moeglichen Bereich?
  select * into v_grenze from spiel_grenzen where game = p_game;
  v_max := v_grenze.max_score;
  if v_max is null then
    return json_build_object('ok', false, 'fehler', 'spiel');
  end if;
  if v_grenze.start_tag is not null and v_grenze.pro_tag is not null then
    -- "Heute" in der fruehesten Zeitzone (UTC+14): Das Spiel zaehlt Tage in Ortszeit, und
    -- wer dem Server voraus ist, soll seinen heutigen Tag schon eintragen koennen.
    v_max := least(v_max, v_grenze.pro_tag *
      greatest((now() at time zone 'Pacific/Kiritimati')::date - v_grenze.start_tag + 1, 0));
  end if;
  if p_score is null or p_score <= 0 or p_score <> floor(p_score) or p_score > v_max then
    return json_build_object('ok', false, 'fehler', 'wert');
  end if;

  -- Name: 3 bis 16 Zeichen, Buchstaben (auch Umlaute), Ziffern, Unterstrich.
  if v_name !~ '^[A-Za-z0-9_ÄÖÜäöüß]{3,16}$' then
    return json_build_object('ok', false, 'fehler', 'name');
  end if;
  if name_gesperrt(v_name) then
    return json_build_object('ok', false, 'fehler', 'name_gesperrt');
  end if;

  -- Schluessel: mindestens 32 Zeichen, sonst koennte man ihn erraten.
  if p_token is null or length(p_token) < 32 or length(p_token) > 128 then
    return json_build_object('ok', false, 'fehler', 'token');
  end if;
  v_hash := encode(digest(p_token, 'sha256'), 'hex');

  -- Name neu? Dann gehoert er ab jetzt diesem Browser. Sonst muss der Schluessel passen.
  insert into spieler (name_key, name, token_hash)
  values (v_key, v_name, v_hash)
  on conflict (name_key) do nothing;

  select token_hash into v_besitzer from spieler where name_key = v_key;
  if v_besitzer <> v_hash then
    return json_build_object('ok', false, 'fehler', 'name_vergeben');
  end if;

  -- Nur ein Eintrag alle paar Sekunden pro Name und Spiel (Standard 10, EconomySim 60).
  select score, aktualisiert into v_alt from scores where game = p_game and name_key = v_key;
  if found and v_alt.aktualisiert > now() - make_interval(secs => coalesce(v_grenze.pause_sekunden, 10)) then
    return json_build_object('ok', false, 'fehler', 'zu_schnell');
  end if;

  -- Sprungbremse: Werte ueber sprung_ab werden nicht abgelehnt, sondern gedeckelt.
  -- Ein neuer Name startet hoechstens bei sprung_ab, danach waechst der erlaubte Wert
  -- um sprung_faktor pro Stunde seit der letzten Verbesserung. Wer ehrlich viel hat,
  -- traegt einfach spaeter nochmal ein; wer faelscht, kommt nicht in einem Satz nach oben.
  v_wert := p_score;
  if v_grenze.sprung_faktor is not null and v_grenze.sprung_ab is not null and p_score > v_grenze.sprung_ab then
    if found then
      v_stunden := extract(epoch from (now() - v_alt.aktualisiert)) / 3600;
      v_erlaubt := v_alt.score * power(v_grenze.sprung_faktor, least(v_stunden, 40));
    else
      v_erlaubt := 0;
    end if;
    v_erlaubt := greatest(v_erlaubt, v_grenze.sprung_ab);
    if p_score > v_erlaubt then
      v_wert := floor(v_erlaubt);
      v_gebremst := true;
    end if;
  end if;

  -- Nur besser ersetzt schlechter.
  insert into scores (game, name_key, name, score)
  values (p_game, v_key, v_name, v_wert)
  on conflict (game, name_key) do update
    set score = greatest(scores.score, excluded.score),
        name = excluded.name,
        -- Zeitpunkt der letzten Verbesserung: entscheidet Gleichstaende und die Sprungbremse.
        aktualisiert = case when excluded.score > scores.score then now() else scores.aktualisiert end;

  select score into v_best from scores where game = p_game and name_key = v_key;
  select count(*) + 1 into v_rang from scores where game = p_game and score > v_best;

  return json_build_object('ok', true, 'rang', v_rang, 'bestwert', v_best, 'gebremst', v_gebremst);
end;
$$;

revoke all on function public.submit_score(text, text, text, numeric) from public;
grant execute on function public.submit_score(text, text, text, numeric) to anon, authenticated;

-- ------------------------------------------------- Eigene Eintraege verwalten

-- Wann ein Name zuletzt umbenannt wurde (Bremse gegen Namen-Karussell).
alter table public.spieler add column if not exists umbenannt timestamptz;

-- Gehoert p_name dem Browser mit diesem Schluessel? Liefert den name_key oder null.
-- Nur fuer die Funktionen unten, der Browser darf sie nicht direkt aufrufen.
create or replace function public.besitz_pruefen(p_name text, p_token text) returns text
language sql
stable
security definer
set search_path = public, extensions
as $f$
  select s.name_key
  from spieler s
  where s.name_key = lower(btrim(coalesce(p_name, '')))
    and p_token is not null and length(p_token) between 32 and 128
    and s.token_hash = encode(digest(p_token, 'sha256'), 'hex');
$f$;

revoke all on function public.besitz_pruefen(text, text) from public, anon, authenticated;

-- Eigene Eintraege loeschen. p_game = Spiel-ID: nur der Eintrag in diesem Spiel.
-- p_game = null: alle Eintraege und der Name selbst (danach ist er wieder frei).
-- Antwort: {"ok": true, "geloescht": 2} oder {"ok": false, "fehler": "<code>"}.
create or replace function public.eintrag_entfernen(
  p_name  text,
  p_token text,
  p_game  text
) returns json
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_key   text;
  v_anzahl integer;
begin
  if not exists (select 1 from spieler where name_key = lower(btrim(coalesce(p_name, '')))) then
    return json_build_object('ok', false, 'fehler', 'unbekannt');
  end if;
  v_key := besitz_pruefen(p_name, p_token);
  if v_key is null then
    return json_build_object('ok', false, 'fehler', 'nicht_deins');
  end if;

  if p_game is null then
    select count(*) into v_anzahl from scores where name_key = v_key;
    delete from spieler where name_key = v_key; -- nimmt alle Eintraege mit
  else
    delete from scores where name_key = v_key and game = p_game;
    get diagnostics v_anzahl = row_count;
  end if;

  return json_build_object('ok', true, 'geloescht', v_anzahl);
end;
$$;

revoke all on function public.eintrag_entfernen(text, text, text) from public;
grant execute on function public.eintrag_entfernen(text, text, text) to anon, authenticated;

-- Namen aendern. Alle Eintraege wandern mit, der alte Name wird frei.
-- Der neue Name muss dieselben Regeln erfuellen wie beim Eintragen (Muster, Sperrliste)
-- und darf niemand anderem gehoeren. Hoechstens einmal pro Minute.
-- Antwort: {"ok": true, "name": "NeuerName"} oder {"ok": false, "fehler": "<code>"}.
create or replace function public.name_aendern(
  p_name  text,
  p_token text,
  p_neu   text
) returns json
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_key     text;
  v_neu     text := btrim(coalesce(p_neu, ''));
  v_neu_key text := lower(btrim(coalesce(p_neu, '')));
  v_alt     record;
begin
  if not exists (select 1 from spieler where name_key = lower(btrim(coalesce(p_name, '')))) then
    return json_build_object('ok', false, 'fehler', 'unbekannt');
  end if;
  v_key := besitz_pruefen(p_name, p_token);
  if v_key is null then
    return json_build_object('ok', false, 'fehler', 'nicht_deins');
  end if;

  if v_neu !~ '^[A-Za-z0-9_ÄÖÜäöüß]{3,16}$' then
    return json_build_object('ok', false, 'fehler', 'name');
  end if;
  if name_gesperrt(v_neu) then
    return json_build_object('ok', false, 'fehler', 'name_gesperrt');
  end if;

  select * into v_alt from spieler where name_key = v_key for update;
  if v_alt.umbenannt is not null and v_alt.umbenannt > now() - interval '60 seconds' then
    return json_build_object('ok', false, 'fehler', 'zu_schnell');
  end if;

  if v_neu_key = v_key then
    -- Nur andere Gross-/Kleinschreibung: Schluessel bleibt gleich.
    update spieler set name = v_neu, umbenannt = now() where name_key = v_key;
    update scores  set name = v_neu where name_key = v_key;
    return json_build_object('ok', true, 'name', v_neu);
  end if;

  -- Neuer Name frei? Dann anlegen, Eintraege umhaengen, alten Namen freigeben.
  -- aktualisiert bleibt unveraendert, damit die Sprungbremse nicht zurueckgesetzt wird.
  insert into spieler (name_key, name, token_hash, erstellt, umbenannt)
  values (v_neu_key, v_neu, v_alt.token_hash, v_alt.erstellt, now())
  on conflict (name_key) do nothing;
  if not found then
    return json_build_object('ok', false, 'fehler', 'name_vergeben');
  end if;

  update scores set name_key = v_neu_key, name = v_neu where name_key = v_key;
  delete from spieler where name_key = v_key;

  return json_build_object('ok', true, 'name', v_neu);
end;
$$;

revoke all on function public.name_aendern(text, text, text) from public;
grant execute on function public.name_aendern(text, text, text) to anon, authenticated;

-- Welche schon eingetragenen Namen fallen jetzt unter die Sperrliste? Zum Nachsehen
-- einzeln markieren und ausfuehren; loeschen geht dann mit
--   delete from public.spieler where name_key = '<name in klein>';  (nimmt die Eintraege mit)
-- select name from public.spieler where name_gesperrt(name) order by name;

-- Supabase soll die geaenderte Funktion sofort kennen.
notify pgrst, 'reload schema';
