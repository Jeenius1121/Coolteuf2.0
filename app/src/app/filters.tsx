// Modal des filtres de découverte
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Chip, Screen, SectionTitle } from '@/components/ui';
import { PARTY_TYPES } from '@/lib/constants';
import { defaultFilters, useFilters } from '@/lib/filters';
import { colors, font, neonGlow, neonText, spacing } from '@/lib/theme';
import type { DiscoveryFilters } from '@/lib/types';

const RADIUS_PRESETS = [5, 10, 25, 50, 100, 200];
const RATING_OPTIONS: { label: string; value: number | null }[] = [
  { label: 'Tous', value: null },
  { label: '3+ ★', value: 3 },
  { label: '3,5+ ★', value: 3.5 },
  { label: '4+ ★', value: 4 },
  { label: '4,5+ ★', value: 4.5 },
];
const MIN_RADIUS = 1;
const MAX_RADIUS = 200;

function stepFor(r: number): number {
  if (r < 10) return 1;
  if (r < 50) return 5;
  return 10;
}

export default function FiltersScreen() {
  const router = useRouter();
  const [saved, save, loaded] = useFilters();
  const [draft, setDraft] = useState<DiscoveryFilters>(saved);
  const [touched, setTouched] = useState(false);

  // Une fois les filtres lus depuis le stockage, on initialise le brouillon
  useEffect(() => {
    if (!touched) setDraft(saved);
  }, [saved, loaded, touched]);

  const update = (patch: Partial<DiscoveryFilters>) => {
    setTouched(true);
    setDraft((d) => ({ ...d, ...patch }));
  };

  const changeRadius = (dir: 1 | -1) => {
    const r = draft.radiusKm;
    const step = stepFor(dir > 0 ? r : r - 1);
    update({ radiusKm: Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, r + dir * step)) });
  };

  const toggleType = (value: string) => {
    const has = draft.partyTypes.includes(value);
    update({ partyTypes: has ? draft.partyTypes.filter((t) => t !== value) : [...draft.partyTypes, value] });
  };

  const apply = () => {
    save(draft);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  return (
    <Screen edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <SectionTitle>Distance max</SectionTitle>
        <View style={styles.radiusRow}>
          <Pressable
            accessibilityLabel="Réduire la distance"
            onPress={() => changeRadius(-1)}
            disabled={draft.radiusKm <= MIN_RADIUS}
            style={({ pressed }) => [styles.stepBtn, neonGlow(colors.accent, 0.5), (pressed || draft.radiusKm <= MIN_RADIUS) && { opacity: 0.5 }]}
          >
            <Ionicons name="remove" size={26} color={colors.accent} style={neonText(colors.accent)} />
          </Pressable>
          <View style={styles.radiusBox}>
            <Text style={styles.radiusValue}>{draft.radiusKm}</Text>
            <Text style={styles.radiusUnit}>KM</Text>
          </View>
          <Pressable
            accessibilityLabel="Augmenter la distance"
            onPress={() => changeRadius(1)}
            disabled={draft.radiusKm >= MAX_RADIUS}
            style={({ pressed }) => [styles.stepBtn, neonGlow(colors.accent, 0.5), (pressed || draft.radiusKm >= MAX_RADIUS) && { opacity: 0.5 }]}
          >
            <Ionicons name="add" size={26} color={colors.accent} style={neonText(colors.accent)} />
          </Pressable>
        </View>
        <View style={styles.chips}>
          {RADIUS_PRESETS.map((r) => (
            <Chip key={r} label={`${r} km`} color={colors.accent} selected={draft.radiusKm === r} onPress={() => update({ radiusKm: r })} />
          ))}
        </View>

        <SectionTitle>Types de fête</SectionTitle>
        <Text style={styles.hint}>
          {draft.partyTypes.length === 0 ? 'Aucun sélectionné : tous les types sont affichés.' : `${draft.partyTypes.length} type(s) sélectionné(s)`}
        </Text>
        <View style={styles.chips}>
          <Chip label="Tous" selected={draft.partyTypes.length === 0} onPress={() => update({ partyTypes: [] })} />
          {PARTY_TYPES.map((t) => (
            <Chip
              key={t.value}
              label={`${t.emoji} ${t.label}`}
              selected={draft.partyTypes.includes(t.value)}
              onPress={() => toggleType(t.value)}
            />
          ))}
        </View>

        <SectionTitle>Note minimum de l'orga</SectionTitle>
        <View style={styles.chips}>
          {RATING_OPTIONS.map((o) => (
            <Chip
              key={o.label}
              label={o.label}
              color={colors.star}
              selected={draft.minOrganizerRating === o.value}
              onPress={() => update({ minOrganizerRating: o.value })}
            />
          ))}
        </View>
        {draft.minOrganizerRating != null ? (
          <Text style={styles.hint}>Les orgas pas encore notés seront masqués.</Text>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        <Button title="Réinitialiser" variant="ghost" onPress={() => update(defaultFilters())} style={{ flex: 1 }} />
        <Button title="Appliquer" onPress={apply} style={{ flex: 1 }} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  radiusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xl, marginBottom: spacing.md },
  stepBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.bg,
    borderWidth: 1.5,
    borderColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radiusBox: { minWidth: 120, alignItems: 'center' },
  radiusValue: { color: colors.text, fontSize: 52, fontWeight: '900', letterSpacing: 1, textAlign: 'center', ...neonText(colors.primary), textShadowRadius: 18 },
  radiusUnit: { color: colors.primary, fontSize: font.small, fontWeight: '900', letterSpacing: 4, marginTop: -4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  hint: { color: colors.textMuted, fontSize: font.small, marginBottom: spacing.sm, marginTop: spacing.xs },
  footer: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.primary + '55',
    backgroundColor: colors.bg + 'F2',
  },
});
