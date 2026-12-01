// Chat de groupe d'une fête : réservé aux organisateurs et aux participants acceptés
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChatView, type ChatSender } from '@/components/ChatView';
import { Button, EmptyState, LaserLine, Loading, NeonTitle, OrganizerBadge, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { errorMessage, formatRating } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { colors, font, neonGlow, neonText, radius, spacing } from '@/lib/theme';
import type { Message, ProfileStats } from '@/lib/types';

// Suffixe unique par montage : deux écrans ouverts sur la même fête n'ont jamais le même topic
let channelSeq = 0;

/** Fusionne des messages sans doublon (par id), triés chronologiquement */
function mergeById(prev: Message[], incoming: Message[]): Message[] {
  if (incoming.length === 0) return prev;
  const map = new Map<number, Message>();
  for (const m of prev) map.set(m.id, m);
  for (const m of incoming) map.set(m.id, m);
  return Array.from(map.values()).sort((a, b) => a.id - b.id);
}

interface Member {
  id: string;
  name: string;
  photo: string | null;
  isOrganizer: boolean;
  profile: ProfileStats | null;
}

export default function PartyChatScreen() {
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const partyId = Array.isArray(rawId) ? rawId[0] : rawId;
  const { userId } = useAuth();
  const router = useRouter();

  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [title, setTitle] = useState('Chat');
  const [members, setMembers] = useState<Member[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [showMembers, setShowMembers] = useState(false);
  const knownIds = useRef<Set<string>>(new Set());
  const [channelSuffix] = useState(() => `${Date.now().toString(36)}-${++channelSeq}`);

  const loadMembers = useCallback(async () => {
    if (!partyId) return;
    const [orgRes, accRes] = await Promise.all([
      supabase.from('party_organizers').select('user_id').eq('party_id', partyId),
      supabase.from('applications').select('user_id').eq('party_id', partyId).eq('status', 'accepted'),
    ]);
    if (orgRes.error) throw orgRes.error;
    if (accRes.error) throw accRes.error;
    const orgIds = new Set(((orgRes.data ?? []) as { user_id: string }[]).map((r) => r.user_id));
    const accIds = ((accRes.data ?? []) as { user_id: string }[]).map((r) => r.user_id);
    const ids = Array.from(new Set([...orgIds, ...accIds]));
    let profiles: ProfileStats[] = [];
    if (ids.length > 0) {
      const { data, error } = await supabase.from('profile_stats').select('*').in('id', ids);
      if (error) throw error;
      profiles = (data ?? []) as ProfileStats[];
    }
    const byId = new Map(profiles.map((p) => [p.id, p]));
    const list: Member[] = ids.map((uid) => {
      const p = byId.get(uid) ?? null;
      return {
        id: uid,
        name: p?.display_name || 'Sans nom',
        photo: p?.photos?.[0] ?? null,
        isOrganizer: orgIds.has(uid),
        profile: p,
      };
    });
    list.sort((a, b) => Number(b.isOrganizer) - Number(a.isOrganizer) || a.name.localeCompare(b.name, 'fr'));
    knownIds.current = new Set(ids);
    setMembers(list);
  }, [partyId]);

  const load = useCallback(async () => {
    if (!partyId || !userId) return;
    try {
      const { data: isMember, error: memberErr } = await supabase.rpc('is_member', { p_party: partyId });
      if (memberErr) throw memberErr;
      if (!isMember) {
        setAllowed(false);
        return;
      }
      const { data: party, error: partyErr } = await supabase.from('parties').select('title').eq('id', partyId).maybeSingle();
      if (partyErr) throw partyErr;
      if (party) setTitle((party as { title: string }).title);

      await loadMembers();
      // L'historique est chargé après l'abonnement temps réel (voir plus bas)
      setAllowed(true);
    } catch (e) {
      Alert.alert('Impossible de charger le chat', errorMessage(e));
      setAllowed((a) => a ?? false);
    }
  }, [partyId, userId, loadMembers]);

  useEffect(() => {
    load();
  }, [load]);

  // Temps réel : on s'abonne AVANT de charger l'historique pour ne rater aucun message,
  // puis on fusionne les deux sources sans doublon (par id).
  useEffect(() => {
    if (!partyId || !allowed) return;
    let cancelled = false;
    let historyRequested = false;

    const fetchHistory = async () => {
      if (historyRequested) return;
      historyRequested = true;
      const { data: msgs, error: msgErr } = await supabase
        .from('messages')
        .select('*')
        .eq('party_id', partyId)
        .order('created_at', { ascending: false })
        .limit(200);
      if (cancelled) return;
      if (msgErr) {
        Alert.alert('Impossible de charger les messages', errorMessage(msgErr));
        return;
      }
      setMessages((prev) => mergeById(prev, (msgs ?? []) as Message[]));
    };

    const channel = supabase
      .channel(`party-chat-${partyId}-${channelSuffix}`)
      .on<Message>(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `party_id=eq.${partyId}` },
        (payload) => {
          const msg = payload.new;
          setMessages((prev) => mergeById(prev, [msg]));
          if (!knownIds.current.has(msg.sender_id)) {
            loadMembers().catch(() => {});
          }
        },
      )
      .subscribe(() => {
        // Premier statut (abonné, erreur ou timeout) : on charge l'historique
        if (!cancelled) void fetchHistory();
      });
    // Filet de sécurité si le temps réel ne répond jamais
    const fallback = setTimeout(() => {
      if (!cancelled) void fetchHistory();
    }, 4000);

    return () => {
      cancelled = true;
      clearTimeout(fallback);
      supabase.removeChannel(channel);
    };
  }, [partyId, allowed, loadMembers, channelSuffix]);

  const senders = useMemo(() => {
    const rec: Record<string, ChatSender> = {};
    for (const m of members) rec[m.id] = { name: m.name, photo: m.photo, isOrganizer: m.isOrganizer };
    return rec;
  }, [members]);

  const onSend = useCallback(
    async (body: string) => {
      if (!partyId || !userId) return;
      const { data, error } = await supabase
        .from('messages')
        .insert({ party_id: partyId, sender_id: userId, body })
        .select()
        .single();
      if (error) throw error;
      const msg = data as Message;
      setMessages((prev) => mergeById(prev, [msg]));
    },
    [partyId, userId],
  );

  const openProfile = (uid: string) => router.push({ pathname: '/user/[id]', params: { id: uid } });
  const meIsOrganizer = members.some((m) => m.id === userId && m.isOrganizer);
  const openDm = (uid: string) => router.push({ pathname: '/party/[id]/dm/[userId]', params: { id: partyId, userId: uid } });

  if (allowed === null || !userId) {
    return (
      <Screen edges={[]}>
        <Stack.Screen options={{ title: 'Chat' }} />
        <Loading />
      </Screen>
    );
  }

  if (!allowed) {
    return (
      <Screen edges={[]}>
        <Stack.Screen options={{ title: 'Chat' }} />
        <EmptyState
          title="Chat réservé"
          subtitle="Seuls les organisateurs et les personnes acceptées à cette fête peuvent accéder au chat."
        >
          <Button title="Voir la fête" variant="ghost" onPress={() => router.replace({ pathname: '/party/[id]', params: { id: partyId } })} />
        </EmptyState>
      </Screen>
    );
  }

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen
        options={{
          title,
          headerRight: () => (
            <Pressable
              onPress={() => setShowMembers(true)}
              hitSlop={10}
              accessibilityLabel={`Membres (${members.length})`}
              style={({ pressed }) => [styles.headerBtn, pressed && { opacity: 0.8 }]}
            >
              <Ionicons name="people" size={16} color={colors.accent} />
              <Text style={styles.headerBtnText}>{members.length}</Text>
            </Pressable>
          ),
        }}
      />
      <ChatView
        messages={messages}
        currentUserId={userId}
        senders={senders}
        onSend={onSend}
        onPressSender={openProfile}
      />

      <Modal visible={showMembers} animationType="slide" transparent onRequestClose={() => setShowMembers(false)}>
        <Pressable style={styles.backdrop} onPress={() => setShowMembers(false)} />
        <SafeAreaView edges={['bottom']} style={[styles.sheet, neonGlow(colors.secondary, 0.6)]}>
          <LaserLine style={styles.sheetLaser} />
          <View style={styles.sheetHandle} />
          <NeonTitle color={colors.secondary} size={font.title} style={styles.sheetTitle}>
            MEMBRES DE LA FÊTE
          </NeonTitle>
          <FlatList
            data={members}
            keyExtractor={(m) => m.id}
            contentContainerStyle={{ paddingBottom: spacing.lg }}
            renderItem={({ item }) => {
              const me = item.id === userId;
              return (
                <Pressable
                  style={({ pressed }) => [styles.memberRow, pressed && { opacity: 0.8 }]}
                  onPress={() => {
                    setShowMembers(false);
                    openProfile(item.id);
                  }}
                >
                  {item.photo ? (
                    <Image source={{ uri: item.photo }} style={[styles.memberAvatar, item.isOrganizer && styles.memberAvatarOrga]} contentFit="cover" />
                  ) : (
                    <View style={[styles.memberAvatar, item.isOrganizer && styles.memberAvatarOrga, styles.avatarFallback]}>
                      <Text style={styles.avatarLetter}>{item.name.charAt(0).toUpperCase()}</Text>
                    </View>
                  )}
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={styles.memberNameRow}>
                      <Text style={[styles.memberName, item.isOrganizer && [{ color: colors.secondary }, neonText(colors.secondary)]]} numberOfLines={1}>
                        {item.name}
                        {me ? ' (toi)' : ''}
                      </Text>
                      {item.isOrganizer ? <OrganizerBadge /> : null}
                    </View>
                    <Text style={styles.memberSub}>
                      {item.isOrganizer
                        ? `Orga : ${formatRating(item.profile?.organizer_rating ?? null, item.profile?.organizer_rating_count ?? 0)}`
                        : `Participant·e : ${formatRating(item.profile?.participant_rating ?? null, item.profile?.participant_rating_count ?? 0)}`}
                    </Text>
                  </View>
                  {!me && (item.isOrganizer || meIsOrganizer) ? (
                    <Pressable
                      style={styles.dmBtn}
                      onPress={() => {
                        setShowMembers(false);
                        openDm(item.id);
                      }}
                    >
                      <Ionicons name="mail-outline" size={14} color={colors.secondary} />
                      <Text style={styles.dmBtnText}>PRIVÉ</Text>
                    </Pressable>
                  ) : null}
                </Pressable>
              );
            }}
          />
        </SafeAreaView>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: colors.accent + '14',
  },
  headerBtnText: { color: colors.accent, fontWeight: '800', fontSize: font.small, letterSpacing: 0.5 },
  backdrop: { flex: 1, backgroundColor: colors.bg + 'B3' },
  sheet: {
    maxHeight: '75%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderTopWidth: 1,
    borderColor: colors.secondary + '88',
    paddingHorizontal: spacing.lg,
    overflow: 'hidden',
  },
  sheetLaser: { position: 'absolute', top: 0, left: 0, right: 0 },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.secondary,
    marginTop: spacing.sm,
  },
  sheetTitle: { letterSpacing: 2, marginVertical: spacing.md },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border + '88',
  },
  memberAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border },
  memberAvatarOrga: { borderColor: colors.secondary, borderWidth: 1.5 },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { color: colors.text, fontWeight: '800', fontSize: font.body },
  memberNameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  memberName: { color: colors.text, fontSize: font.body, fontWeight: '800', flexShrink: 1 },
  memberSub: { color: colors.textMuted, fontSize: 12 },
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
});
