export const PARTY_TYPES = [
  { value: 'house', label: 'Soirée appart', emoji: '🏠' },
  { value: 'techno', label: 'Techno / Électro', emoji: '🎧' },
  { value: 'rap', label: 'Rap / Hip-hop', emoji: '🎤' },
  { value: 'student', label: 'Soirée étudiante', emoji: '🎓' },
  { value: 'birthday', label: 'Anniversaire', emoji: '🎂' },
  { value: 'themed', label: 'Soirée à thème', emoji: '🎭' },
  { value: 'chill', label: 'Chill / Apéro', emoji: '🍹' },
  { value: 'outdoor', label: 'Plein air', emoji: '🌳' },
  { value: 'boardgames', label: 'Jeux de société', emoji: '🎲' },
  { value: 'karaoke', label: 'Karaoké', emoji: '🎶' },
  { value: 'pool', label: 'Pool party', emoji: '🏊' },
  { value: 'other', label: 'Autre', emoji: '✨' },
] as const;

export type PartyTypeValue = (typeof PARTY_TYPES)[number]['value'];

export function partyTypeLabel(value: string): string {
  const t = PARTY_TYPES.find((p) => p.value === value);
  return t ? `${t.emoji} ${t.label}` : value;
}

export const DEFAULT_FILTERS = {
  radiusKm: 30,
  partyTypes: [] as string[],
  minOrganizerRating: null as number | null,
};

export const STORAGE_BUCKETS = {
  avatars: 'avatars',
  partyPhotos: 'party-photos',
} as const;

export const MAX_PHOTOS = 6;
