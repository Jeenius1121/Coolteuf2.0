// Carte de fête pour la pile de découverte (photos façon Tinder + infos publiques)
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useState, type ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PARTY_TYPES, partyTypeLabel } from '@/lib/constants';
import { formatPartyDate, formatRating } from '@/lib/format';
import { colors, font, gradients, neonGlow, neonText, radius, spacing } from '@/lib/theme';
import type { DiscoverParty } from '@/lib/types';

/** Pastille néon (contour lumineux + fond teinté). */
function NeonChip({ label, color, icon }: { label: string; color: string; icon?: ComponentProps<typeof Ionicons>['name'] }) {
  return (
    <View style={[styles.chip, { borderColor: color, backgroundColor: color + '26' }]}>
      {icon ? <Ionicons name={icon} size={13} color={color} /> : null}
      <Text style={[styles.chipText, neonText(color)]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function PartyCard({ party, onPressInfo }: { party: DiscoverParty; onPressInfo?: () => void }) {
  const photos = party.photos ?? [];
  const [index, setIndex] = useState(0);
  const current = photos[Math.min(index, Math.max(0, photos.length - 1))];
  const full = party.accepted_count >= party.max_guests;
  const emoji = PARTY_TYPES.find((t) => t.value === party.party_type)?.emoji ?? '🎉';

  const prev = () => setIndex((i) => Math.max(0, i - 1));
  const next = () => setIndex((i) => Math.min(photos.length - 1, i + 1));

  return (
    <View style={styles.root}>
      {current ? (
        <Image source={{ uri: current }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.placeholder]}>
          <View style={styles.blobA} />
          <View style={styles.blobB} />
          <Text style={styles.placeholderEmoji}>{emoji}</Text>
        </View>
      )}

      {/* Zones de tap pour naviguer entre les photos */}
      {photos.length > 1 ? (
        <View style={styles.tapZones}>
          <Pressable style={styles.tapZone} onPress={prev} accessibilityLabel="Photo précédente" />
          <Pressable style={styles.tapZone} onPress={next} accessibilityLabel="Photo suivante" />
        </View>
      ) : null}

      {photos.length > 1 ? (
        <View style={styles.bars} pointerEvents="none">
          {photos.map((p, i) => (
            <View key={`${p}-${i}`} style={[styles.bar, i === index && styles.barActive]} />
          ))}
        </View>
      ) : null}

      {/* Dégradé pour la lisibilité du texte */}
      <LinearGradient pointerEvents="none" colors={gradients.cardFade} locations={[0, 0.35, 0.8]} style={styles.shadeWrap} />
      <LinearGradient
        pointerEvents="none"
        colors={gradients.laser}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={styles.bottomLaser}
      />

      <Pressable style={styles.info} onPress={onPressInfo} disabled={!onPressInfo}>
        <View style={styles.row}>
          <NeonChip label={partyTypeLabel(party.party_type).toUpperCase()} color={colors.primary} icon="musical-notes" />
          <NeonChip label={`~${Math.max(1, Math.round(party.distance_km))} KM`} color={colors.accent} icon="navigate" />
          <NeonChip
            label={`${party.accepted_count}/${party.max_guests}${full ? ' · COMPLET' : ''}`}
            color={full ? colors.nope : colors.like}
            icon="people"
          />
          {party.min_age != null ? <NeonChip label={`${party.min_age}+`} color={colors.secondary} /> : null}
        </View>

        <Text style={styles.title} numberOfLines={2}>
          {party.title}
        </Text>

        <View style={styles.metaRow}>
          <Ionicons name="location-outline" size={15} color={colors.accent} />
          <Text style={styles.meta} numberOfLines={1}>
            {party.city || 'Ville inconnue'}
          </Text>
        </View>
        <View style={styles.metaRow}>
          <Ionicons name="calendar-outline" size={15} color={colors.primary} />
          <Text style={styles.meta} numberOfLines={1}>
            {formatPartyDate(party.starts_at)}
          </Text>
        </View>

        <View style={styles.orgaRow}>
          {party.organizer_photo ? (
            <Image source={{ uri: party.organizer_photo }} style={styles.avatar} contentFit="cover" />
          ) : (
            <View style={[styles.avatar, styles.avatarFallback]}>
              <Text style={styles.avatarLetter}>{(party.organizer_name || '?').charAt(0).toUpperCase()}</Text>
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={styles.orgaName} numberOfLines={1}>
              Orga : {party.organizer_name || 'Anonyme'}
            </Text>
            <Text style={styles.orgaRating} numberOfLines={1}>
              {formatRating(party.organizer_rating, party.organizer_rating_count)}
            </Text>
          </View>
          {onPressInfo ? (
            <Ionicons name="information-circle-outline" size={26} color={colors.accent} style={{ ...neonText(colors.accent), ...styles.more }} />
          ) : null}
        </View>

        {party.description ? (
          <Text style={styles.description} numberOfLines={3}>
            {party.description}
          </Text>
        ) : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  placeholder: { backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  blobA: {
    position: 'absolute',
    width: 360,
    height: 360,
    borderRadius: 180,
    backgroundColor: colors.primary,
    opacity: 0.3,
    top: -120,
    left: -140,
  },
  blobB: {
    position: 'absolute',
    width: 320,
    height: 320,
    borderRadius: 160,
    backgroundColor: colors.secondary,
    opacity: 0.4,
    bottom: -60,
    right: -120,
  },
  placeholderEmoji: { fontSize: 96, marginBottom: 160, ...neonText(colors.primary), textShadowRadius: 30 },
  tapZones: { ...StyleSheet.absoluteFill, flexDirection: 'row', bottom: '45%' },
  tapZone: { flex: 1 },
  bars: { position: 'absolute', top: spacing.sm, left: spacing.sm, right: spacing.sm, flexDirection: 'row', gap: 4 },
  bar: { flex: 1, height: 3, borderRadius: 2, backgroundColor: colors.text + '40' },
  barActive: { backgroundColor: colors.text, ...neonGlow(colors.accent, 0.5) },
  shadeWrap: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '70%' },
  bottomLaser: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 2, opacity: 0.9 },
  info: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: spacing.lg, gap: 6 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.xs },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
  },
  chipText: { color: colors.text, fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  title: { color: colors.text, fontSize: font.h1 + 2, fontWeight: '900', letterSpacing: 0.5, ...neonText(colors.primary), textShadowRadius: 16 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  meta: { flexShrink: 1, color: colors.text, fontSize: font.body, fontWeight: '600' },
  orgaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  avatar: { width: 38, height: 38, borderRadius: 19, borderWidth: 2, borderColor: colors.secondary },
  avatarFallback: { backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { color: colors.text, fontWeight: '800' },
  orgaName: { color: colors.text, fontSize: font.small, fontWeight: '700' },
  orgaRating: { color: colors.star, fontSize: font.small, fontWeight: '600' },
  more: { paddingHorizontal: spacing.xs },
  description: { color: colors.textMuted, fontSize: font.body, marginTop: spacing.xs },
});
