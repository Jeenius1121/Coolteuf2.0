// Carte de fête pour la pile de découverte (photos façon Tinder + infos publiques)
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PARTY_TYPES, partyTypeLabel } from '@/lib/constants';
import { formatPartyDate, formatRating } from '@/lib/format';
import { colors, font, radius, spacing } from '@/lib/theme';
import type { DiscoverParty } from '@/lib/types';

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

      {/* Dégradé simulé pour la lisibilité du texte */}
      <View pointerEvents="none" style={styles.shadeWrap}>
        <View style={[styles.shade, { opacity: 0.25 }]} />
        <View style={[styles.shade, { opacity: 0.5 }]} />
        <View style={[styles.shade, { opacity: 0.75 }]} />
        <View style={[styles.shade, { flex: 3, opacity: 0.9 }]} />
      </View>

      <Pressable style={styles.info} onPress={onPressInfo} disabled={!onPressInfo}>
        <View style={styles.row}>
          <View style={styles.typeChip}>
            <Text style={styles.typeChipText}>{partyTypeLabel(party.party_type)}</Text>
          </View>
          {party.min_age != null ? (
            <View style={styles.ageChip}>
              <Text style={styles.typeChipText}>{party.min_age}+</Text>
            </View>
          ) : null}
        </View>

        <Text style={styles.title} numberOfLines={2}>
          {party.title}
        </Text>

        <Text style={styles.meta} numberOfLines={1}>
          📍 {party.city || 'Ville inconnue'} · ~{Math.max(1, Math.round(party.distance_km))} km
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          🗓️ {formatPartyDate(party.starts_at)}
        </Text>
        <Text style={[styles.meta, full && { color: colors.nope }]} numberOfLines={1}>
          👥 {party.accepted_count}/{party.max_guests}
          {full ? ' · complet' : ''}
        </Text>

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
          {onPressInfo ? <Text style={styles.more}>ⓘ</Text> : null}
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
  root: { flex: 1, backgroundColor: colors.surface },
  placeholder: { backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  blobA: {
    position: 'absolute',
    width: 360,
    height: 360,
    borderRadius: 180,
    backgroundColor: colors.primary,
    opacity: 0.35,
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
  placeholderEmoji: { fontSize: 96, marginBottom: 160 },
  tapZones: { ...StyleSheet.absoluteFill, flexDirection: 'row', bottom: '45%' },
  tapZone: { flex: 1 },
  bars: { position: 'absolute', top: spacing.sm, left: spacing.sm, right: spacing.sm, flexDirection: 'row', gap: 4 },
  bar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.35)' },
  barActive: { backgroundColor: '#fff' },
  shadeWrap: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '60%' },
  shade: { flex: 1, backgroundColor: colors.bg },
  info: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: spacing.lg, gap: 4 },
  row: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.xs },
  typeChip: {
    backgroundColor: 'rgba(124,92,255,0.85)',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
  },
  ageChip: { backgroundColor: 'rgba(255,61,127,0.85)', borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: 4 },
  typeChipText: { color: '#fff', fontSize: font.small, fontWeight: '700' },
  title: { color: colors.text, fontSize: font.h1, fontWeight: '900' },
  meta: { color: colors.text, fontSize: font.body, fontWeight: '600' },
  orgaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  avatar: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: colors.secondary },
  avatarFallback: { backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { color: colors.text, fontWeight: '800' },
  orgaName: { color: colors.text, fontSize: font.small, fontWeight: '700' },
  orgaRating: { color: colors.star, fontSize: font.small, fontWeight: '600' },
  more: { color: colors.textMuted, fontSize: 24, paddingHorizontal: spacing.xs },
  description: { color: colors.textMuted, fontSize: font.body, marginTop: spacing.xs },
});
