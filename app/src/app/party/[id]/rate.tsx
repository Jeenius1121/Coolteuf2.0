// Noter les personnes d'une fête (participant → organisateurs, organisateur → participants)
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, EmptyState, GlowCard, Loading, NeonTitle, OrganizerBadge, Screen, TextField } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { errorMessage, formatPartyDate } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { colors, font, neonText, spacing } from '@/lib/theme';
import type { Party, ProfileStats, Rating, RatingRole } from '@/lib/types';

interface Draft {
  score: number; // 0 = pas noté
  comment: string;
  saved: boolean;
}

type State =
  | { kind: 'loading' }
  | { kind: 'blocked'; title: string; subtitle: string }
  | { kind: 'ready'; party: Party; role: RatingRole; people: ProfileStats[] };

function Star({ n, active, onPress }: { n: number; active: boolean; onPress: () => void }) {
  const scale = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const press = () => {
    scale.value = withSequence(withTiming(1.35, { duration: 110 }), withSpring(1, { damping: 8, stiffness: 220 }));
    onPress();
  };
  return (
    <Pressable onPress={press} hitSlop={6} accessibilityLabel={`${n} étoile${n > 1 ? 's' : ''}`}>
      <Animated.View style={anim}>
        <Ionicons
          name={active ? 'star' : 'star-outline'}
          size={36}
          color={active ? colors.star : colors.textMuted + '88'}
          style={active ? neonText(colors.star) : undefined}
        />
      </Animated.View>
    </Pressable>
  );
}

function Stars({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const pick = (n: number) => {
    Haptics.selectionAsync().catch(() => {});
    onChange(n);
  };
  return (
    <View style={styles.stars}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} n={n} active={n <= value} onPress={() => pick(n)} />
      ))}
    </View>
  );
}

export default function RateScreen() {
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const partyId = Array.isArray(rawId) ? rawId[0] : rawId;
  const { userId } = useAuth();
  const router = useRouter();

  const [state, setState] = useState<State>({ kind: 'loading' });
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!partyId || !userId) return;
    try {
      const { data: party, error } = await supabase.from('parties').select('*').eq('id', partyId).maybeSingle();
      if (error) throw error;
      if (!party) {
        setState({ kind: 'blocked', title: 'Fête introuvable 😕', subtitle: 'Elle a peut-être été supprimée.' });
        return;
      }
      const p = party as Party;
      if (new Date(p.starts_at).getTime() > Date.now()) {
        setState({
          kind: 'blocked',
          title: 'Patience ⏳',
          subtitle: `Tu pourras noter une fois la fête commencée (${formatPartyDate(p.starts_at)}).`,
        });
        return;
      }

      const [orgRes, accRes] = await Promise.all([
        supabase.rpc('is_organizer', { p_party: partyId }),
        supabase.from('applications').select('status').eq('party_id', partyId).eq('user_id', userId).maybeSingle(),
      ]);
      if (orgRes.error) throw orgRes.error;
      if (accRes.error) throw accRes.error;
      const amOrga = !!orgRes.data;
      const amAccepted = (accRes.data as { status: string } | null)?.status === 'accepted';

      let role: RatingRole;
      let ids: string[];
      if (amOrga) {
        role = 'participant';
        const { data: apps, error: aErr } = await supabase
          .from('applications')
          .select('user_id')
          .eq('party_id', partyId)
          .eq('status', 'accepted');
        if (aErr) throw aErr;
        ids = ((apps ?? []) as { user_id: string }[]).map((a) => a.user_id);
      } else if (amAccepted) {
        role = 'organizer';
        const { data: orgs, error: oErr } = await supabase.from('party_organizers').select('user_id').eq('party_id', partyId);
        if (oErr) throw oErr;
        ids = ((orgs ?? []) as { user_id: string }[]).map((o) => o.user_id);
      } else {
        setState({
          kind: 'blocked',
          title: 'Pas possible',
          subtitle: 'Seuls les participant·es accepté·es et les organisateurs peuvent noter cette fête.',
        });
        return;
      }
      ids = ids.filter((x) => x !== userId);

      let people: ProfileStats[] = [];
      const nextDrafts: Record<string, Draft> = {};
      if (ids.length > 0) {
        const [profRes, ratRes] = await Promise.all([
          supabase.from('profile_stats').select('*').in('id', ids),
          supabase.from('ratings').select('*').eq('party_id', partyId).eq('rater_id', userId).eq('role', role),
        ]);
        if (profRes.error) throw profRes.error;
        if (ratRes.error) throw ratRes.error;
        people = ((profRes.data ?? []) as ProfileStats[]).sort((a, b) => a.display_name.localeCompare(b.display_name, 'fr'));
        const existing = new Map(((ratRes.data ?? []) as Rating[]).map((r) => [r.ratee_id, r]));
        for (const person of people) {
          const r = existing.get(person.id);
          nextDrafts[person.id] = { score: r?.score ?? 0, comment: r?.comment ?? '', saved: !!r };
        }
      }
      setDrafts(nextDrafts);
      setState({ kind: 'ready', party: p, role, people });
    } catch (e) {
      Alert.alert('Impossible de charger', errorMessage(e));
      setState({ kind: 'blocked', title: 'Chargement impossible', subtitle: 'Vérifie ta connexion et réessaie.' });
    }
  }, [partyId, userId]);

  useEffect(() => {
    load();
  }, [load]);

  const update = (id: string, patch: Partial<Draft>) =>
    setDrafts((d) => ({ ...d, [id]: { ...(d[id] ?? { score: 0, comment: '', saved: false }), ...patch } }));

  const save = async () => {
    if (state.kind !== 'ready' || !partyId || !userId) return;
    const rows = Object.entries(drafts)
      .filter(([, d]) => d.score > 0)
      .map(([rateeId, d]) => ({
        party_id: partyId,
        rater_id: userId,
        ratee_id: rateeId,
        role: state.role,
        score: d.score,
        comment: d.comment.trim().slice(0, 500),
      }));
    if (rows.length === 0) {
      Alert.alert('Aucune note', 'Choisis au moins une note (1 à 5 étoiles).');
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase.from('ratings').upsert(rows, { onConflict: 'party_id,rater_id,ratee_id,role' });
      if (error) throw error;
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Alert.alert('Merci ! ⭐', 'Tes notes ont été enregistrées.', [
        { text: 'OK', onPress: () => (router.canGoBack() ? router.back() : undefined) },
      ]);
      setDrafts((d) => {
        const next = { ...d };
        for (const r of rows) next[r.ratee_id] = { ...next[r.ratee_id], saved: true };
        return next;
      });
    } catch (e) {
      Alert.alert('Enregistrement impossible', errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  if (state.kind === 'loading') {
    return (
      <Screen edges={[]}>
        <Loading />
      </Screen>
    );
  }

  if (state.kind === 'blocked') {
    return (
      <Screen edges={[]}>
        <EmptyState title={state.title} subtitle={state.subtitle}>
          <Button title="Retour" variant="ghost" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        </EmptyState>
      </Screen>
    );
  }

  const { party, role, people } = state;

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: role === 'organizer' ? 'Noter les orgas' : 'Noter les invité·es' }} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
        <ScrollView style={styles.transparent} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <NeonTitle color={colors.star} size={font.title + 4} style={styles.title}>
            {party.title.toUpperCase()}
          </NeonTitle>
          <Text style={styles.muted}>
            {role === 'organizer'
              ? 'Comment s’est passée la fête ? Note le ou les organisateurs.'
              : 'Note les personnes que tu as accueillies. Ta note les aide à être acceptées ailleurs.'}
          </Text>

          {people.length === 0 ? (
            <EmptyState
              title="Personne à noter"
              subtitle={role === 'participant' ? 'Aucun·e participant·e accepté·e pour cette fête.' : 'Aucun organisateur à noter.'}
            />
          ) : (
            people.map((person) => {
              const d = drafts[person.id] ?? { score: 0, comment: '', saved: false };
              return (
                <GlowCard key={person.id} color={d.saved ? colors.like : d.score > 0 ? colors.star : colors.secondary} style={styles.card}>
                  <Pressable
                    style={styles.personRow}
                    onPress={() => router.push({ pathname: '/user/[id]', params: { id: person.id } })}
                  >
                    {person.photos[0] ? (
                      <Image source={{ uri: person.photos[0] }} style={styles.avatar} contentFit="cover" />
                    ) : (
                      <View style={[styles.avatar, styles.avatarFallback]}>
                        <Text style={styles.avatarLetter}>{(person.display_name || '?').charAt(0).toUpperCase()}</Text>
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <View style={styles.nameRow}>
                        <Text style={styles.name} numberOfLines={1}>
                          {person.display_name || 'Sans nom'}
                        </Text>
                        {role === 'organizer' ? <OrganizerBadge /> : null}
                      </View>
                      {d.saved ? <View style={styles.savedRow}>
                          <Ionicons name="checkmark-circle" size={13} color={colors.like} />
                          <Text style={styles.saved}>Déjà noté·e — tu peux modifier</Text>
                        </View> : null}
                    </View>
                  </Pressable>
                  <Stars value={d.score} onChange={(v) => update(person.id, { score: v })} />
                  <TextField
                    placeholder="Un petit mot ? (optionnel)"
                    value={d.comment}
                    onChangeText={(t) => update(person.id, { comment: t })}
                    maxLength={500}
                    multiline
                    style={{ minHeight: 60 }}
                  />
                </GlowCard>
              );
            })
          )}

          {people.length > 0 ? <Button title="Enregistrer mes notes" loading={saving} onPress={save} /> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: 'transparent' },
  transparent: { backgroundColor: 'transparent' },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
  title: { letterSpacing: 2 },
  muted: { color: colors.textMuted, fontSize: font.small },
  card: { padding: spacing.md, gap: spacing.sm },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.surfaceAlt, borderWidth: 1.5, borderColor: colors.secondary },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { color: colors.text, fontWeight: '800', fontSize: font.title },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  name: { color: colors.text, fontSize: font.body, fontWeight: '800', flexShrink: 1 },
  savedRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  saved: { color: colors.like, fontSize: 12, fontWeight: '600' },
  stars: { flexDirection: 'row', gap: spacing.md, justifyContent: 'center', paddingVertical: spacing.sm },
});
