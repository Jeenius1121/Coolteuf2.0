// Chat de groupe d'une fête : réservé aux organisateurs et aux participants acceptés
import { Image } from 'expo-image';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChatView, type ChatSender } from '@/components/ChatView';
import { Button, EmptyState, Loading, OrganizerBadge, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { errorMessage, formatRating } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { colors, font, radius, spacing } from '@/lib/theme';
import type { Message, ProfileStats } from '@/lib/types';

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

      const { data: msgs, error: msgErr } = await supabase
        .from('messages')
        .select('*')
        .eq('party_id', partyId)
        .order('created_at', { ascending: false })
        .limit(200);
      if (msgErr) throw msgErr;
      setMessages(((msgs ?? []) as Message[]).reverse());
      setAllowed(true);
    } catch (e) {
      Alert.alert('Impossible de charger le chat', errorMessage(e));
      setAllowed((a) => a ?? false);
    }
  }, [partyId, userId, loadMembers]);

  useEffect(() => {
    load();
  }, [load]);

  // Temps réel : nouveaux messages de la fête
  useEffect(() => {
    if (!partyId || !allowed) return;
    const channel = supabase
      .channel(`party-chat-${partyId}`)
      .on<Message>(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `party_id=eq.${partyId}` },
        (payload) => {
          const msg = payload.new;
          setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
          if (!knownIds.current.has(msg.sender_id)) {
            loadMembers().catch(() => {});
          }
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [partyId, allowed, loadMembers]);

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
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    },
    [partyId, userId],
  );

  const openProfile = (uid: string) => router.push({ pathname: '/user/[id]', params: { id: uid } });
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
          title="🔒 Chat réservé"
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
            <Pressable onPress={() => setShowMembers(true)} hitSlop={10} style={styles.headerBtn}>
              <Text style={styles.headerBtnText}>Membres ({members.length})</Text>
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
        <SafeAreaView edges={['bottom']} style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <Text style={styles.sheetTitle}>Membres de la fête</Text>
          <FlatList
            data={members}
            keyExtractor={(m) => m.id}
            contentContainerStyle={{ paddingBottom: spacing.lg }}
            renderItem={({ item }) => {
              const me = item.id === userId;
              return (
                <Pressable
                  style={styles.memberRow}
                  onPress={() => {
                    setShowMembers(false);
                    openProfile(item.id);
                  }}
                >
                  {item.photo ? (
                    <Image source={{ uri: item.photo }} style={styles.memberAvatar} contentFit="cover" />
                  ) : (
                    <View style={[styles.memberAvatar, styles.avatarFallback]}>
                      <Text style={styles.avatarLetter}>{item.name.charAt(0).toUpperCase()}</Text>
                    </View>
                  )}
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={styles.memberNameRow}>
                      <Text style={[styles.memberName, item.isOrganizer && { color: colors.secondary }]} numberOfLines={1}>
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
                  {item.isOrganizer && !me ? (
                    <Pressable
                      style={styles.dmBtn}
                      onPress={() => {
                        setShowMembers(false);
                        openDm(item.id);
                      }}
                    >
                      <Text style={styles.dmBtnText}>✉️ Privé</Text>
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
  headerBtn: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  headerBtnText: { color: colors.accent, fontWeight: '700', fontSize: font.small },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: {
    maxHeight: '75%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderTopWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    marginTop: spacing.sm,
  },
  sheetTitle: { color: colors.text, fontSize: font.title, fontWeight: '800', marginVertical: spacing.md },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  memberAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceAlt },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { color: colors.text, fontWeight: '700', fontSize: font.body },
  memberNameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  memberName: { color: colors.text, fontSize: font.body, fontWeight: '700', flexShrink: 1 },
  memberSub: { color: colors.textMuted, fontSize: 12 },
  dmBtn: {
    borderWidth: 1,
    borderColor: colors.secondary,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  dmBtnText: { color: colors.text, fontSize: 12, fontWeight: '700' },
});
