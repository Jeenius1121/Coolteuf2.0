// Interface de chat réutilisable (chat de groupe et messages privés)
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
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
import { colors, font, gradients, neonGlow, neonText, radius, spacing } from '@/lib/theme';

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
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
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
          <Ionicons name="chatbubbles-outline" size={44} color={colors.secondary} style={neonText(colors.secondary)} />
          <Text style={[styles.emptyTitle, neonText(colors.primary)]}>SILENCE SUR LE DANCEFLOOR</Text>
          <Text style={styles.emptyText}>Pas encore de message. Lance la conversation !</Text>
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
              {newDay ? (
                <View style={styles.dayRow}>
                  <View style={styles.dayLine} />
                  <Text style={styles.day}>{dayFmt.format(new Date(item.created_at)).toUpperCase()}</Text>
                  <View style={styles.dayLine} />
                </View>
              ) : null}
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
                  {mine ? (
                    <LinearGradient
                      colors={gradients.primary}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={[styles.bubble, styles.bubbleMine, neonGlow(colors.primary, 0.45)]}
                    >
                      <Text style={[styles.body, styles.bodyMine]}>{item.body}</Text>
                      <Text style={[styles.time, styles.timeMine]}>{formatTime(item.created_at)}</Text>
                    </LinearGradient>
                  ) : (
                    <View style={[styles.bubble, isOrga ? [styles.bubbleOrga, neonGlow(colors.secondary, 0.4)] : styles.bubbleOther]}>
                      <Text style={styles.body}>{item.body}</Text>
                      <Text style={styles.time}>{formatTime(item.created_at)}</Text>
                    </View>
                  )}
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
          selectionColor={colors.primary}
          cursorColor={colors.primary}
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
            styles.sendShell,
            !!text.trim() && !sending && neonGlow(colors.primary, 0.7),
            { opacity: !text.trim() || sending ? 0.4 : pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.94 : 1 }] },
          ]}
        >
          <LinearGradient colors={gradients.primary} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.sendBtn}>
            {sending ? (
              <Ionicons name="ellipsis-horizontal" size={20} color={colors.primaryText} />
            ) : (
              <Ionicons name="send" size={18} color={colors.primaryText} style={{ marginLeft: 2 }} />
            )}
          </LinearGradient>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: 'transparent' },
  list: { padding: spacing.md, gap: 2 },
  empty: { padding: spacing.xl, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  emptyTitle: { color: colors.text, fontSize: font.body, fontWeight: '900', letterSpacing: 2, textAlign: 'center' },
  emptyText: { color: colors.textMuted, fontSize: font.body, textAlign: 'center' },
  dayRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginVertical: spacing.md },
  dayLine: { flex: 1, height: 1, backgroundColor: colors.secondary + '44' },
  day: {
    color: colors.accent,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 2,
    textAlign: 'center',
    ...neonText(colors.accent),
  },
  row: { flexDirection: 'row', alignItems: 'flex-end', marginTop: spacing.sm, gap: spacing.sm },
  rowGrouped: { marginTop: 3 },
  rowMine: { justifyContent: 'flex-end' },
  rowOther: { justifyContent: 'flex-start' },
  avatarSlot: { width: 32 },
  avatar: { backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.secondary + '88' },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { color: colors.text, fontWeight: '800' },
  bubbleCol: { maxWidth: '78%', gap: 3 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginLeft: spacing.xs },
  name: { color: colors.textMuted, fontSize: 11, fontWeight: '800', letterSpacing: 0.5, flexShrink: 1 },
  bubble: { borderRadius: radius.lg, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  bubbleMine: { borderBottomRightRadius: 4 },
  bubbleOther: {
    backgroundColor: colors.surface + 'D9',
    borderWidth: 1,
    borderColor: colors.border,
    borderBottomLeftRadius: 4,
  },
  bubbleOrga: {
    backgroundColor: colors.secondary + '26',
    borderColor: colors.secondary,
    borderWidth: 1,
    borderBottomLeftRadius: 4,
  },
  body: { color: colors.text, fontSize: font.body, lineHeight: 21 },
  bodyMine: { color: colors.primaryText },
  time: { color: colors.textMuted, fontSize: 10, alignSelf: 'flex-end', marginTop: 2 },
  timeMine: { color: colors.primaryText, opacity: 0.75 },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
    padding: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.secondary + '55',
    backgroundColor: colors.bg + 'E6',
  },
  input: {
    flex: 1,
    maxHeight: 120,
    minHeight: 44,
    backgroundColor: colors.surface + 'CC',
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.lg,
    color: colors.text,
    fontSize: font.body,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  sendShell: { width: 44, height: 44, borderRadius: 22 },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
