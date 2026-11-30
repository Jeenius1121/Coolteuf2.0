-- =====================================================================
-- Cool — schéma initial
-- À exécuter une fois dans Supabase : Dashboard → SQL Editor → coller → Run
-- =====================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------
-- Profils
-- ---------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 40),
  birth_date date,
  bio text not null default '' check (char_length(bio) <= 500),
  photos text[] not null default '{}',               -- URLs publiques (bucket "avatars")
  favorite_party_types text[] not null default '{}', -- valeurs de PARTY_TYPES (src/lib/constants.ts)
  interests text[] not null default '{}',
  city text not null default '',
  created_at timestamptz not null default now()
);

-- Création automatique du profil à l'inscription
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''));
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- Fêtes (partie PUBLIQUE : position approximative uniquement)
-- ---------------------------------------------------------------------
create table public.parties (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 3 and 80),
  description text not null default '' check (char_length(description) <= 2000),
  party_type text not null,
  photos text[] not null default '{}',               -- URLs publiques (bucket "party-photos")
  city text not null,
  approx_lat double precision not null,              -- arrondi (~2 km) côté serveur
  approx_lng double precision not null,
  starts_at timestamptz not null,
  ends_at timestamptz,
  max_guests int not null check (max_guests between 1 and 10000),
  min_age int check (min_age between 16 and 99),
  status text not null default 'open' check (status in ('open', 'closed', 'cancelled')),
  created_at timestamptz not null default now()
);
create index parties_starts_at_idx on public.parties (starts_at);

-- Arrondit la position publique : impossible de retrouver l'adresse exacte
create function public.round_party_position() returns trigger
language plpgsql as $$
begin
  new.approx_lat := round(new.approx_lat::numeric, 2)::double precision;
  new.approx_lng := round(new.approx_lng::numeric, 2)::double precision;
  return new;
end $$;

create trigger parties_round_position
  before insert or update of approx_lat, approx_lng on public.parties
  for each row execute function public.round_party_position();

-- Co-organisateurs (le créateur y est ajouté automatiquement)
create table public.party_organizers (
  party_id uuid not null references public.parties (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (party_id, user_id)
);

create function public.add_creator_as_organizer() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.party_organizers (party_id, user_id) values (new.id, new.creator_id)
  on conflict do nothing;
  insert into public.party_secrets (party_id) values (new.id) on conflict do nothing;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Infos PRIVÉES : visibles uniquement par les organisateurs et les acceptés
-- ---------------------------------------------------------------------
create table public.party_secrets (
  party_id uuid primary key references public.parties (id) on delete cascade,
  address text not null default '',
  exact_lat double precision,
  exact_lng double precision,
  private_details text not null default '' check (char_length(private_details) <= 3000) -- digicode, étage, quoi apporter…
);

create trigger parties_add_creator
  after insert on public.parties
  for each row execute function public.add_creator_as_organizer();

-- ---------------------------------------------------------------------
-- Swipes des participants et candidatures
-- ---------------------------------------------------------------------
create table public.party_swipes (
  user_id uuid not null references public.profiles (id) on delete cascade,
  party_id uuid not null references public.parties (id) on delete cascade,
  liked boolean not null,
  created_at timestamptz not null default now(),
  primary key (user_id, party_id)
);

create table public.applications (
  party_id uuid not null references public.parties (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references public.profiles (id),
  primary key (party_id, user_id)
);
create index applications_user_idx on public.applications (user_id);

-- ---------------------------------------------------------------------
-- Chat de groupe et messages privés
-- ---------------------------------------------------------------------
create table public.messages (
  id bigint generated always as identity primary key,
  party_id uuid not null references public.parties (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index messages_party_idx on public.messages (party_id, created_at);

create table public.direct_messages (
  id bigint generated always as identity primary key,
  party_id uuid not null references public.parties (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  check (sender_id <> recipient_id)
);
create index direct_messages_conv_idx on public.direct_messages (party_id, sender_id, recipient_id, created_at);

-- ---------------------------------------------------------------------
-- Notes (1 à 5) : participant → organisateur, organisateur → participant
-- ---------------------------------------------------------------------
create table public.ratings (
  id bigint generated always as identity primary key,
  party_id uuid not null references public.parties (id) on delete cascade,
  rater_id uuid not null references public.profiles (id) on delete cascade,
  ratee_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('organizer', 'participant')), -- rôle de la personne NOTÉE
  score int not null check (score between 1 and 5),
  comment text not null default '' check (char_length(comment) <= 500),
  created_at timestamptz not null default now(),
  unique (party_id, rater_id, ratee_id, role),
  check (rater_id <> ratee_id)
);
create index ratings_ratee_idx on public.ratings (ratee_id, role);

-- =====================================================================
-- Fonctions d'aide (security definer : évitent la récursion RLS)
-- =====================================================================
create function public.is_organizer(p_party uuid, p_user uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from party_organizers where party_id = p_party and user_id = p_user);
$$;

-- Ne répond que pour soi-même ou pour un membre de la fête (sinon la liste
-- des acceptés serait devinable par n'importe qui)
create function public.is_accepted(p_party uuid, p_user uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from applications
                 where party_id = p_party and user_id = p_user and status = 'accepted')
     and (p_user = auth.uid()
          or exists (select 1 from party_organizers where party_id = p_party and user_id = auth.uid())
          or exists (select 1 from applications
                     where party_id = p_party and user_id = auth.uid() and status = 'accepted'));
$$;

-- Membre = organisateur OU participant accepté
create function public.is_member(p_party uuid, p_user uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_organizer(p_party, p_user) or public.is_accepted(p_party, p_user);
$$;

create function public.accepted_count(p_party uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from applications where party_id = p_party and status = 'accepted';
$$;

-- ---------------------------------------------------------------------
-- Statistiques publiques des profils (notes participant / organisateur)
-- ---------------------------------------------------------------------
-- Vue publique : expose l'âge, jamais la date de naissance exacte.
-- (La table profiles elle-même n'est lisible que par son propriétaire.)
create view public.profile_stats as
select
  p.id,
  p.display_name,
  date_part('year', age(p.birth_date))::int as age,
  p.bio,
  p.photos,
  p.favorite_party_types,
  p.interests,
  p.city,
  (select round(avg(score)::numeric, 2) from ratings r where r.ratee_id = p.id and r.role = 'participant') as participant_rating,
  (select count(*)::int from ratings r where r.ratee_id = p.id and r.role = 'participant') as participant_rating_count,
  (select round(avg(score)::numeric, 2) from ratings r where r.ratee_id = p.id and r.role = 'organizer') as organizer_rating,
  (select count(*)::int from ratings r where r.ratee_id = p.id and r.role = 'organizer') as organizer_rating_count
from profiles p;

-- ---------------------------------------------------------------------
-- Swipe participant : enregistre le choix et crée la candidature si like
-- ---------------------------------------------------------------------
create function public.swipe_party(p_party uuid, p_liked boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if public.is_organizer(p_party) then raise exception 'cannot swipe own party'; end if;
  if p_liked and not exists (
       select 1 from parties
        where id = p_party and status = 'open' and starts_at > now()
          and public.accepted_count(id) < max_guests) then
    raise exception 'party not open for applications';
  end if;
  if p_liked and exists (select 1 from applications
                          where party_id = p_party and user_id = auth.uid() and status = 'rejected') then
    raise exception 'application already rejected';
  end if;

  insert into party_swipes (user_id, party_id, liked) values (auth.uid(), p_party, p_liked)
  on conflict (user_id, party_id) do update set liked = excluded.liked, created_at = now();

  if p_liked then
    insert into applications (party_id, user_id) values (p_party, auth.uid())
    on conflict do nothing;
  else
    delete from applications where party_id = p_party and user_id = auth.uid() and status = 'pending';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Décision organisateur : accepter / refuser un candidat
-- ---------------------------------------------------------------------
create function public.decide_application(p_party uuid, p_user uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_max int;
begin
  if not public.is_organizer(p_party) then raise exception 'not an organizer of this party'; end if;

  if p_accept then
    select max_guests into v_max from parties where id = p_party for update;
    if public.accepted_count(p_party) >= v_max then raise exception 'party is full'; end if;
  end if;

  update applications
     set status = case when p_accept then 'accepted' else 'rejected' end,
         decided_at = now(),
         decided_by = auth.uid()
   where party_id = p_party and user_id = p_user and status = 'pending';

  if not found then raise exception 'no pending application'; end if;
end $$;

-- ---------------------------------------------------------------------
-- Découverte : fêtes autour de moi, filtrées, non encore swipées
-- ---------------------------------------------------------------------
create function public.discover_parties(
  p_lat double precision,
  p_lng double precision,
  p_radius_km double precision default 30,
  p_types text[] default null,
  p_min_organizer_rating numeric default null,
  p_limit int default 20
) returns table (
  id uuid,
  creator_id uuid,
  title text,
  description text,
  party_type text,
  photos text[],
  city text,
  starts_at timestamptz,
  ends_at timestamptz,
  max_guests int,
  min_age int,
  accepted_count int,
  distance_km int,
  organizer_name text,
  organizer_photo text,
  organizer_rating numeric,
  organizer_rating_count int
)
language sql stable security definer set search_path = public as $$
  with candidates as (
    select pa.*,
           -- Haversine (km)
           2 * 6371 * asin(sqrt(
             power(sin(radians(pa.approx_lat - p_lat) / 2), 2) +
             cos(radians(p_lat)) * cos(radians(pa.approx_lat)) *
             power(sin(radians(pa.approx_lng - p_lng) / 2), 2)
           )) as dist
      from parties pa
     where pa.status = 'open'
       and pa.starts_at > now()
       and not public.is_organizer(pa.id, auth.uid())
       and not exists (select 1 from party_swipes s where s.party_id = pa.id and s.user_id = auth.uid())
       and (p_types is null or cardinality(p_types) = 0 or pa.party_type = any (p_types))
  )
  select c.id, c.creator_id, c.title, c.description, c.party_type, c.photos, c.city,
         c.starts_at, c.ends_at, c.max_guests, c.min_age,
         public.accepted_count(c.id) as accepted_count,
         greatest(1, ceil(c.dist))::int as distance_km,
         ps.display_name, ps.photos[1], ps.organizer_rating, ps.organizer_rating_count
    from candidates c
    join profile_stats ps on ps.id = c.creator_id
   where c.dist <= p_radius_km
     and public.accepted_count(c.id) < c.max_guests
     and (p_min_organizer_rating is null
          or coalesce(ps.organizer_rating, 0) >= p_min_organizer_rating)
   order by c.starts_at asc, c.dist asc
   limit least(greatest(p_limit, 1), 50);
$$;

-- ---------------------------------------------------------------------
-- Candidats en attente d'une fête (réservé aux organisateurs)
-- ---------------------------------------------------------------------
create function public.pending_applicants(p_party uuid) returns setof public.profile_stats
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_organizer(p_party) then raise exception 'not an organizer of this party'; end if;
  return query
    select ps.* from applications a
      join profile_stats ps on ps.id = a.user_id
     where a.party_id = p_party and a.status = 'pending'
     order by a.created_at asc;
end $$;

-- Ajouter un co-organisateur (par un organisateur existant)
create function public.add_co_organizer(p_party uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_organizer(p_party) then raise exception 'not an organizer of this party'; end if;
  insert into party_organizers (party_id, user_id) values (p_party, p_user) on conflict do nothing;
  delete from applications where party_id = p_party and user_id = p_user;
end $$;

-- =====================================================================
-- Row Level Security
-- =====================================================================
alter table public.profiles enable row level security;
alter table public.parties enable row level security;
alter table public.party_organizers enable row level security;
alter table public.party_secrets enable row level security;
alter table public.party_swipes enable row level security;
alter table public.applications enable row level security;
alter table public.messages enable row level security;
alter table public.direct_messages enable row level security;
alter table public.ratings enable row level security;

-- profiles : lecture par tout utilisateur connecté, écriture par soi-même
create policy "profiles read own" on public.profiles for select to authenticated using (id = auth.uid());
create policy "profiles update self" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- parties : infos publiques lisibles par tous les connectés
create policy "parties read" on public.parties for select to authenticated using (true);
create policy "parties insert" on public.parties for insert to authenticated
  with check (creator_id = auth.uid());
create policy "parties update by organizers" on public.parties for update to authenticated
  using (public.is_organizer(id)) with check (public.is_organizer(id));
create policy "parties delete by creator" on public.parties for delete to authenticated
  using (creator_id = auth.uid());

-- organisateurs : lisibles par tous (pour les badges dans le chat)
create policy "organizers read" on public.party_organizers for select to authenticated using (true);

-- secrets : UNIQUEMENT organisateurs et acceptés
create policy "secrets read members" on public.party_secrets for select to authenticated
  using (public.is_member(party_id));
create policy "secrets update organizers" on public.party_secrets for update to authenticated
  using (public.is_organizer(party_id)) with check (public.is_organizer(party_id));

-- swipes : chacun voit les siens (écriture via swipe_party)
create policy "swipes read own" on public.party_swipes for select to authenticated
  using (user_id = auth.uid());

-- candidatures : le candidat voit la sienne, les organisateurs voient celles de leur fête
-- les membres voient la liste des acceptés (pour le chat)
create policy "applications read" on public.applications for select to authenticated
  using (user_id = auth.uid()
         or public.is_organizer(party_id)
         or (status = 'accepted' and public.is_member(party_id)));
create policy "applications withdraw own" on public.applications for delete to authenticated
  using (user_id = auth.uid() and status in ('pending', 'accepted'));

-- chat de groupe : membres seulement
create policy "messages read members" on public.messages for select to authenticated
  using (public.is_member(party_id));
create policy "messages insert members" on public.messages for insert to authenticated
  with check (sender_id = auth.uid() and public.is_member(party_id));

-- messages privés : seulement entre un membre et un organisateur de la même fête
create policy "dm read own" on public.direct_messages for select to authenticated
  using (sender_id = auth.uid() or recipient_id = auth.uid());
create policy "dm insert member-organizer" on public.direct_messages for insert to authenticated
  with check (
    sender_id = auth.uid()
    and public.is_member(party_id, sender_id)
    and public.is_member(party_id, recipient_id)
    and (public.is_organizer(party_id, sender_id) or public.is_organizer(party_id, recipient_id))
  );

-- notes : lisibles par tous ; on ne note que dans le bon sens, une fois la fête commencée
create policy "ratings read" on public.ratings for select to authenticated using (true);
create policy "ratings insert" on public.ratings for insert to authenticated
  with check (
    rater_id = auth.uid()
    and exists (select 1 from public.parties pa where pa.id = party_id and pa.starts_at <= now())
    and (
      (role = 'organizer' and public.is_accepted(party_id, rater_id) and public.is_organizer(party_id, ratee_id))
      or
      (role = 'participant' and public.is_organizer(party_id, rater_id) and public.is_accepted(party_id, ratee_id))
    )
  );
create policy "ratings update own" on public.ratings for update to authenticated
  using (rater_id = auth.uid()) with check (rater_id = auth.uid());

-- Une note existante ne peut changer que de score / commentaire
create function public.ratings_freeze_keys() returns trigger language plpgsql as $$
begin
  if new.party_id is distinct from old.party_id or new.rater_id is distinct from old.rater_id
     or new.ratee_id is distinct from old.ratee_id or new.role is distinct from old.role then
    raise exception 'only score/comment can change';
  end if;
  return new;
end $$;
create trigger ratings_freeze_keys before update on public.ratings
  for each row execute function public.ratings_freeze_keys();

-- Fonctions exposées à l'API
grant execute on function public.swipe_party(uuid, boolean) to authenticated;
grant execute on function public.decide_application(uuid, uuid, boolean) to authenticated;
grant execute on function public.discover_parties(double precision, double precision, double precision, text[], numeric, int) to authenticated;
grant execute on function public.pending_applicants(uuid) to authenticated;
grant execute on function public.add_co_organizer(uuid, uuid) to authenticated;
grant execute on function public.is_member(uuid, uuid) to authenticated;
grant execute on function public.is_organizer(uuid, uuid) to authenticated;
grant execute on function public.accepted_count(uuid) to authenticated;
-- (Postgres donne EXECUTE à PUBLIC par défaut : on le retire pour les RPC sensibles)
revoke execute on function public.swipe_party(uuid, boolean) from public, anon;
revoke execute on function public.decide_application(uuid, uuid, boolean) from public, anon;
revoke execute on function public.discover_parties(double precision, double precision, double precision, text[], numeric, int) from public, anon;
revoke execute on function public.pending_applicants(uuid) from public, anon;
revoke execute on function public.add_co_organizer(uuid, uuid) from public, anon;

-- Droits sur les tables (la RLS s'applique en plus). Rien pour anon.
revoke all on all tables in schema public from anon;
grant select on all tables in schema public to authenticated;
grant insert on public.parties, public.messages, public.direct_messages, public.ratings to authenticated;
grant update on public.profiles, public.party_secrets, public.ratings to authenticated;
grant delete on public.parties, public.applications to authenticated;
-- parties : impossible de modifier creator_id (usurpation d'organisateur)
revoke update on public.parties from authenticated;
grant update (title, description, party_type, photos, city, approx_lat, approx_lng,
              starts_at, ends_at, max_guests, min_age, status) on public.parties to authenticated;

-- =====================================================================
-- Temps réel (chat)
-- =====================================================================
alter publication supabase_realtime add table public.messages;
alter publication supabase_realtime add table public.direct_messages;
alter publication supabase_realtime add table public.applications;

-- =====================================================================
-- Stockage des photos (lecture publique, écriture dans son propre dossier)
-- Chemin attendu : <user_id>/<nom-fichier>
-- =====================================================================
insert into storage.buckets (id, name, public) values ('avatars', 'avatars', true) on conflict do nothing;
insert into storage.buckets (id, name, public) values ('party-photos', 'party-photos', true) on conflict do nothing;

create policy "photos read" on storage.objects for select
  using (bucket_id in ('avatars', 'party-photos'));
create policy "photos upload own folder" on storage.objects for insert to authenticated
  with check (bucket_id in ('avatars', 'party-photos') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "photos delete own" on storage.objects for delete to authenticated
  using (bucket_id in ('avatars', 'party-photos') and (storage.foldername(name))[1] = auth.uid()::text);
