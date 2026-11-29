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
  score       bigint not null check (score > 0),
  aktualisiert timestamptz not null default now(),
  primary key (game, name_key)
);

create index if not exists scores_rangliste on public.scores (game, score desc);

-- Welche Spiele in die Rangliste duerfen, und der hoechste Wert, der ueberhaupt moeglich ist.
create table if not exists public.spiel_grenzen (
  game      text primary key,
  max_score bigint not null
);

insert into public.spiel_grenzen (game, max_score) values
  ('breakout', 1080),    -- 108 Ziegel in 4 Levels, je 10 Punkte
  ('tetris',   9999999)  -- grosszuegig, eine echte Partie bleibt weit darunter
on conflict (game) do nothing;

-- Woerter, die in keinem Namen vorkommen duerfen (Teilwort-Vergleich, Kleinbuchstaben).
-- Im Dashboard unter "Table Editor" beliebig ergaenzen.
create table if not exists public.gesperrte_woerter (
  wort text primary key
);

insert into public.gesperrte_woerter (wort) values
  ('admin'), ('hitler'), ('nazi'), ('fick'), ('fuck'), ('hure'), ('nigg'), ('schwuchtel'), ('wichser')
on conflict (wort) do nothing;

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

-- Antwort immer als JSON: {"ok": true, "rang": 3, "bestwert": 1200}
-- oder {"ok": false, "fehler": "<code>"}. Die Codes uebersetzt src/shell/leaderboard.ts.
create or replace function public.submit_score(
  p_game  text,
  p_name  text,
  p_token text,
  p_score bigint
) returns json
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_name     text := btrim(coalesce(p_name, ''));
  v_key      text := lower(btrim(coalesce(p_name, '')));
  v_hash     text;
  v_max      bigint;
  v_besitzer text;
  v_alt      record;
  v_best     bigint;
  v_rang     bigint;
begin
  -- Spiel bekannt? Wert im moeglichen Bereich?
  select max_score into v_max from spiel_grenzen where game = p_game;
  if v_max is null then
    return json_build_object('ok', false, 'fehler', 'spiel');
  end if;
  if p_score is null or p_score <= 0 or p_score > v_max then
    return json_build_object('ok', false, 'fehler', 'wert');
  end if;

  -- Name: 3 bis 16 Zeichen, Buchstaben (auch Umlaute), Ziffern, Unterstrich.
  if v_name !~ '^[A-Za-z0-9_ÄÖÜäöüß]{3,16}$' then
    return json_build_object('ok', false, 'fehler', 'name');
  end if;
  if exists (select 1 from gesperrte_woerter where position(wort in v_key) > 0) then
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

  -- Nur ein Eintrag alle 10 Sekunden pro Name und Spiel.
  select score, aktualisiert into v_alt from scores where game = p_game and name_key = v_key;
  if found and v_alt.aktualisiert > now() - interval '10 seconds' then
    return json_build_object('ok', false, 'fehler', 'zu_schnell');
  end if;

  -- Nur besser ersetzt schlechter.
  insert into scores (game, name_key, name, score)
  values (p_game, v_key, v_name, p_score)
  on conflict (game, name_key) do update
    set score = greatest(scores.score, excluded.score),
        name = excluded.name,
        aktualisiert = now();

  select score into v_best from scores where game = p_game and name_key = v_key;
  select count(*) + 1 into v_rang from scores where game = p_game and score > v_best;

  return json_build_object('ok', true, 'rang', v_rang, 'bestwert', v_best);
end;
$$;

revoke all on function public.submit_score(text, text, text, bigint) from public;
grant execute on function public.submit_score(text, text, text, bigint) to anon, authenticated;
