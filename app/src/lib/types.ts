// Types partagés — reflètent supabase/migrations/0001_init.sql

export type PartyStatus = 'open' | 'closed' | 'cancelled';
export type ApplicationStatus = 'pending' | 'accepted' | 'rejected';
export type RatingRole = 'organizer' | 'participant'; // rôle de la personne NOTÉE

/** Ligne de la table profiles */
export interface Profile {
  id: string;
  display_name: string;
  birth_date: string | null; // 'YYYY-MM-DD'
  bio: string;
  photos: string[];
  favorite_party_types: string[];
  interests: string[];
  city: string;
  created_at: string;
}

/** Ligne de la vue profile_stats (profil public + notes) */
export interface ProfileStats {
  id: string;
  display_name: string;
  age: number | null; // la date de naissance exacte n'est jamais exposée aux autres
  bio: string;
  photos: string[];
  favorite_party_types: string[];
  interests: string[];
  city: string;
  participant_rating: number | null;
  participant_rating_count: number;
  organizer_rating: number | null;
  organizer_rating_count: number;
}

/** Ligne de la table parties (infos publiques) */
export interface Party {
  id: string;
  creator_id: string;
  title: string;
  description: string;
  party_type: string;
  photos: string[];
  city: string;
  approx_lat: number;
  approx_lng: number;
  starts_at: string;
  ends_at: string | null;
  max_guests: number;
  min_age: number | null;
  status: PartyStatus;
  created_at: string;
}

/** Ligne de la table party_secrets (infos privées) */
export interface PartySecrets {
  party_id: string;
  address: string;
  exact_lat: number | null;
  exact_lng: number | null;
  private_details: string;
}

/** Ligne renvoyée par rpc('discover_parties') */
export interface DiscoverParty {
  id: string;
  creator_id: string;
  title: string;
  description: string;
  party_type: string;
  photos: string[];
  city: string;
  starts_at: string;
  ends_at: string | null;
  max_guests: number;
  min_age: number | null;
  accepted_count: number;
  distance_km: number;
  organizer_name: string;
  organizer_photo: string | null;
  organizer_rating: number | null;
  organizer_rating_count: number;
}

export interface Application {
  party_id: string;
  user_id: string;
  status: ApplicationStatus;
  created_at: string;
  decided_at: string | null;
  decided_by: string | null;
}

export interface Message {
  id: number;
  party_id: string;
  sender_id: string;
  body: string;
  created_at: string;
}

export interface DirectMessage {
  id: number;
  party_id: string;
  sender_id: string;
  recipient_id: string;
  body: string;
  created_at: string;
}

export interface Rating {
  id: number;
  party_id: string;
  rater_id: string;
  ratee_id: string;
  role: RatingRole;
  score: number;
  comment: string;
  created_at: string;
}

/** Filtres de découverte (stockés localement) */
export interface DiscoveryFilters {
  radiusKm: number;          // 1..200
  partyTypes: string[];      // vide = tous
  minOrganizerRating: number | null; // null = pas de minimum
}
