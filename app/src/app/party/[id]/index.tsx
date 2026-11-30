// Détail d'une fête : infos publiques, mon statut, infos privées si je suis membre
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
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
import { Button, Chip, EmptyState, GlowCard, LaserLine, Loading, NeonTitle, OrganizerBadge, Screen, SectionTitle } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { partyTypeLabel } from '@/lib/constants';
import { errorMessage, formatPartyDate, formatRating, formatTime } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { colors, font, gradients, neonGlow, neonText, radius, spacing } from '@/lib/theme';
import type { Application, DirectMessage, Party, PartySecrets, ProfileStats } from '@/lib/types';

/** Conversation privée (vue organisateur) : dernier message échangé avec une personne */
interface DmThread {
  otherId: string;
  other: ProfileStats | null;
  last: DirectMessage;
  count: number;
}

interface Data {
  party: Party;
  organizers: ProfileStats[];
  acceptedCount: number;
  pendingCount: number;
  myApp: Application | null;
  mySwipe: { liked: boolean } | null;
  secrets: PartySecrets | null;
  dmThreads: DmThread[];
}

/** Traduit les erreurs de swipe_party en messages lisibles */
function swipeErrorAlert(e: unknown) {
  const msg = errorMessage(e);
  if (/party not open for applications/i.test(msg)) {
    Alert.alert(
      'Candidatures fermées',
      'Cette fête n’accepte plus de candidatures : elle est complète, close ou a déjà commencé.',
    );
  } else if (/application already rejected/i.test(msg)) {
    Alert.alert('Candidature refusée', 'L’organisateur a déjà refusé ta demande pour cette fête, tu ne peux pas re-candidater.');
  } else if (/cannot swipe own party/i.test(msg)) {
    Alert.alert('C’est ta fête !', 'Tu ne peux pas candidater à une fête que tu organises.');
  } else {
    Alert.alert('Oups', msg);
  }
}

const HERO_OVERLAP = spacing.xxl;

function Photos({ photos }: { photos: string[] }) {
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const height = Math.round(width * 1.1);

  if (photos.length === 0) {
    return (
      <View style={[styles.noPhoto, { width, height: Math.round(width * 0.6) }]}>
        <LinearGradient
          colors={[colors.secondary + '55', colors.primary + '22', colors.bg]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <Ionicons name="musical-notes" size={64} color={colors.primary} style={neonText(colors.primary)} />
        <LinearGradient pointerEvents="none" colors={gradients.cardFade} style={styles.heroFade} />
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
      {/* Fondu vers le noir du club */}
      <LinearGradient pointerEvents="none" colors={gradients.cardFade} style={styles.heroFade} />
      {photos.length > 1 ? (
        <View style={styles.dots} pointerEvents="none">
          {photos.map((_, i) => (
            <View key={i} style={[styles.dot, i === index && [styles.dotActive, neonGlow(colors.primary, 0.5)]]} />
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

      // Messages privés de la fête (organisateurs) : regroupés par interlocuteur
      let dmThreads: DmThread[] = [];
      if (isOrga) {
        const { data: dms, error: dmErr } = await supabase
          .from('direct_messages')
          .select('*')
          .eq('party_id', partyId)
          .or(`sender_id.eq.${userId},recipient_id.eq.${userId}`)
          .order('created_at', { ascending: false })
          .limit(500);
        if (dmErr) throw dmErr;
        const byOther = new Map<string, DmThread>();
        for (const m of (dms ?? []) as DirectMessage[]) {
          const otherId = m.sender_id === userId ? m.recipient_id : m.sender_id;
          const t = byOther.get(otherId);
          if (t) t.count += 1;
          else byOther.set(otherId, { otherId, other: null, last: m, count: 1 });
        }
        const otherIds = Array.from(byOther.keys());
        if (otherIds.length > 0) {
          const { data: profs, error: pErr } = await supabase.from('profile_stats').select('*').in('id', otherIds);
          if (pErr) throw pErr;
          for (const p of (profs ?? []) as ProfileStats[]) {
            const t = byOther.get(p.id);
            if (t) t.other = p;
          }
        }
        // Plus récent d'abord ; à date égale, ceux dont le dernier message vient de l'autre (non répondus) en premier
        dmThreads = Array.from(byOther.values()).sort(
          (a, b) =>
            new Date(b.last.created_at).getTime() - new Date(a.last.created_at).getTime() ||
            Number(b.last.sender_id !== userId) - Number(a.last.sender_id !== userId),
        );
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
        dmThreads,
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
      swipeErrorAlert(e);
      await load();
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

  const { party, organizers, acceptedCount, pendingCount, myApp, mySwipe, secrets, dmThreads } = data;
  const isOrga = organizers.some((o) => o.id === userId);
  const isAccepted = myApp?.status === 'accepted';
  const isMember = isOrga || isAccepted;
  const started = new Date(party.starts_at).getTime() <= Date.now();
  const full = acceptedCount >= party.max_guests;
  const neverSwiped = !isOrga && !myApp && !mySwipe;
  const disliked = !isOrga && !myApp && !!mySwipe && !mySwipe.liked;
  // A liké puis retiré sa demande / quitté la fête : peut re-candidater
  const withdrew = !isOrga && !myApp && !!mySwipe?.liked;
  const canApply = party.status === 'open' && !full && !started;

  const goChat = () => router.push({ pathname: '/party/[id]/chat', params: { id: party.id } });
  const goDm = (uid: string) => router.push({ pathname: '/party/[id]/dm/[userId]', params: { id: party.id, userId: uid } });
  const goUser = (uid: string) => router.push({ pathname: '/user/[id]', params: { id: uid } });

  const statusColor =
    myApp?.status === 'accepted' ? colors.like : myApp?.status === 'rejected' ? colors.nope : colors.accent;

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: party.title }} />
      <ScrollView
        style={styles.transparent}
        contentContainerStyle={{ paddingBottom: spacing.xxl }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} progressBackgroundColor={colors.surface} />}
      >
        <Photos photos={party.photos} />

        <View style={styles.body}>
          {party.status !== 'open' ? (
            <View style={[styles.banner, neonGlow(colors.danger, 0.35)]}>
              <Ionicons name={party.status === 'cancelled' ? 'close-circle' : 'pause-circle'} size={20} color={colors.danger} />
              <Text style={styles.bannerText}>
                {party.status === 'cancelled' ? 'Cette fête est annulée.' : 'Les candidatures sont closes.'}
              </Text>
            </View>
          ) : null}

          <NeonTitle color={colors.primary} size={font.h1} style={styles.title}>
            {party.title.toUpperCase()}
          </NeonTitle>
          <LaserLine />
          <View style={styles.chips}>
            <Chip label={partyTypeLabel(party.party_type)} selected color={colors.secondary} />
            {party.min_age ? <Chip label={`${party.min_age}+ ans`} selected color={colors.accent} /> : null}
            {full ? <Chip label="COMPLET" selected color={colors.nope} /> : null}
          </View>

          <GlowCard color={colors.accent} style={styles.infoBox}>
            <View style={styles.infoRow}>
              <Ionicons name="calendar-outline" size={18} color={colors.accent} />
              <Text style={styles.info}>{formatPartyDate(party.starts_at)}</Text>
            </View>
            {party.ends_at ? (
              <View style={styles.infoRow}>
                <Ionicons name="flag-outline" size={18} color={colors.accent} />
                <Text style={styles.info}>Fin : {formatPartyDate(party.ends_at)}</Text>
              </View>
            ) : null}
            <View style={styles.infoRow}>
              <Ionicons name="location-outline" size={18} color={colors.accent} />
              <Text style={styles.info}>
                {party.city} <Text style={styles.muted}>(lieu exact révélé aux accepté·es)</Text>
              </Text>
            </View>
            <View style={styles.infoRow}>
              <Ionicons name="people-outline" size={18} color={colors.accent} />
              <Text style={styles.info}>
                {acceptedCount} / {party.max_guests} accepté·es{full ? ' · COMPLET' : ''}
              </Text>
            </View>
          </GlowCard>

          {party.description ? <Text style={styles.description}>{party.description}</Text> : null}

          {/* ---------- Mon statut ---------- */}
          {isOrga ? (
            <View style={styles.actions}>
              <View style={styles.orgaHead}>
                <Ionicons name="sparkles" size={20} color={colors.secondary} style={neonText(colors.secondary)} />
                <Text style={[styles.statusText, neonText(colors.secondary)]}>Tu organises cette fête</Text>
              </View>
              <Button
                title={pendingCount > 0 ? `Candidats (${pendingCount} en attente)` : 'Candidats'}
                onPress={() => router.push({ pathname: '/party/[id]/applicants', params: { id: party.id } })}
              />
              <Button title="Chat de la fête" variant="secondary" onPress={goChat} />
              <Button
                title="Modifier"
                variant="ghost"
                onPress={() => router.push({ pathname: '/party/[id]/edit', params: { id: party.id } })}
              />
            </View>
          ) : myApp ? (
            <View style={styles.actions}>
              <View style={[styles.statusPill, { borderColor: statusColor }, neonGlow(statusColor, 0.4)]}>
                <View style={styles.statusHead}>
                  <Ionicons
                    name={
                      myApp.status === 'accepted'
                        ? 'checkmark-circle'
                        : myApp.status === 'rejected'
                          ? 'close-circle'
                          : 'hourglass-outline'
                    }
                    size={22}
                    color={statusColor}
                  />
                  <Text style={[styles.statusText, { color: statusColor }, neonText(statusColor)]}>
                    {myApp.status === 'accepted'
                      ? 'Acceptée 🎉'
                      : myApp.status === 'rejected'
                        ? 'Refusée'
                        : 'En attente'}
                  </Text>
                </View>
                <Text style={styles.muted}>
                  {myApp.status === 'accepted'
                    ? 'Tu fais partie de la fête !'
                    : myApp.status === 'rejected'
                      ? 'L’organisateur a refusé ta demande : tu ne peux pas re-candidater à cette fête. Ce sera pour une prochaine fois !'
                      : 'L’organisateur n’a pas encore répondu.'}
                </Text>
              </View>
              {myApp.status === 'pending' ? (
                <Button title="Retirer ma demande" variant="ghost" loading={busy} onPress={() => withdraw(false)} />
              ) : null}
            </View>
          ) : !isOrga && !myApp ? (
            <View style={styles.actions}>
              {disliked && canApply ? <Text style={styles.muted}>Tu avais passé cette fête. Tu as changé d’avis ?</Text> : null}
              {withdrew && canApply ? (
                <Text style={styles.muted}>Tu avais retiré ta demande. Tu peux candidater à nouveau.</Text>
              ) : null}
              {canApply ? (
                <View style={styles.swipeRow}>
                  {neverSwiped ? (
                    <Button title="Pas intéressé·e" variant="ghost" disabled={busy} onPress={() => swipe(false)} style={{ flex: 1 }} />
                  ) : null}
                  <Button
                    title={withdrew ? '♥ Candidater à nouveau' : '♥ Like'}
                    loading={busy}
                    onPress={() => swipe(true)}
                    style={{ flex: 1 }}
                  />
                </View>
              ) : (
                <Text style={styles.muted}>
                  {party.status === 'cancelled'
                    ? 'Cette fête est annulée.'
                    : started
                      ? 'La fête a déjà commencé.'
                      : full
                        ? 'La fête est complète.'
                        : 'Les candidatures ne sont pas ouvertes.'}
                </Text>
              )}
            </View>
          ) : null}

          {/* ---------- Infos privées : pass VIP ---------- */}
          {isMember ? (
            <View style={[styles.ticketShell, neonGlow(colors.like, 0.45)]}>
              <View style={styles.ticket}>
                <LinearGradient
                  pointerEvents="none"
                  colors={[colors.like + '1F', 'transparent', colors.secondary + '1A']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <View style={styles.ticketHead}>
                  <Ionicons name="lock-closed" size={18} color={colors.like} style={neonText(colors.like)} />
                  <Text style={styles.secretTitle}>INFOS PRIVÉES</Text>
                  <View style={styles.vipTag}>
                    <Ionicons name="ticket-outline" size={12} color={colors.bg} />
                    <Text style={styles.vipTagText}>VIP PASS</Text>
                  </View>
                </View>
                {/* Ligne de découpe du ticket */}
                <View style={styles.ticketCut}>
                  <View style={[styles.notch, styles.notchLeft]} />
                  <View style={styles.ticketDash} />
                  <View style={[styles.notch, styles.notchRight]} />
                </View>
                {secrets ? (
                  <>
                    <Text style={styles.secretLabel}>ADRESSE</Text>
                    <Text style={styles.secretText} selectable>
                      {secrets.address.trim() || 'Pas encore renseignée'}
                    </Text>
                    {secrets.private_details.trim() ? (
                      <>
                        <Text style={styles.secretLabel}>DÉTAILS</Text>
                        <Text style={styles.secretText} selectable>
                          {secrets.private_details}
                        </Text>
                      </>
                    ) : null}
                    {secrets.address.trim() || (secrets.exact_lat != null && secrets.exact_lng != null) ? (
                      <Button title="Ouvrir dans Maps" variant="ghost" onPress={() => openMaps(secrets)} />
                    ) : null}
                  </>
                ) : (
                  <Text style={styles.muted}>Aucune info privée pour l’instant.</Text>
                )}
                {!isOrga ? <Button title="Rejoindre le chat" onPress={goChat} /> : null}
                {isAccepted ? (
                  <Button title="Quitter la fête" variant="ghost" loading={busy} onPress={() => withdraw(true)} />
                ) : null}
              </View>
            </View>
          ) : null}

          {isMember && started ? (
            <Button
              title="★ Noter"
              variant="secondary"
              onPress={() => router.push({ pathname: '/party/[id]/rate', params: { id: party.id } })}
              style={{ marginTop: spacing.md }}
            />
          ) : null}

          {/* ---------- Messages privés (organisateurs) ---------- */}
          {isOrga ? (
            <>
              <SectionTitle>Messages privés</SectionTitle>
              {dmThreads.length === 0 ? (
                <Text style={styles.muted}>
                  Aucun message privé pour l’instant. Ouvre la liste des membres dans le chat pour écrire à un·e participant·e.
                </Text>
              ) : (
                dmThreads.map((t) => {
                  const name = t.other?.display_name || 'Sans nom';
                  const photo = t.other?.photos?.[0] ?? null;
                  const fromOther = t.last.sender_id !== userId;
                  return (
                    <Pressable
                      key={t.otherId}
                      style={({ pressed }) => [styles.orgRow, fromOther && styles.dmRowUnread, pressed && { opacity: 0.85 }]}
                      onPress={() => goDm(t.otherId)}
                    >
                      {photo ? (
                        <Image source={{ uri: photo }} style={[styles.orgAvatar, styles.dmAvatar]} contentFit="cover" />
                      ) : (
                        <View style={[styles.orgAvatar, styles.dmAvatar, styles.avatarFallback]}>
                          <Text style={styles.avatarLetter}>{name.charAt(0).toUpperCase()}</Text>
                        </View>
                      )}
                      <View style={{ flex: 1, gap: 2 }}>
                        <View style={styles.orgNameRow}>
                          <Text style={styles.orgName} numberOfLines={1}>
                            {name}
                          </Text>
                          {fromOther ? <View style={[styles.unreadDot, neonGlow(colors.primary, 0.6)]} /> : null}
                        </View>
                        <Text style={[styles.muted, fromOther && styles.dmPreviewUnread]} numberOfLines={1}>
                          {fromOther ? '' : 'Toi : '}
                          {t.last.body}
                        </Text>
                      </View>
                      <View style={styles.dmSide}>
                        <Text style={styles.dmTime}>{formatTime(t.last.created_at)}</Text>
                        <Ionicons name="chevron-forward" size={16} color={colors.secondary} />
                      </View>
                    </Pressable>
                  );
                })
              )}
            </>
          ) : null}

          {/* ---------- Organisateurs ---------- */}
          <SectionTitle>{organizers.length > 1 ? 'Organisateurs' : 'Organisateur'}</SectionTitle>
          {organizers.map((o) => (
            <Pressable
              key={o.id}
              style={({ pressed }) => [styles.orgRow, pressed && { opacity: 0.85 }]}
              onPress={() => goUser(o.id)}
            >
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
                <Pressable style={({ pressed }) => [styles.dmBtn, pressed && { opacity: 0.8 }]} onPress={() => goDm(o.id)}>
                  <Ionicons name="mail-outline" size={14} color={colors.secondary} />
                  <Text style={styles.dmBtnText}>PRIVÉ</Text>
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
  transparent: { backgroundColor: 'transparent' },
  noPhoto: { backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  heroFade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '45%' },
  dots: {
    position: 'absolute',
    bottom: HERO_OVERLAP + spacing.md,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
  },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.text + '66' },
  dotActive: { backgroundColor: colors.primary, width: 18 },
  body: { padding: spacing.lg, gap: spacing.md, marginTop: -HERO_OVERLAP },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.danger,
    borderRadius: radius.md,
    padding: spacing.md,
    backgroundColor: colors.danger + '1A',
  },
  bannerText: { color: colors.text, fontWeight: '800', letterSpacing: 0.5, flexShrink: 1 },
  title: { letterSpacing: 2, lineHeight: font.h1 + 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  infoBox: { padding: spacing.md, gap: spacing.sm },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  info: { color: colors.text, fontSize: font.body, flexShrink: 1 },
  muted: { color: colors.textMuted, fontSize: font.small },
  description: { color: colors.text, fontSize: font.body, lineHeight: 22, opacity: 0.92 },
  actions: { gap: spacing.sm, marginTop: spacing.sm },
  orgaHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.xs },
  statusPill: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    backgroundColor: colors.surface + 'E6',
    gap: spacing.xs,
  },
  statusHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  statusText: { color: colors.text, fontSize: font.title, fontWeight: '900', letterSpacing: 0.5 },
  swipeRow: { flexDirection: 'row', gap: spacing.sm },
  ticketShell: { marginTop: spacing.md, borderRadius: radius.lg },
  ticket: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.like,
    borderRadius: radius.lg,
    backgroundColor: colors.surface + 'F2',
    padding: spacing.lg,
    gap: spacing.sm,
    overflow: 'hidden',
  },
  ticketHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  secretTitle: { flex: 1, color: colors.like, fontSize: font.body + 1, fontWeight: '900', letterSpacing: 2, ...neonText(colors.like) },
  vipTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.like,
    borderRadius: radius.sm,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  vipTagText: { color: colors.bg, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  ticketCut: { flexDirection: 'row', alignItems: 'center', marginHorizontal: -spacing.lg, marginVertical: spacing.xs },
  ticketDash: { flex: 1, borderTopWidth: 1, borderStyle: 'dashed', borderColor: colors.like + '88', marginHorizontal: spacing.xs },
  notch: { width: 18, height: 18, borderRadius: 9, backgroundColor: colors.bg, borderWidth: 1.5, borderColor: colors.like },
  notchLeft: { marginLeft: -9 },
  notchRight: { marginRight: -9 },
  secretLabel: { color: colors.textMuted, fontSize: 11, fontWeight: '800', letterSpacing: 2, marginTop: spacing.xs },
  secretText: { color: colors.text, fontSize: font.body, fontWeight: '600' },
  orgRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface + 'B3',
    borderWidth: 1,
    borderColor: colors.border,
  },
  orgAvatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.surfaceAlt, borderWidth: 1.5, borderColor: colors.secondary },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { color: colors.text, fontWeight: '800', fontSize: font.title },
  orgNameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  orgName: { color: colors.text, fontSize: font.body, fontWeight: '800', flexShrink: 1 },
  dmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: colors.secondary,
    backgroundColor: colors.secondary + '1F',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  dmBtnText: { color: colors.text, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  dmAvatar: { borderColor: colors.primary },
  dmRowUnread: { borderColor: colors.primary + '99' },
  dmPreviewUnread: { color: colors.text, fontWeight: '700' },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary },
  dmSide: { alignItems: 'flex-end', gap: spacing.xs },
  dmTime: { color: colors.textMuted, fontSize: 11, fontWeight: '600' },
});
