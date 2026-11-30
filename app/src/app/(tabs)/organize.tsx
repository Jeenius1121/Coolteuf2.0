// Onglet « Organiser » : mes fêtes en tant qu'organisateur
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { Button, EmptyState, Loading, Screen } from '@/components/ui';
import { partyTypeLabel } from '@/lib/constants';
import { errorMessage, formatPartyDate } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { colors, font, radius, spacing } from '@/lib/theme';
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
      <Text style={styles.h1}>Organiser</Text>
      <Button title="+ Créer une fête" onPress={() => router.push('/party/new')} style={styles.createBtn} />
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
        renderSectionHeader={({ section }) => <Text style={styles.sectionTitle}>{section.title}</Text>}
        ListEmptyComponent={
          <View style={{ minHeight: 320 }}>
            <EmptyState title="Aucune fête pour l'instant" subtitle="Crée ta première fête et choisis qui tu fais entrer 🎉" />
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
            <Text style={styles.thumbEmoji}>🎉</Text>
          )}
        </View>
        <View style={styles.rowInfo}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {party.title}
          </Text>
          <Text style={styles.rowMeta} numberOfLines={1}>
            {formatPartyDate(party.starts_at)} · {party.city}
          </Text>
          <Text style={styles.rowMeta} numberOfLines={1}>
            {partyTypeLabel(party.party_type)}
          </Text>
          <View style={styles.rowStats}>
            <Text style={styles.guests}>
              👥 {accepted}/{party.max_guests}
            </Text>
            {statusLabel ? (
              <Text style={[styles.status, party.status === 'cancelled' && { color: colors.danger }]}>{statusLabel}</Text>
            ) : null}
          </View>
        </View>
      </View>
      <View style={styles.actions}>
        <Pressable
          style={({ pressed }) => [styles.action, styles.actionPrimary, pressed && { opacity: 0.8 }]}
          onPress={() => onOpen({ pathname: '/party/[id]/applicants', params })}
        >
          <Text style={styles.actionText}>Candidats</Text>
          {pending > 0 ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{pending > 99 ? '99+' : pending}</Text>
            </View>
          ) : null}
        </Pressable>
        <Pressable
          style={({ pressed }) => [styles.action, pressed && { opacity: 0.8 }]}
          onPress={() => onOpen({ pathname: '/party/[id]/chat', params })}
        >
          <Text style={styles.actionText}>💬 Chat</Text>
        </Pressable>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl, flexGrow: 1 },
  header: { paddingTop: spacing.lg, gap: spacing.md, paddingHorizontal: 0 },
  h1: { color: colors.text, fontSize: font.h1, fontWeight: '800' },
  createBtn: { minHeight: 56 },
  sectionTitle: { color: colors.text, fontSize: font.title, fontWeight: '800', marginTop: spacing.xl, marginBottom: spacing.sm },
  row: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.md,
    gap: spacing.md,
  },
  rowPast: { opacity: 0.65 },
  rowTop: { flexDirection: 'row', gap: spacing.md },
  thumb: {
    width: 72,
    height: 90,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbEmoji: { fontSize: 28 },
  rowInfo: { flex: 1, gap: 2 },
  rowTitle: { color: colors.text, fontSize: font.body + 2, fontWeight: '800' },
  rowMeta: { color: colors.textMuted, fontSize: font.small },
  rowStats: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs, flexWrap: 'wrap' },
  guests: { color: colors.like, fontSize: font.small, fontWeight: '700' },
  status: { color: colors.star, fontSize: font.small, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: spacing.sm },
  action: {
    flex: 1,
    minHeight: 40,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  actionPrimary: { backgroundColor: colors.secondary, borderColor: colors.secondary },
  actionText: { color: colors.text, fontSize: font.small, fontWeight: '700' },
  badge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '800' },
});
