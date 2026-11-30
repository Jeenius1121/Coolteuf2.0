// Onglet « Organiser » : mes fêtes en tant qu'organisateur
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Alert, Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { Button, EmptyState, Loading, NeonTitle, Screen } from '@/components/ui';
import { partyTypeLabel } from '@/lib/constants';
import { errorMessage, formatPartyDate } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { colors, font, gradients, neonGlow, neonText, radius, spacing } from '@/lib/theme';
import type { Party } from '@/lib/types';

interface Row {
  party: Party;
  accepted: number;
  pending: number;
}

/** Une fête est « passée » quand elle est finie (ou 6 h après son début si pas d'heure de fin) */
function isPast(p: Party): boolean {
  const endMs = p.ends_at ? new Date(p.ends_at).getTime() : new Date(p.starts_at).getTime() + 6 * 3600 * 1000;
  return endMs < Date.now();
}

const STATUS_LABEL: Record<Party['status'], string | null> = {
  open: null,
  closed: 'Candidatures closes',
  cancelled: 'Annulée',
};

/** Halo magenta qui « respire » derrière le bouton principal */
function PulsingGlow({ children }: { children: ReactNode }) {
  const pulse = useSharedValue(0);
  useEffect(() => {
    pulse.value = withRepeat(withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [pulse]);
  const haloStyle = useAnimatedStyle(() => ({
    opacity: 0.25 + pulse.value * 0.5,
    transform: [{ scaleX: 1 + pulse.value * 0.03 }, { scaleY: 1 + pulse.value * 0.12 }],
  }));
  return (
    <View>
      <Animated.View pointerEvents="none" style={[styles.ctaHalo, haloStyle]} />
      {children}
    </View>
  );
}

export default function OrganizeScreen() {
  const { userId } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      const { data, error } = await supabase.from('party_organizers').select('party:parties(*)').eq('user_id', userId);
      if (error) throw error;
      const parties = ((data ?? []) as unknown as { party: Party | Party[] | null }[])
        .map((r) => (Array.isArray(r.party) ? r.party[0] : r.party))
        .filter((p): p is Party => !!p);

      const counts = new Map<string, { accepted: number; pending: number }>();
      if (parties.length > 0) {
        const { data: apps, error: appsErr } = await supabase
          .from('applications')
          .select('party_id,status')
          .in(
            'party_id',
            parties.map((p) => p.id),
          )
          .in('status', ['pending', 'accepted']);
        if (appsErr) throw appsErr;
        for (const a of (apps ?? []) as { party_id: string; status: string }[]) {
          const c = counts.get(a.party_id) ?? { accepted: 0, pending: 0 };
          if (a.status === 'accepted') c.accepted++;
          else if (a.status === 'pending') c.pending++;
          counts.set(a.party_id, c);
        }
      }

      setRows(
        parties.map((p) => ({
          party: p,
          accepted: counts.get(p.id)?.accepted ?? 0,
          pending: counts.get(p.id)?.pending ?? 0,
        })),
      );
    } catch (e) {
      Alert.alert('Impossible de charger tes fêtes', errorMessage(e));
      setRows((r) => r ?? []);
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const sections = useMemo(() => {
    const list = rows ?? [];
    const upcoming = list
      .filter((r) => !isPast(r.party))
      .sort((a, b) => a.party.starts_at.localeCompare(b.party.starts_at));
    const past = list
      .filter((r) => isPast(r.party))
      .sort((a, b) => b.party.starts_at.localeCompare(a.party.starts_at));
    const out: { title: string; data: Row[] }[] = [];
    if (upcoming.length) out.push({ title: 'À venir', data: upcoming });
    if (past.length) out.push({ title: 'Passées', data: past });
    return out;
  }, [rows]);

  const header = (
    <View style={styles.header}>
      <View style={{ gap: spacing.xs }}>
        <Text style={styles.kicker}>ESPACE ORGA</Text>
        <NeonTitle style={styles.h1}>ORGANISER</NeonTitle>
      </View>
      <PulsingGlow>
        <Button title="+ Créer une fête" onPress={() => router.push('/party/new')} style={styles.createBtn} />
      </PulsingGlow>
    </View>
  );

  if (rows === null) {
    return (
      <Screen>
        {header}
        <Loading />
      </Screen>
    );
  }

  return (
    <Screen>
      <SectionList
        sections={sections}
        keyExtractor={(r) => r.party.id}
        ListHeaderComponent={header}
        contentContainerStyle={styles.list}
        stickySectionHeadersEnabled={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />}
        renderSectionHeader={({ section }) => (
          <View style={styles.sectionHead}>
            <Text style={[styles.sectionTitle, section.title === 'Passées' && styles.sectionTitlePast]}>{section.title.toUpperCase()}</Text>
            <LinearGradient
              colors={section.title === 'Passées' ? [colors.border, 'transparent'] : [colors.accent, 'transparent']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.sectionLine}
            />
          </View>
        )}
        ListEmptyComponent={
          <View style={{ minHeight: 320 }}>
            <EmptyState title="Aucune fête pour l'instant" subtitle="Crée ta première fête et choisis qui tu fais entrer." />
          </View>
        }
        renderItem={({ item, section }) => (
          <PartyRow row={item} past={section.title === 'Passées'} onOpen={(path) => router.push(path)} />
        )}
      />
    </Screen>
  );
}

function PartyRow({
  row,
  past,
  onOpen,
}: {
  row: Row;
  past: boolean;
  onOpen: (path: { pathname: '/party/[id]' | '/party/[id]/applicants' | '/party/[id]/chat'; params: { id: string } }) => void;
}) {
  const { party, accepted, pending } = row;
  const cover = party.photos?.[0];
  const statusLabel = STATUS_LABEL[party.status];
  const params = { id: party.id };

  return (
    <Pressable
      style={({ pressed }) => [styles.row, past && styles.rowPast, pressed && { opacity: 0.85 }]}
      onPress={() => onOpen({ pathname: '/party/[id]', params })}
    >
      <View style={styles.rowTop}>
        <View style={styles.thumb}>
          {cover ? (
            <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : (
            <LinearGradient colors={gradients.primary} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, styles.thumbFallback]}>
              <Ionicons name="musical-notes" size={26} color={colors.primaryText} />
            </LinearGradient>
          )}
        </View>
        <View style={styles.rowInfo}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {party.title}
          </Text>
          <View style={styles.metaRow}>
            <Ionicons name="calendar-outline" size={12} color={colors.accent} />
            <Text style={styles.rowMeta} numberOfLines={1}>
              {formatPartyDate(party.starts_at)} · {party.city}
            </Text>
          </View>
          <View style={styles.metaRow}>
            <Ionicons name="disc-outline" size={12} color={colors.secondary} />
            <Text style={styles.rowMeta} numberOfLines={1}>
              {partyTypeLabel(party.party_type)}
            </Text>
          </View>
          <View style={styles.rowStats}>
            <View style={styles.guestsPill}>
              <Ionicons name="people" size={12} color={colors.like} />
              <Text style={styles.guests}>
                {accepted}/{party.max_guests}
              </Text>
            </View>
            {statusLabel ? (
              <View style={[styles.statusPill, party.status === 'cancelled' && { borderColor: colors.danger }]}>
                <Text style={[styles.status, party.status === 'cancelled' && { color: colors.danger }]}>{statusLabel.toUpperCase()}</Text>
              </View>
            ) : null}
          </View>
        </View>
      </View>
      <View style={styles.actions}>
        <Pressable
          style={({ pressed }) => [styles.actionShell, !past && neonGlow(colors.secondary, 0.5), pressed && { opacity: 0.8 }]}
          onPress={() => onOpen({ pathname: '/party/[id]/applicants', params })}
        >
          <LinearGradient
            colors={[colors.secondary, colors.primary]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[styles.action, styles.actionPrimary]}
          >
            <Ionicons name="flame" size={14} color={colors.primaryText} />
            <Text style={styles.actionText}>CANDIDATS</Text>
          {pending > 0 ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{pending > 99 ? '99+' : pending}</Text>
            </View>
          ) : null}
          </LinearGradient>
        </Pressable>
        <Pressable
          style={({ pressed }) => [styles.actionShell, { flex: 1 }, pressed && { opacity: 0.8 }]}
          onPress={() => onOpen({ pathname: '/party/[id]/chat', params })}
        >
          <View style={[styles.action, styles.actionGhost]}>
            <Ionicons name="chatbubbles-outline" size={14} color={colors.accent} />
            <Text style={[styles.actionText, { color: colors.accent }]}>CHAT</Text>
          </View>
        </Pressable>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl, flexGrow: 1 },
  header: { paddingTop: spacing.lg, gap: spacing.lg, paddingHorizontal: 0 },
  kicker: { color: colors.accent, fontSize: 11, fontWeight: '800', letterSpacing: 4, ...neonText(colors.accent) },
  h1: { letterSpacing: 4 },
  createBtn: { minHeight: 56 },
  ctaHalo: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    ...neonGlow(colors.primary, 1.6),
  },
  sectionHead: { marginTop: spacing.xl, marginBottom: spacing.md, gap: spacing.xs },
  sectionTitle: { color: colors.text, fontSize: font.small, fontWeight: '900', letterSpacing: 3, ...neonText(colors.accent) },
  sectionTitlePast: { color: colors.textMuted, textShadowRadius: 0 },
  sectionLine: { height: 1 },
  row: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.secondary + '66',
    padding: spacing.md,
    marginBottom: spacing.md,
    gap: spacing.md,
  },
  rowPast: { opacity: 0.6, borderColor: colors.border },
  rowTop: { flexDirection: 'row', gap: spacing.md },
  thumb: {
    width: 72,
    height: 90,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.primary + '66',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbFallback: { alignItems: 'center', justifyContent: 'center' },
  rowInfo: { flex: 1, gap: 3 },
  rowTitle: { color: colors.text, fontSize: font.body + 2, fontWeight: '900', letterSpacing: 0.5 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowMeta: { color: colors.textMuted, fontSize: font.small, flexShrink: 1 },
  rowStats: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs, flexWrap: 'wrap' },
  guestsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: colors.like + '88',
    backgroundColor: colors.like + '14',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  guests: { color: colors.like, fontSize: font.small, fontWeight: '800' },
  statusPill: { borderWidth: 1, borderColor: colors.star, borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  status: { color: colors.star, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  actions: { flexDirection: 'row', gap: spacing.sm },
  actionShell: { flex: 1, borderRadius: radius.pill },
  action: {
    minHeight: 40,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  actionPrimary: {},
  actionGhost: { borderWidth: 1, borderColor: colors.accent, backgroundColor: 'rgba(0,229,255,0.06)' },
  actionText: { color: colors.primaryText, fontSize: font.small, fontWeight: '900', letterSpacing: 1.5 },
  badge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.primaryText,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: colors.primaryText, fontSize: 11, fontWeight: '900' },
});
