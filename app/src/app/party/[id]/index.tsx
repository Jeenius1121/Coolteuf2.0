// Détail d'une fête : infos publiques, mon statut, infos privées si je suis membre
import { Image } from 'expo-image';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  Alert,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Button, Chip, EmptyState, Loading, OrganizerBadge, Screen, SectionTitle } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { partyTypeLabel } from '@/lib/constants';
import { errorMessage, formatPartyDate, formatRating } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { colors, font, radius, spacing } from '@/lib/theme';
import type { Application, Party, PartySecrets, ProfileStats } from '@/lib/types';

interface Data {
  party: Party;
  organizers: ProfileStats[];
  acceptedCount: number;
  pendingCount: number;
  myApp: Application | null;
  mySwipe: { liked: boolean } | null;
  secrets: PartySecrets | null;
}

function Photos({ photos }: { photos: string[] }) {
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const height = Math.round(width * 1.1);

  if (photos.length === 0) {
    return (
      <View style={[styles.noPhoto, { width, height: Math.round(width * 0.6) }]}>
        <Text style={{ fontSize: 56 }}>🎉</Text>
      </View>
    );
  }

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / width);
    if (i !== index) setIndex(i);
  };

  return (
    <View>
      <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={onScroll}>
        {photos.map((uri, i) => (
          <Image key={`${uri}-${i}`} source={{ uri }} style={{ width, height }} contentFit="cover" transition={150} />
        ))}
      </ScrollView>
      {photos.length > 1 ? (
        <View style={styles.dots} pointerEvents="none">
          {photos.map((_, i) => (
            <View key={i} style={[styles.dot, i === index && styles.dotActive]} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

async function openMaps(secrets: PartySecrets) {
  const hasCoords = secrets.exact_lat != null && secrets.exact_lng != null;
  const query = secrets.address.trim() || (hasCoords ? `${secrets.exact_lat},${secrets.exact_lng}` : '');
  if (!query) {
    Alert.alert('Pas d’adresse', 'L’organisateur n’a pas encore renseigné l’adresse.');
    return;
  }
  const web = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  if (Platform.OS === 'android') {
    const geo = hasCoords
      ? `geo:${secrets.exact_lat},${secrets.exact_lng}?q=${encodeURIComponent(
          secrets.address.trim() || `${secrets.exact_lat},${secrets.exact_lng}`,
        )}`
      : `geo:0,0?q=${encodeURIComponent(query)}`;
    try {
      await Linking.openURL(geo);
      return;
    } catch {
      // pas d'appli de cartes : on tente le lien web
    }
  }
  try {
    await Linking.openURL(web);
  } catch (e) {
    Alert.alert('Impossible d’ouvrir la carte', errorMessage(e));
  }
}

export default function PartyDetailScreen() {
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const partyId = Array.isArray(rawId) ? rawId[0] : rawId;
  const { userId } = useAuth();
  const router = useRouter();

  const [data, setData] = useState<Data | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!partyId || !userId) return;
    try {
      const { data: party, error } = await supabase.from('parties').select('*').eq('id', partyId).maybeSingle();
      if (error) throw error;
      if (!party) {
        setNotFound(true);
        return;
      }
      const [orgRes, countRes, appRes, swipeRes] = await Promise.all([
        supabase.from('party_organizers').select('user_id').eq('party_id', partyId),
        supabase.rpc('accepted_count', { p_party: partyId }),
        supabase.from('applications').select('*').eq('party_id', partyId).eq('user_id', userId).maybeSingle(),
        supabase.from('party_swipes').select('liked').eq('party_id', partyId).eq('user_id', userId).maybeSingle(),
      ]);
      if (orgRes.error) throw orgRes.error;
      if (countRes.error) throw countRes.error;
      if (appRes.error) throw appRes.error;
      if (swipeRes.error) throw swipeRes.error;

      const orgIds = ((orgRes.data ?? []) as { user_id: string }[]).map((r) => r.user_id);
      let organizers: ProfileStats[] = [];
      if (orgIds.length > 0) {
        const { data: profs, error: profErr } = await supabase.from('profile_stats').select('*').in('id', orgIds);
        if (profErr) throw profErr;
        organizers = ((profs ?? []) as ProfileStats[]).sort(
          (a, b) => Number(b.id === (party as Party).creator_id) - Number(a.id === (party as Party).creator_id),
        );
      }

      const isOrga = orgIds.includes(userId);
      const myApp = (appRes.data as Application | null) ?? null;
      const isMember = isOrga || myApp?.status === 'accepted';

      let pendingCount = 0;
      if (isOrga) {
        const { count, error: pErr } = await supabase
          .from('applications')
          .select('user_id', { count: 'exact', head: true })
          .eq('party_id', partyId)
          .eq('status', 'pending');
        if (pErr) throw pErr;
        pendingCount = count ?? 0;
      }

      let secrets: PartySecrets | null = null;
      if (isMember) {
        const { data: sec, error: sErr } = await supabase.from('party_secrets').select('*').eq('party_id', partyId).maybeSingle();
        if (sErr) throw sErr;
        secrets = (sec as PartySecrets | null) ?? null;
      }

      setNotFound(false);
      setFailed(false);
      setData({
        party: party as Party,
        organizers,
        acceptedCount: (countRes.data as number | null) ?? 0,
        pendingCount,
        myApp,
        mySwipe: (swipeRes.data as { liked: boolean } | null) ?? null,
        secrets,
      });
    } catch (e) {
      Alert.alert('Impossible de charger la fête', errorMessage(e));
      setFailed(true);
    }
  }, [partyId, userId]);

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

  const swipe = async (liked: boolean) => {
    if (!partyId) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc('swipe_party', { p_party: partyId, p_liked: liked });
      if (error) throw error;
      if (liked) Alert.alert('Demande envoyée 💌', 'L’organisateur va voir ton profil. Tu seras prévenu·e si tu es accepté·e !');
      await load();
    } catch (e) {
      Alert.alert('Oups', errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const withdraw = (leaving: boolean) => {
    if (!partyId || !userId) return;
    Alert.alert(
      leaving ? 'Quitter la fête ?' : 'Retirer ta demande ?',
      leaving
        ? 'Tu perdras l’accès aux infos privées et au chat. Il faudra être ré-accepté·e pour revenir.'
        : 'L’organisateur ne verra plus ta candidature.',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: leaving ? 'Quitter' : 'Retirer',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            try {
              const { error } = await supabase.from('applications').delete().eq('party_id', partyId).eq('user_id', userId);
              if (error) throw error;
              await load();
            } catch (e) {
              Alert.alert('Oups', errorMessage(e));
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );
  };

  if (notFound && !data) {
    return (
      <Screen edges={[]}>
        <Stack.Screen options={{ title: 'Fête' }} />
        <EmptyState title="Fête introuvable 😕" subtitle="Elle a peut-être été supprimée.">
          <Button title="Retour" variant="ghost" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        </EmptyState>
      </Screen>
    );
  }

  if (failed && !data) {
    return (
      <Screen edges={[]}>
        <Stack.Screen options={{ title: 'Fête' }} />
        <EmptyState title="Chargement impossible" subtitle="Vérifie ta connexion et réessaie.">
          <Button title="Réessayer" onPress={() => load()} />
        </EmptyState>
      </Screen>
    );
  }

  if (!data || !userId) {
    return (
      <Screen edges={[]}>
        <Stack.Screen options={{ title: 'Fête' }} />
        <Loading />
      </Screen>
    );
  }

  const { party, organizers, acceptedCount, pendingCount, myApp, mySwipe, secrets } = data;
  const isOrga = organizers.some((o) => o.id === userId);
  const isAccepted = myApp?.status === 'accepted';
  const isMember = isOrga || isAccepted;
  const started = new Date(party.starts_at).getTime() <= Date.now();
  const full = acceptedCount >= party.max_guests;
  const neverSwiped = !isOrga && !myApp && !mySwipe;
  const disliked = !isOrga && !myApp && mySwipe && !mySwipe.liked;

  const goChat = () => router.push({ pathname: '/party/[id]/chat', params: { id: party.id } });
  const goDm = (uid: string) => router.push({ pathname: '/party/[id]/dm/[userId]', params: { id: party.id, userId: uid } });
  const goUser = (uid: string) => router.push({ pathname: '/user/[id]', params: { id: uid } });

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: party.title }} />
      <ScrollView
        contentContainerStyle={{ paddingBottom: spacing.xxl }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        <Photos photos={party.photos} />

        <View style={styles.body}>
          {party.status !== 'open' ? (
            <View style={[styles.banner, { borderColor: colors.danger }]}>
              <Text style={styles.bannerText}>
                {party.status === 'cancelled' ? '❌ Cette fête est annulée.' : '⏸️ Les candidatures sont closes.'}
              </Text>
            </View>
          ) : null}

          <Text style={styles.title}>{party.title}</Text>
          <View style={styles.chips}>
            <Chip label={partyTypeLabel(party.party_type)} />
            {party.min_age ? <Chip label={`${party.min_age}+ ans`} /> : null}
          </View>

          <View style={styles.infoBox}>
            <Text style={styles.info}>📅 {formatPartyDate(party.starts_at)}</Text>
            {party.ends_at ? <Text style={styles.info}>🏁 Fin : {formatPartyDate(party.ends_at)}</Text> : null}
            <Text style={styles.info}>📍 {party.city} <Text style={styles.muted}>(lieu exact révélé aux accepté·es)</Text></Text>
            <Text style={styles.info}>
              👥 {acceptedCount} / {party.max_guests} accepté·es{full ? ' · COMPLET' : ''}
            </Text>
          </View>

          {party.description ? <Text style={styles.description}>{party.description}</Text> : null}

          {/* ---------- Mon statut ---------- */}
          {isOrga ? (
            <View style={styles.actions}>
              <Text style={styles.statusText}>👑 Tu organises cette fête</Text>
              <Button
                title={pendingCount > 0 ? `Candidats (${pendingCount} en attente)` : 'Candidats'}
                onPress={() => router.push({ pathname: '/party/[id]/applicants', params: { id: party.id } })}
              />
              <Button title="💬 Chat de la fête" variant="secondary" onPress={goChat} />
              <Button
                title="✏️ Modifier"
                variant="ghost"
                onPress={() => router.push({ pathname: '/party/[id]/edit', params: { id: party.id } })}
              />
            </View>
          ) : myApp ? (
            <View style={styles.actions}>
              <View
                style={[
                  styles.statusPill,
                  {
                    borderColor:
                      myApp.status === 'accepted' ? colors.like : myApp.status === 'rejected' ? colors.nope : colors.accent,
                  },
                ]}
              >
                <Text style={styles.statusText}>
                  {myApp.status === 'accepted'
                    ? 'Acceptée 🎉'
                    : myApp.status === 'rejected'
                      ? 'Refusée 😔'
                      : 'En attente ⏳'}
                </Text>
                <Text style={styles.muted}>
                  {myApp.status === 'accepted'
                    ? 'Tu fais partie de la fête !'
                    : myApp.status === 'rejected'
                      ? 'Ce sera pour une prochaine fois.'
                      : 'L’organisateur n’a pas encore répondu.'}
                </Text>
              </View>
              {myApp.status === 'pending' ? (
                <Button title="Retirer ma demande" variant="ghost" loading={busy} onPress={() => withdraw(false)} />
              ) : null}
            </View>
          ) : neverSwiped || disliked ? (
            <View style={styles.actions}>
              {disliked ? <Text style={styles.muted}>Tu avais passé cette fête. Tu as changé d’avis ?</Text> : null}
              {party.status === 'open' && !full && !started ? (
                <View style={styles.swipeRow}>
                  {neverSwiped ? (
                    <Button title="Pas intéressé·e" variant="ghost" disabled={busy} onPress={() => swipe(false)} style={{ flex: 1 }} />
                  ) : null}
                  <Button title="♥ Like" loading={busy} onPress={() => swipe(true)} style={{ flex: 1 }} />
                </View>
              ) : (
                <Text style={styles.muted}>
                  {full ? 'La fête est complète.' : started ? 'La fête a déjà commencé.' : 'Les candidatures ne sont pas ouvertes.'}
                </Text>
              )}
            </View>
          ) : null}

          {/* ---------- Infos privées ---------- */}
          {isMember ? (
            <View style={styles.secretBox}>
              <Text style={styles.secretTitle}>🔒 Infos privées</Text>
              {secrets ? (
                <>
                  <Text style={styles.secretLabel}>Adresse</Text>
                  <Text style={styles.secretText} selectable>
                    {secrets.address.trim() || 'Pas encore renseignée'}
                  </Text>
                  {secrets.private_details.trim() ? (
                    <>
                      <Text style={styles.secretLabel}>Détails</Text>
                      <Text style={styles.secretText} selectable>
                        {secrets.private_details}
                      </Text>
                    </>
                  ) : null}
                  {secrets.address.trim() || (secrets.exact_lat != null && secrets.exact_lng != null) ? (
                    <Button title="🗺️ Ouvrir dans Maps" variant="ghost" onPress={() => openMaps(secrets)} />
                  ) : null}
                </>
              ) : (
                <Text style={styles.muted}>Aucune info privée pour l’instant.</Text>
              )}
              {!isOrga ? <Button title="💬 Rejoindre le chat" onPress={goChat} /> : null}
              {isAccepted ? (
                <Button title="Quitter la fête" variant="ghost" loading={busy} onPress={() => withdraw(true)} />
              ) : null}
            </View>
          ) : null}

          {isMember && started ? (
            <Button
              title="⭐ Noter"
              variant="secondary"
              onPress={() => router.push({ pathname: '/party/[id]/rate', params: { id: party.id } })}
              style={{ marginTop: spacing.md }}
            />
          ) : null}

          {/* ---------- Organisateurs ---------- */}
          <SectionTitle>{organizers.length > 1 ? 'Organisateurs' : 'Organisateur'}</SectionTitle>
          {organizers.map((o) => (
            <Pressable key={o.id} style={styles.orgRow} onPress={() => goUser(o.id)}>
              {o.photos[0] ? (
                <Image source={{ uri: o.photos[0] }} style={styles.orgAvatar} contentFit="cover" />
              ) : (
                <View style={[styles.orgAvatar, styles.avatarFallback]}>
                  <Text style={styles.avatarLetter}>{(o.display_name || '?').charAt(0).toUpperCase()}</Text>
                </View>
              )}
              <View style={{ flex: 1, gap: 2 }}>
                <View style={styles.orgNameRow}>
                  <Text style={styles.orgName} numberOfLines={1}>
                    {o.display_name || 'Sans nom'}
                    {o.id === userId ? ' (toi)' : ''}
                  </Text>
                  <OrganizerBadge />
                </View>
                <Text style={styles.muted}>{formatRating(o.organizer_rating, o.organizer_rating_count)}</Text>
              </View>
              {isMember && o.id !== userId ? (
                <Pressable style={styles.dmBtn} onPress={() => goDm(o.id)}>
                  <Text style={styles.dmBtnText}>✉️ Message privé</Text>
                </Pressable>
              ) : null}
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  noPhoto: { backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  dots: {
    position: 'absolute',
    bottom: spacing.md,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
  },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.4)' },
  dotActive: { backgroundColor: colors.primary, width: 18 },
  body: { padding: spacing.lg, gap: spacing.md },
  banner: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, backgroundColor: colors.surface },
  bannerText: { color: colors.text, fontWeight: '700' },
  title: { color: colors.text, fontSize: font.h1, fontWeight: '900' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  infoBox: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm,
  },
  info: { color: colors.text, fontSize: font.body },
  muted: { color: colors.textMuted, fontSize: font.small },
  description: { color: colors.text, fontSize: font.body, lineHeight: 22 },
  actions: { gap: spacing.sm, marginTop: spacing.sm },
  statusPill: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    backgroundColor: colors.surface,
    gap: 2,
  },
  statusText: { color: colors.text, fontSize: font.title, fontWeight: '800' },
  swipeRow: { flexDirection: 'row', gap: spacing.sm },
  secretBox: {
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: colors.like,
    borderRadius: radius.lg,
    backgroundColor: 'rgba(57,255,136,0.06)',
    padding: spacing.lg,
    gap: spacing.sm,
  },
  secretTitle: { color: colors.like, fontSize: font.title, fontWeight: '800' },
  secretLabel: { color: colors.textMuted, fontSize: font.small, fontWeight: '700', marginTop: spacing.xs },
  secretText: { color: colors.text, fontSize: font.body },
  orgRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  orgAvatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.surfaceAlt },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { color: colors.text, fontWeight: '700', fontSize: font.title },
  orgNameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  orgName: { color: colors.text, fontSize: font.body, fontWeight: '700', flexShrink: 1 },
  dmBtn: {
    borderWidth: 1,
    borderColor: colors.secondary,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  dmBtnText: { color: colors.text, fontSize: 12, fontWeight: '700' },
});
