// Interface de chat réutilisable (chat de groupe et messages privés)
import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { OrganizerBadge } from '@/components/ui';
import { errorMessage, formatTime } from '@/lib/format';
import { colors, font, radius, spacing } from '@/lib/theme';

export interface ChatMessage {
  id: string | number;
  sender_id: string;
  body: string;
  created_at: string;
}

export interface ChatSender {
  name: string;
  photo: string | null;
  isOrganizer: boolean;
}

interface Props {
  messages: ChatMessage[];
  currentUserId: string;
  senders: Record<string, ChatSender>;
  onSend: (text: string) => Promise<void>;
  onPressSender?: (userId: string) => void;
  /** Décalage clavier (hauteur du header natif). */
  keyboardOffset?: number;
}

const dayFmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

function sameDay(a: string, b: string): boolean {
  return new Date(a).toDateString() === new Date(b).toDateString();
}

function Avatar({ sender, size = 32 }: { sender: ChatSender | undefined; size?: number }) {
  const style = { width: size, height: size, borderRadius: size / 2 };
  if (sender?.photo) {
    return <Image source={{ uri: sender.photo }} style={[style, styles.avatar]} contentFit="cover" />;
  }
  return (
    <View style={[style, styles.avatar, styles.avatarFallback]}>
      <Text style={styles.avatarLetter}>{(sender?.name || '?').charAt(0).toUpperCase()}</Text>
    </View>
  );
}

export function ChatView({ messages, currentUserId, senders, onSend, onPressSender, keyboardOffset = 90 }: Props) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  // FlatList inversée : le plus récent en premier
  const ordered = useMemo(
    () => [...messages].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()),
    [messages],
  );

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    if (body.length > 2000) {
      Alert.alert('Message trop long', '2000 caractères maximum.');
      return;
    }
    setSending(true);
    try {
      await onSend(body);
      setText('');
    } catch (e) {
      Alert.alert("Le message n'est pas parti", errorMessage(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? keyboardOffset : 0}
    >
      {ordered.length === 0 ? (
        <View style={[styles.flex, styles.empty]}>
          <Text style={styles.emptyText}>Pas encore de message. Lance la conversation ! 🎉</Text>
        </View>
      ) : (
      <FlatList
        style={styles.flex}
        data={ordered}
        inverted
        keyExtractor={(m) => String(m.id)}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item, index }) => {
          const mine = item.sender_id === currentUserId;
          const sender = senders[item.sender_id];
          // index + 1 = message précédent dans le temps (liste inversée)
          const prev = ordered[index + 1];
          const newDay = !prev || !sameDay(prev.created_at, item.created_at);
          const grouped = !!prev && !newDay && prev.sender_id === item.sender_id;
          const isOrga = !!sender?.isOrganizer;

          return (
            <View>
              {newDay ? <Text style={styles.day}>{dayFmt.format(new Date(item.created_at))}</Text> : null}
              <View style={[styles.row, mine ? styles.rowMine : styles.rowOther, grouped && styles.rowGrouped]}>
                {!mine ? (
                  <Pressable
                    disabled={!onPressSender || grouped}
                    onPress={() => onPressSender?.(item.sender_id)}
                    style={styles.avatarSlot}
                  >
                    {grouped ? null : <Avatar sender={sender} />}
                  </Pressable>
                ) : null}
                <View style={[styles.bubbleCol, mine && { alignItems: 'flex-end' }]}>
                  {!mine && !grouped ? (
                    <Pressable
                      disabled={!onPressSender}
                      onPress={() => onPressSender?.(item.sender_id)}
                      style={styles.nameRow}
                    >
                      <Text style={[styles.name, isOrga && { color: colors.secondary }]} numberOfLines={1}>
                        {sender?.name || 'Quelqu’un'}
                      </Text>
                      {isOrga ? <OrganizerBadge /> : null}
                    </Pressable>
                  ) : null}
                  <View
                    style={[
                      styles.bubble,
                      mine ? styles.bubbleMine : isOrga ? styles.bubbleOrga : styles.bubbleOther,
                    ]}
                  >
                    <Text style={[styles.body, mine && { color: colors.primaryText }]}>{item.body}</Text>
                    <Text style={[styles.time, mine && { color: 'rgba(255,255,255,0.75)' }]}>{formatTime(item.created_at)}</Text>
                  </View>
                </View>
              </View>
            </View>
          );
        }}
      />
      )}
      <View style={styles.inputBar}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Écris un message…"
          placeholderTextColor={colors.textMuted}
          style={styles.input}
          multiline
          maxLength={2000}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Envoyer"
          onPress={send}
          disabled={!text.trim() || sending}
          style={({ pressed }) => [
            styles.sendBtn,
            { opacity: !text.trim() || sending ? 0.4 : pressed ? 0.8 : 1 },
          ]}
        >
          <Text style={styles.sendText}>{sending ? '…' : '➤'}</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { padding: spacing.md, gap: 2 },
  empty: { padding: spacing.xl, alignItems: 'center', justifyContent: 'center' },
  emptyText: { color: colors.textMuted, fontSize: font.body, textAlign: 'center' },
  day: {
    color: colors.textMuted,
    fontSize: 12,
    textAlign: 'center',
    marginVertical: spacing.md,
    textTransform: 'capitalize',
  },
  row: { flexDirection: 'row', alignItems: 'flex-end', marginTop: spacing.sm, gap: spacing.sm },
  rowGrouped: { marginTop: 2 },
  rowMine: { justifyContent: 'flex-end' },
  rowOther: { justifyContent: 'flex-start' },
  avatarSlot: { width: 32 },
  avatar: { backgroundColor: colors.surfaceAlt },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { color: colors.text, fontWeight: '700' },
  bubbleCol: { maxWidth: '78%', gap: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginLeft: spacing.xs },
  name: { color: colors.textMuted, fontSize: 12, fontWeight: '700', flexShrink: 1 },
  bubble: { borderRadius: radius.lg, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  bubbleMine: { backgroundColor: colors.primary, borderBottomRightRadius: 4 },
  bubbleOther: { backgroundColor: colors.surfaceAlt, borderBottomLeftRadius: 4 },
  bubbleOrga: {
    backgroundColor: 'rgba(139,92,255,0.22)',
    borderColor: colors.secondary,
    borderWidth: 1,
    borderBottomLeftRadius: 4,
  },
  body: { color: colors.text, fontSize: font.body },
  time: { color: colors.textMuted, fontSize: 10, alignSelf: 'flex-end', marginTop: 2 },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
    padding: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  input: {
    flex: 1,
    maxHeight: 120,
    minHeight: 44,
    backgroundColor: colors.bg,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.lg,
    color: colors.text,
    fontSize: font.body,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendText: { color: colors.primaryText, fontSize: 18, fontWeight: '800' },
});
