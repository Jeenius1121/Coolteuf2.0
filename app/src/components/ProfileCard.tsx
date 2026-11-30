// Carte « profil » d'une personne : version swipe (compact) ou fiche complète défilante
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Chip } from '@/components/ui';
import { partyTypeLabel } from '@/lib/constants';
import { ageFrom, formatRating } from '@/lib/format';
import { colors, font, gradients, neonGlow, neonText, radius, spacing } from '@/lib/theme';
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
        <LinearGradient
          colors={[colors.surfaceAlt, colors.bg]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[StyleSheet.absoluteFill, styles.noPhoto]}
        >
          <View style={styles.noPhotoRing}>
            <Ionicons name="person" size={48} color={colors.secondary} />
          </View>
          <Text style={styles.noPhotoText}>PAS ENCORE DE PHOTO</Text>
        </LinearGradient>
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
    <View style={[styles.ratingPill, { borderColor: color, backgroundColor: color + '1A' }, neonGlow(color, 0.3)]}>
      <Text style={[styles.ratingLabel, { color }]}>{label}</Text>
      <View style={styles.ratingValueRow}>
        <Ionicons name="star" size={12} color={colors.star} />
        <Text style={styles.ratingValue}>{formatRating(avg, count)}</Text>
      </View>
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
      {profile.city ? (
        <View style={styles.cityRow}>
          <Ionicons name="location-sharp" size={14} color={colors.accent} />
          <Text style={styles.city}>{profile.city}</Text>
        </View>
      ) : null}
    </View>
  );
}

export function ProfileCard({ profile, compact = true }: { profile: ProfileStats; compact?: boolean }) {
  if (compact) {
    return (
      <View style={styles.card}>
        <PhotoCarousel photos={profile.photos} style={StyleSheet.absoluteFill} />
        <LinearGradient colors={gradients.cardFade} style={styles.overlayFade} pointerEvents="none" />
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
            <View style={styles.cityRow}>
              <Ionicons name="sparkles" size={12} color={colors.accent} />
              <Text style={styles.interestsLine} numberOfLines={1}>
                {profile.interests.join(' · ')}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    );
  }

  return (
    <ScrollView style={styles.full} contentContainerStyle={{ paddingBottom: spacing.xxl }}>
      <View>
        <PhotoCarousel photos={profile.photos} style={styles.fullCarousel} />
        <LinearGradient colors={gradients.cardFade} style={styles.fullFade} pointerEvents="none" />
      </View>
      <View style={styles.fullBody}>
        <NameLine profile={profile} big />

        <View style={styles.ratingsRow}>
          <RatingPill label="Note participant" avg={profile.participant_rating} count={profile.participant_rating_count} color={colors.primary} />
          <RatingPill label="Note organisateur" avg={profile.organizer_rating} count={profile.organizer_rating_count} color={colors.secondary} />
        </View>

        <View style={styles.laser} />

        <Text style={styles.sectionTitle}>À PROPOS</Text>
        <Text style={styles.fullBio}>{profile.bio || 'Pas encore de description.'}</Text>

        <Text style={styles.sectionTitle}>FÊTES PRÉFÉRÉES</Text>
        {profile.favorite_party_types.length > 0 ? (
          <View style={styles.chips}>
            {profile.favorite_party_types.map((t) => (
              <Chip key={t} label={partyTypeLabel(t)} />
            ))}
          </View>
        ) : (
          <Text style={styles.muted}>Pas encore renseigné.</Text>
        )}

        <Text style={styles.sectionTitle}>CENTRES D'INTÉRÊT</Text>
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
    borderColor: colors.primary + '88',
    ...neonGlow(colors.primary, 0.5),
  },
  carousel: { backgroundColor: colors.surfaceAlt, overflow: 'hidden' },
  noPhoto: { alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  noPhotoRing: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 1.5,
    borderColor: colors.secondary,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.secondary + '14',
    ...neonGlow(colors.secondary, 0.6),
  },
  noPhotoText: { color: colors.textMuted, fontSize: font.small, fontWeight: '700', letterSpacing: 2 },
  dots: { position: 'absolute', top: spacing.sm, left: spacing.sm, right: spacing.sm, flexDirection: 'row', gap: 4, zIndex: 2 },
  dot: { flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(247,242,255,0.25)' },
  dotActive: { backgroundColor: colors.accent, ...neonGlow(colors.accent, 0.6) },
  tapZones: { ...StyleSheet.absoluteFill, flexDirection: 'row' },
  tapZone: { flex: 1 },
  overlayFade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '70%' },
  overlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: spacing.lg,
    paddingTop: spacing.xl,
    gap: spacing.sm,
  },
  name: { color: colors.text, fontSize: 28, fontWeight: '900', letterSpacing: 0.5, ...neonText(colors.primary) },
  age: { fontWeight: '400', color: colors.text },
  cityRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  city: { color: colors.accent, fontSize: font.body, fontWeight: '600', letterSpacing: 0.5 },
  ratingsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  ratingPill: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
  },
  ratingLabel: { fontSize: 10, fontWeight: '900', textTransform: 'uppercase', letterSpacing: 1.5 },
  ratingValueRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  ratingValue: { color: colors.text, fontSize: font.small, fontWeight: '700' },
  bio: { color: colors.text, fontSize: font.body, lineHeight: 20 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  interestsLine: { color: colors.textMuted, fontSize: font.small },
  full: { flex: 1, backgroundColor: 'transparent' },
  fullCarousel: { width: '100%', aspectRatio: 3 / 4, maxHeight: 560 },
  fullFade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 140 },
  fullBody: { padding: spacing.lg, gap: spacing.sm, marginTop: -spacing.xxl },
  laser: { height: 1, backgroundColor: colors.primary, marginTop: spacing.md, opacity: 0.7, ...neonGlow(colors.primary, 0.6) },
  sectionTitle: {
    color: colors.text,
    fontSize: font.small,
    fontWeight: '900',
    letterSpacing: 3,
    marginTop: spacing.lg,
    ...neonText(colors.secondary),
  },
  fullBio: { color: colors.text, fontSize: font.body, lineHeight: 22 },
  muted: { color: colors.textMuted, fontSize: font.body },
});
