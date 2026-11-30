// Carte « profil » d'une personne : version swipe (compact) ou fiche complète défilante
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Chip } from '@/components/ui';
import { partyTypeLabel } from '@/lib/constants';
import { ageFrom, formatRating } from '@/lib/format';
import { colors, font, radius, spacing } from '@/lib/theme';
import type { ProfileStats } from '@/lib/types';

/** Carrousel de photos : tape à gauche / à droite pour changer de photo */
function PhotoCarousel({ photos, style }: { photos: string[]; style?: object }) {
  const [index, setIndex] = useState(0);
  const count = photos.length;
  const current = count > 0 ? photos[Math.min(index, count - 1)] : null;

  return (
    <View style={[styles.carousel, style]}>
      {current ? (
        <Image source={{ uri: current }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.noPhoto]}>
          <Text style={styles.noPhotoEmoji}>🙂</Text>
          <Text style={styles.noPhotoText}>Pas encore de photo</Text>
        </View>
      )}

      {count > 1 ? (
        <>
          <View style={styles.dots} pointerEvents="none">
            {photos.map((p, i) => (
              <View key={`${p}-${i}`} style={[styles.dot, i === index && styles.dotActive]} />
            ))}
          </View>
          <View style={styles.tapZones}>
            <Pressable
              accessibilityLabel="Photo précédente"
              style={styles.tapZone}
              onPress={() => setIndex((i) => Math.max(0, i - 1))}
            />
            <Pressable
              accessibilityLabel="Photo suivante"
              style={styles.tapZone}
              onPress={() => setIndex((i) => Math.min(count - 1, i + 1))}
            />
          </View>
        </>
      ) : null}
    </View>
  );
}

function RatingPill({ label, avg, count, color }: { label: string; avg: number | null; count: number; color: string }) {
  return (
    <View style={[styles.ratingPill, { borderColor: color }]}>
      <Text style={[styles.ratingLabel, { color }]}>{label}</Text>
      <Text style={styles.ratingValue}>{formatRating(avg, count)}</Text>
    </View>
  );
}

function NameLine({ profile, big }: { profile: ProfileStats; big?: boolean }) {
  const age = ageFrom(profile.birth_date);
  return (
    <View style={{ gap: 2 }}>
      <Text style={[styles.name, big && { fontSize: font.h1 }]} numberOfLines={1}>
        {profile.display_name || 'Sans nom'}
        {age != null ? <Text style={styles.age}>, {age}</Text> : null}
      </Text>
      {profile.city ? <Text style={styles.city}>📍 {profile.city}</Text> : null}
    </View>
  );
}

export function ProfileCard({ profile, compact = true }: { profile: ProfileStats; compact?: boolean }) {
  if (compact) {
    return (
      <View style={styles.card}>
        <PhotoCarousel photos={profile.photos} style={StyleSheet.absoluteFill} />
        <View style={styles.overlay} pointerEvents="none">
          <NameLine profile={profile} />
          <View style={styles.ratingsRow}>
            <RatingPill label="Participant" avg={profile.participant_rating} count={profile.participant_rating_count} color={colors.primary} />
            <RatingPill label="Orga" avg={profile.organizer_rating} count={profile.organizer_rating_count} color={colors.secondary} />
          </View>
          {profile.bio ? (
            <Text style={styles.bio} numberOfLines={3}>
              {profile.bio}
            </Text>
          ) : null}
          {profile.favorite_party_types.length > 0 ? (
            <View style={styles.chips}>
              {profile.favorite_party_types.slice(0, 4).map((t) => (
                <Chip key={t} label={partyTypeLabel(t)} />
              ))}
            </View>
          ) : null}
          {profile.interests.length > 0 ? (
            <Text style={styles.interestsLine} numberOfLines={1}>
              ✨ {profile.interests.join(' · ')}
            </Text>
          ) : null}
        </View>
      </View>
    );
  }

  return (
    <ScrollView style={styles.full} contentContainerStyle={{ paddingBottom: spacing.xxl }}>
      <PhotoCarousel photos={profile.photos} style={styles.fullCarousel} />
      <View style={styles.fullBody}>
        <NameLine profile={profile} big />

        <View style={styles.ratingsRow}>
          <RatingPill label="Note participant" avg={profile.participant_rating} count={profile.participant_rating_count} color={colors.primary} />
          <RatingPill label="Note organisateur" avg={profile.organizer_rating} count={profile.organizer_rating_count} color={colors.secondary} />
        </View>

        <Text style={styles.sectionTitle}>À propos</Text>
        <Text style={styles.fullBio}>{profile.bio || 'Pas encore de description.'}</Text>

        <Text style={styles.sectionTitle}>Fêtes préférées</Text>
        {profile.favorite_party_types.length > 0 ? (
          <View style={styles.chips}>
            {profile.favorite_party_types.map((t) => (
              <Chip key={t} label={partyTypeLabel(t)} />
            ))}
          </View>
        ) : (
          <Text style={styles.muted}>Pas encore renseigné.</Text>
        )}

        <Text style={styles.sectionTitle}>Centres d'intérêt</Text>
        {profile.interests.length > 0 ? (
          <View style={styles.chips}>
            {profile.interests.map((t) => (
              <Chip key={t} label={t} />
            ))}
          </View>
        ) : (
          <Text style={styles.muted}>Pas encore renseigné.</Text>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  carousel: { backgroundColor: colors.surfaceAlt, overflow: 'hidden' },
  noPhoto: { alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  noPhotoEmoji: { fontSize: 56 },
  noPhotoText: { color: colors.textMuted, fontSize: font.body },
  dots: { position: 'absolute', top: spacing.sm, left: spacing.sm, right: spacing.sm, flexDirection: 'row', gap: 4, zIndex: 2 },
  dot: { flex: 1, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.35)' },
  dotActive: { backgroundColor: '#fff' },
  tapZones: { ...StyleSheet.absoluteFill, flexDirection: 'row' },
  tapZone: { flex: 1 },
  overlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: spacing.lg,
    paddingTop: spacing.xl,
    gap: spacing.sm,
    backgroundColor: 'rgba(14,11,22,0.78)',
  },
  name: { color: colors.text, fontSize: 26, fontWeight: '800' },
  age: { fontWeight: '400' },
  city: { color: colors.textMuted, fontSize: font.body },
  ratingsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  ratingPill: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    backgroundColor: 'rgba(0,0,0,0.25)',
  },
  ratingLabel: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase' },
  ratingValue: { color: colors.star, fontSize: font.small, fontWeight: '700' },
  bio: { color: colors.text, fontSize: font.body, lineHeight: 20 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  interestsLine: { color: colors.textMuted, fontSize: font.small },
  full: { flex: 1, backgroundColor: colors.bg },
  fullCarousel: { width: '100%', aspectRatio: 3 / 4, maxHeight: 560 },
  fullBody: { padding: spacing.lg, gap: spacing.sm },
  sectionTitle: { color: colors.text, fontSize: font.title, fontWeight: '800', marginTop: spacing.lg },
  fullBio: { color: colors.text, fontSize: font.body, lineHeight: 22 },
  muted: { color: colors.textMuted, fontSize: font.body },
});
