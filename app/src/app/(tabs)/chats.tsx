// Onglet « Mes fêtes » : fêtes où je suis accepté·e, que j'organise, ou en attente
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { Button, EmptyState, LaserLine, Loading, NeonTitle, OrganizerBadge, Screen, SectionTitle } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { partyTypeLabel } from '@/lib/constants';
import { errorMessage, formatPartyDate, formatTime } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { colors, font, gradients, neonGlow, neonText, radius, spacing } from '@/lib/theme';
import type { Application, Message, Party } from '@/lib/types';

type Kind = 'accepted' | 'organized' | 'pending';

interface Row {
  kind: Kind;
  party: Party;
  last: Message | null;
}

interface Section {
  title: string;
  data: Row[];
}

const SIX_HOURS = 6 * 3600 * 1000;

function isPast(p: Party): boolean {
  const end = p.ends_at ? new Date(p.ends_at).getTime() : new Date(p.starts_at).getTime() + SIX_HOURS;
  return end < Date.now();
}

/** À venir d'abord (la plus proche en premier), puis les passées (la plus récente en premier) */
function byDate(a: Row, b: Row): number {
  const pa = isPast(a.party);
  const pb = isPast(b.party);
  if (pa !== pb) return pa ? 1 : -1;
  const ta = new Date(a.party.starts_at).getTime();
  const tb = new Date(b.party.starts_at).getTime();
  return pa ? tb - ta : ta - tb;
}

function unwrap<T>(v: T | T[] | null | undefined): T | null {
  if (Array.isArray(v)) return v[0] ?? null;
  return v ?? null;
}

export default function MyPartiesScreen() {
  const { userId } = useAuth();
  const router = useRouter();
  const [sections, setSections] = useState<Section[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      const [appsRes, orgRes] = await Promise.all([
        supabase
          .from('applications')
          .select('status, party:parties(*)')
          .eq('user_id', userId)
          .in('status', ['pending', 'accepted']),
        supabase.from('party_organizers').select('party:parties(*)').eq('user_id', userId),
      ]);
      if (appsRes.error) throw appsRes.error;
      if (orgRes.error) throw orgRes.error;

      const accepted: Row[] = [];
      const pending: Row[] = [];
      for (const a of (appsRes.data ?? []) as unknown as { status: Application['status']; party: Party | Party[] | null }[]) {
        const party = unwrap(a.party);
        if (!party) continue;
        (a.status === 'accepted' ? accepted : pending).push({ kind: a.status === 'accepted' ? 'accepted' : 'pending', party, last: null });
      }
      const organized: Row[] = [];
      for (const o of (orgRes.data ?? []) as unknown as { party: Party | Party[] | null }[]) {
        const party = unwrap(o.party);
        if (party) organized.push({ kind: 'organized', party, last: null });
      }

      // Dernier message du chat pour les fêtes dont je suis membre (une requête par fête, liste limitée)
      const memberRows = [...accepted, ...organized].sort(byDate).slice(0, 30);
      const lasts = await Promise.all(
        memberRows.map((r) =>
          supabase
            .from('messages')
            .select('*')
            .eq('party_id', r.party.id)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle(),
        ),
      );
      memberRows.forEach((r, i) => {
        const res = lasts[i];
        if (!res.error) r.last = (res.data as Message | null) ?? null;
      });

      const next: Section[] = [];
      if (accepted.length) next.push({ title: 'Acceptée', data: accepted.sort(byDate) });
      if (organized.length) next.push({ title: 'Organisées par moi', data: organized.sort(byDate) });
      if (pending.length) next.push({ title: 'En attente', data: pending.sort(byDate) });
      setSections(next);
    } catch (e) {
      Alert.alert('Impossible de charger tes fêtes', errorMessage(e));
      setSections((s) => s ?? []);
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Temps réel : prévenir quand une candidature passe à « acceptée »
  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`my-applications-${userId}`)
      .on<Application>(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'applications', filter: `user_id=eq.${userId}` },
        async (payload) => {
          const app = payload.new;
          const oldStatus = (payload.old as Partial<Application>).status;
          if (app.status === 'accepted' && oldStatus !== 'accepted') {
            const { data } = await supabase.from('parties').select('title').eq('id', app.party_id).maybeSingle();
            const title = (data as { title: string } | null)?.title ?? 'une fête';
            Alert.alert('Bonne nouvelle 🎉', `Tu as été accepté·e à ${title} !`, [
              { text: 'Plus tard', style: 'cancel' },
              {
                text: 'Voir',
                onPress: () => router.push({ pathname: '/party/[id]', params: { id: app.party_id } }),
              },
            ]);
          }
          load();
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, load, router]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const open = (row: Row) => {
    if (row.kind === 'pending') router.push({ pathname: '/party/[id]', params: { id: row.party.id } });
    else router.push({ pathname: '/party/[id]/chat', params: { id: row.party.id } });
  };

  if (!sections) {
    return (
      <Screen>
        <View style={styles.headerWrap}>
          <NeonTitle color={colors.primary} style={styles.header}>
            MES FÊTES
          </NeonTitle>
          <LaserLine style={styles.headerLaser} />
        </View>
        <Loading />
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.headerWrap}>
        <NeonTitle color={colors.primary} style={styles.header}>
          MES FÊTES
        </NeonTitle>
        <LaserLine style={styles.headerLaser} />
      </View>
      <SectionList
        sections={sections}
        keyExtractor={(r) => `${r.kind}-${r.party.id}`}
        style={styles.transparent}
        contentContainerStyle={sections.length === 0 ? { flexGrow: 1 } : styles.list}
        stickySectionHeadersEnabled={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} progressBackgroundColor={colors.surface} />}
        ListEmptyComponent={
          <EmptyState title="Aucune fête pour l’instant" subtitle="Like des fêtes dans Découvrir, ou organise la tienne !">
            <Button title="Découvrir" onPress={() => router.push('/')} />
          </EmptyState>
        }
        renderSectionHeader={({ section }) => <SectionTitle>{section.title}</SectionTitle>}
        renderItem={({ item }) => <PartyRow row={item} userId={userId} onPress={() => open(item)} onInfo={() => router.push({ pathname: '/party/[id]', params: { id: item.party.id } })} />}
      />
    </Screen>
  );
}

function PartyRow({ row, userId, onPress, onInfo }: { row: Row; userId: string | null; onPress: () => void; onInfo: () => void }) {
  const { party, last, kind } = row;
  const past = isPast(party);
  const cover = party.photos[0];
  const preview =
    kind === 'pending'
      ? 'En attente de réponse de l’organisateur'
      : last
        ? `${last.sender_id === userId ? 'Toi : ' : ''}${last.body}`
        : 'Pas encore de message — dis bonjour 👋';

  const accent = kind === 'organized' ? colors.secondary : kind === 'accepted' ? colors.primary : colors.accent;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { borderColor: accent + '66' },
        !past && neonGlow(accent, 0.25),
        pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] },
        past && { opacity: 0.6 },
      ]}
    >
      <View style={[styles.rowStripe, { backgroundColor: accent }, neonGlow(accent, 0.6)]} />
      {cover ? (
        <Image source={{ uri: cover }} style={[styles.cover, { borderColor: accent + '88' }]} contentFit="cover" />
      ) : (
        <View style={[styles.cover, styles.coverFallback, { borderColor: accent + '88' }]}>
          <LinearGradient colors={gradients.primary} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { opacity: 0.35 }]} />
          <Ionicons name="musical-notes" size={24} color={colors.text} style={neonText(accent)} />
        </View>
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <View style={styles.titleRow}>
          <Text style={styles.title} numberOfLines={1}>
            {party.title}
          </Text>
          {kind === 'organized' ? <OrganizerBadge /> : null}
        </View>
        <Text style={styles.meta} numberOfLines={1}>
          {partyTypeLabel(party.party_type)} · {formatPartyDate(party.starts_at)}
          {party.status === 'cancelled' ? ' · Annulée' : past ? ' · Passée' : ''}
        </Text>
        <Text style={[styles.preview, kind === 'pending' && { fontStyle: 'italic' }]} numberOfLines={1}>
          {preview}
        </Text>
      </View>
      <View style={styles.side}>
        {last && kind !== 'pending' ? <Text style={styles.time}>{formatTime(last.created_at)}</Text> : null}
        <Pressable onPress={onInfo} hitSlop={10} style={styles.infoBtn} accessibilityLabel="Détails de la fête">
          <Ionicons name="information-circle-outline" size={22} color={colors.accent} />
        </Pressable>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  transparent: { backgroundColor: 'transparent' },
  headerWrap: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.sm, gap: spacing.sm },
  header: { letterSpacing: 3 },
  headerLaser: { width: 96 },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    paddingLeft: spacing.md + 4,
    marginBottom: spacing.sm,
    backgroundColor: colors.surface + 'E6',
    borderWidth: 1,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  rowStripe: { position: 'absolute', left: 0, top: spacing.md, bottom: spacing.md, width: 3, borderRadius: 2 },
  cover: { width: 56, height: 56, borderRadius: radius.md, backgroundColor: colors.surfaceAlt, borderWidth: 1, overflow: 'hidden' },
  coverFallback: { alignItems: 'center', justifyContent: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  title: { color: colors.text, fontSize: font.body, fontWeight: '900', letterSpacing: 0.3, flexShrink: 1 },
  meta: { color: colors.accent, fontSize: 12, fontWeight: '600' },
  preview: { color: colors.textMuted, fontSize: font.small },
  side: { alignItems: 'flex-end', gap: spacing.sm },
  time: { color: colors.textMuted, fontSize: 11, fontWeight: '600' },
  infoBtn: { padding: 2 },
});
