// Organisateur : swipe sur les personnes qui ont liké la fête (like = accepter)
import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { ProfileCard } from '@/components/ProfileCard';
import { SwipeDeck } from '@/components/SwipeDeck';
import { Button, EmptyState, Loading, Screen } from '@/components/ui';
import { errorMessage } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { colors, font, neonGlow, neonText, radius, spacing } from '@/lib/theme';
import type { Party, ProfileStats } from '@/lib/types';

type PartyInfo = Pick<Party, 'id' | 'title' | 'max_guests' | 'status'>;

export default function ApplicantsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [party, setParty] = useState<PartyInfo | null>(null);
  const [accepted, setAccepted] = useState(0);
  const [applicants, setApplicants] = useState<ProfileStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [{ data: p, error: pErr }, { data: count, error: cErr }, { data: list, error: lErr }] = await Promise.all([
        supabase.from('parties').select('id,title,max_guests,status').eq('id', id).maybeSingle(),
        supabase.rpc('accepted_count', { p_party: id }),
        supabase.rpc('pending_applicants', { p_party: id }),
      ]);
      if (pErr) throw pErr;
      if (!p) throw new Error('Fête introuvable.');
      if (lErr) {
        if (/not an organizer/i.test(lErr.message)) throw new Error("Tu n'es pas organisateur de cette fête.");
        throw lErr;
      }
      if (cErr) throw cErr;
      setParty(p as PartyInfo);
      setAccepted(typeof count === 'number' ? count : Number(count ?? 0));
      setApplicants((list ?? []) as ProfileStats[]);
    } catch (e) {
      setLoadError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const remaining = party ? Math.max(0, party.max_guests - accepted) : 0;
  const full = !!party && remaining === 0;

  const onSwipe = async (person: ProfileStats, liked: boolean) => {
    if (!id) return;
    // Le deck consomme la carte : on la retire tout de suite (optimiste)
    setApplicants((list) => list.filter((a) => a.id !== person.id));
    if (liked) setAccepted((n) => n + 1);

    const { error } = await supabase.rpc('decide_application', { p_party: id, p_user: person.id, p_accept: liked });
    if (!error) return;

    // Échec : on remet la carte en tête de pile
    if (liked) setAccepted((n) => Math.max(0, n - 1));
    const msg = error.message ?? '';
    if (/no pending application/i.test(msg)) {
      // La personne a retiré sa candidature ou un autre orga a déjà décidé : on ne la remet pas
      Alert.alert('Candidature indisponible', `${person.display_name || 'Cette personne'} a retiré sa candidature ou a déjà été traitée.`);
      return;
    }
    setApplicants((list) => (list.some((a) => a.id === person.id) ? list : [person, ...list]));
    if (/party is full/i.test(msg)) {
      if (party) setAccepted(party.max_guests);
      Alert.alert(
        "C'est complet ! 🎉",
        `Ta fête a atteint son nombre max de personnes. Augmente la limite en modifiant la fête si tu veux accepter ${person.display_name || 'cette personne'}.`,
      );
    } else {
      Alert.alert('Oups', errorMessage(error));
    }
  };

  const title = party?.title ?? 'Candidats';

  if (loading) {
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title }} />
        <Loading />
      </Screen>
    );
  }

  if (loadError || !party) {
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title }} />
        <EmptyState title="Impossible de charger les candidats" subtitle={loadError ?? undefined}>
          <Button title="Réessayer" onPress={load} />
        </EmptyState>
      </Screen>
    );
  }

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title }} />
      <View style={[styles.banner, { borderColor: (full ? colors.danger : colors.like) + '88' }, neonGlow(full ? colors.danger : colors.like, 0.35)]}>
        <View style={styles.bannerLeft}>
          <View style={[styles.dotLive, { backgroundColor: full ? colors.danger : colors.like }, neonGlow(full ? colors.danger : colors.like, 0.8)]} />
          <Text style={[styles.spots, neonText(colors.like), full && [{ color: colors.danger }, neonText(colors.danger)]]}>
            {(full ? 'Complet' : `${remaining} ${remaining > 1 ? 'places restantes' : 'place restante'}`).toUpperCase()}
          </Text>
        </View>
        <View style={styles.bannerRight}>
          <Ionicons name="people" size={13} color={colors.textMuted} />
          <Text style={styles.bannerMeta}>
            {accepted}/{party.max_guests} · {applicants.length} en attente
          </Text>
        </View>
      </View>
      {full && applicants.length > 0 ? (
        <Text style={styles.fullHint}>La fête est pleine : tu peux encore refuser, ou augmenter la limite.</Text>
      ) : null}
      {party.status !== 'open' ? (
        <Text style={styles.fullHint}>
          {party.status === 'cancelled' ? 'Cette fête est annulée.' : 'Les candidatures sont closes, mais tu peux traiter celles en attente.'}
        </Text>
      ) : null}

      <View style={styles.deck}>
        <SwipeDeck
          items={applicants}
          keyExtractor={(p) => p.id}
          onSwipe={onSwipe}
          renderCard={(p) => (
            <View style={{ flex: 1 }}>
              <ProfileCard profile={p} compact />
              <Pressable
                accessibilityLabel="Voir le profil complet"
                style={styles.profileBtn}
                hitSlop={6}
                onPress={() => router.push({ pathname: '/user/[id]', params: { id: p.id } })}
              >
                <Ionicons name="person-circle-outline" size={15} color={colors.accent} />
                <Text style={styles.profileBtnText}>VOIR LE PROFIL</Text>
                <Ionicons name="chevron-forward" size={13} color={colors.accent} />
              </Pressable>
            </View>
          )}
          empty={
            <EmptyState title="Personne en attente" subtitle="Dès que quelqu'un like ta fête, il apparaîtra ici.">
              <Button title="Actualiser" variant="ghost" onPress={load} />
            </EmptyState>
          }
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  bannerLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 1 },
  bannerRight: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dotLive: { width: 8, height: 8, borderRadius: 4 },
  spots: { color: colors.like, fontSize: font.small, fontWeight: '900', letterSpacing: 1.5 },
  bannerMeta: { color: colors.textMuted, fontSize: font.small, fontWeight: '600' },
  fullHint: { color: colors.textMuted, fontSize: font.small, marginHorizontal: spacing.lg, marginTop: spacing.sm, textAlign: 'center' },
  deck: { flex: 1, padding: spacing.md },
  profileBtn: {
    position: 'absolute',
    top: spacing.lg,
    right: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(5,3,10,0.75)',
    borderWidth: 1,
    borderColor: colors.accent + 'AA',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  profileBtnText: { color: colors.accent, fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
});
