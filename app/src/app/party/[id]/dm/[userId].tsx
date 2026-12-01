// Conversation privée dans le cadre d'une fête : entre un membre et un organisateur
import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { ChatView, type ChatSender } from '@/components/ChatView';
import { Button, EmptyState, LaserLine, Loading, OrganizerBadge, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { colors, font, neonText, spacing } from '@/lib/theme';
import type { DirectMessage, ProfileStats } from '@/lib/types';

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

// Suffixe unique par montage pour le topic du canal temps réel
let channelSeq = 0;

/** Fusionne des messages sans doublon (par id), triés chronologiquement */
function mergeById(prev: DirectMessage[], incoming: DirectMessage[]): DirectMessage[] {
  if (incoming.length === 0) return prev;
  const map = new Map<number, DirectMessage>();
  for (const m of prev) map.set(m.id, m);
  for (const m of incoming) map.set(m.id, m);
  return Array.from(map.values()).sort((a, b) => a.id - b.id);
}

type Access = { ok: true; meOrga: boolean; otherOrga: boolean } | { ok: false; reason: string };

export default function DirectMessageScreen() {
  const params = useLocalSearchParams<{ id: string; userId: string }>();
  const partyId = first(params.id);
  const otherId = first(params.userId);
  const { userId, profile } = useAuth();
  const router = useRouter();

  const [access, setAccess] = useState<Access | null>(null);
  const [other, setOther] = useState<ProfileStats | null>(null);
  const [partyTitle, setPartyTitle] = useState('');
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [channelSuffix] = useState(() => `${Date.now().toString(36)}-${++channelSeq}`);

  const load = useCallback(async () => {
    if (!partyId || !otherId || !userId) return;
    if (otherId === userId) {
      setAccess({ ok: false, reason: 'Tu ne peux pas t’envoyer un message privé à toi-même 😅' });
      return;
    }
    try {
      const [meMember, otherMember, meOrga, otherOrga, otherRes, partyRes] = await Promise.all([
        supabase.rpc('is_member', { p_party: partyId, p_user: userId }),
        supabase.rpc('is_member', { p_party: partyId, p_user: otherId }),
        supabase.rpc('is_organizer', { p_party: partyId, p_user: userId }),
        supabase.rpc('is_organizer', { p_party: partyId, p_user: otherId }),
        supabase.from('profile_stats').select('*').eq('id', otherId).maybeSingle(),
        supabase.from('parties').select('title').eq('id', partyId).maybeSingle(),
      ]);
      for (const r of [meMember, otherMember, meOrga, otherOrga, otherRes, partyRes]) {
        if (r.error) throw r.error;
      }
      setOther((otherRes.data as ProfileStats | null) ?? null);
      setPartyTitle((partyRes.data as { title: string } | null)?.title ?? '');

      if (!meMember.data) {
        setAccess({
          ok: false,
          reason: 'Tu dois faire partie de cette fête (organisateur ou personne acceptée) pour échanger des messages privés.',
        });
        return;
      }
      if (!otherMember.data) {
        setAccess({ ok: false, reason: 'Cette personne ne fait pas (ou plus) partie de la fête.' });
        return;
      }
      if (!meOrga.data && !otherOrga.data) {
        setAccess({
          ok: false,
          reason: 'Les messages privés sont possibles uniquement avec un organisateur de la fête.',
        });
        return;
      }

      // L'historique est chargé après l'abonnement temps réel (voir plus bas)
      setAccess({ ok: true, meOrga: !!meOrga.data, otherOrga: !!otherOrga.data });
    } catch (e) {
      Alert.alert('Impossible de charger la conversation', errorMessage(e));
      setAccess({ ok: false, reason: 'Une erreur est survenue. Réessaie plus tard.' });
    }
  }, [partyId, otherId, userId]);

  useEffect(() => {
    load();
  }, [load]);

  const ok = access?.ok === true;

  // Temps réel : abonnement AVANT le chargement de l'historique, fusion sans doublon.
  // On filtre par fête côté serveur, puis on garde uniquement cette paire (dans les deux sens).
  useEffect(() => {
    if (!ok || !partyId || !otherId || !userId) return;
    let cancelled = false;
    let historyRequested = false;

    const fetchHistory = async () => {
      if (historyRequested) return;
      historyRequested = true;
      const { data, error } = await supabase
        .from('direct_messages')
        .select('*')
        .eq('party_id', partyId)
        .or(
          `and(sender_id.eq.${userId},recipient_id.eq.${otherId}),and(sender_id.eq.${otherId},recipient_id.eq.${userId})`,
        )
        .order('created_at', { ascending: false })
        .limit(200);
      if (cancelled) return;
      if (error) {
        Alert.alert('Impossible de charger la conversation', errorMessage(error));
        return;
      }
      setMessages((prev) => mergeById(prev, (data ?? []) as DirectMessage[]));
    };

    const channel = supabase
      .channel(`dm-${partyId}-${[userId, otherId].sort().join('-')}-${channelSuffix}`)
      .on<DirectMessage>(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'direct_messages', filter: `party_id=eq.${partyId}` },
        (payload) => {
          const m = payload.new;
          const inPair =
            (m.sender_id === userId && m.recipient_id === otherId) ||
            (m.sender_id === otherId && m.recipient_id === userId);
          if (!inPair) return;
          setMessages((prev) => mergeById(prev, [m]));
        },
      )
      .subscribe(() => {
        // Premier statut (abonné, erreur ou timeout) : on charge l'historique
        if (!cancelled) void fetchHistory();
      });
    const fallback = setTimeout(() => {
      if (!cancelled) void fetchHistory();
    }, 4000);

    return () => {
      cancelled = true;
      clearTimeout(fallback);
      supabase.removeChannel(channel);
    };
  }, [ok, partyId, otherId, userId, channelSuffix]);

  const senders = useMemo(() => {
    const rec: Record<string, ChatSender> = {};
    if (access?.ok && otherId) {
      rec[otherId] = { name: other?.display_name || 'Sans nom', photo: other?.photos?.[0] ?? null, isOrganizer: access.otherOrga };
    }
    if (access?.ok && userId) {
      rec[userId] = { name: profile?.display_name || 'Moi', photo: profile?.photos?.[0] ?? null, isOrganizer: access.meOrga };
    }
    return rec;
  }, [access, other, otherId, profile, userId]);

  const onSend = useCallback(
    async (body: string) => {
      if (!partyId || !otherId || !userId) return;
      const { data, error } = await supabase
        .from('direct_messages')
        .insert({ party_id: partyId, sender_id: userId, recipient_id: otherId, body })
        .select()
        .single();
      if (error) throw error;
      const m = data as DirectMessage;
      setMessages((prev) => mergeById(prev, [m]));
    },
    [partyId, otherId, userId],
  );

  const otherName = other?.display_name || 'Message privé';
  const openProfile = () => otherId && router.push({ pathname: '/user/[id]', params: { id: otherId } });

  if (!access || !userId) {
    return (
      <Screen edges={[]}>
        <Stack.Screen options={{ title: 'Message privé' }} />
        <Loading />
      </Screen>
    );
  }

  if (!access.ok) {
    return (
      <Screen edges={[]}>
        <Stack.Screen options={{ title: 'Message privé' }} />
        <EmptyState title="Pas possible" subtitle={access.reason}>
          {partyId ? (
            <Button
              title="Voir la fête"
              variant="ghost"
              onPress={() => router.replace({ pathname: '/party/[id]', params: { id: partyId } })}
            />
          ) : null}
        </EmptyState>
      </Screen>
    );
  }

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: otherName }} />
      <Pressable style={({ pressed }) => [styles.banner, pressed && { opacity: 0.85 }]} onPress={openProfile}>
        <View style={styles.bannerRow}>
          <Text
            style={[styles.bannerName, access.otherOrga && [{ color: colors.secondary }, neonText(colors.secondary)]]}
            numberOfLines={1}
          >
            {otherName}
          </Text>
          {access.otherOrga ? <OrganizerBadge /> : null}
        </View>
        <View style={styles.bannerRow}>
          <Ionicons name="lock-closed" size={11} color={colors.accent} />
          <Text style={styles.bannerSub} numberOfLines={1}>
            CONVERSATION PRIVÉE · {partyTitle.toUpperCase()}
          </Text>
        </View>
      </Pressable>
      <LaserLine />
      <ChatView messages={messages} currentUserId={userId} senders={senders} onSend={onSend} onPressSender={() => openProfile()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  banner: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surface + 'CC',
    gap: 3,
  },
  bannerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  bannerName: { color: colors.text, fontSize: font.body, fontWeight: '900', letterSpacing: 0.5, flexShrink: 1 },
  bannerSub: { color: colors.accent, fontSize: 10, fontWeight: '800', letterSpacing: 1.5, flexShrink: 1 },
});
