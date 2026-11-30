// Pile de cartes « à la Tinder » : glisser à droite = like, à gauche = nope.
import { useCallback, useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { colors, radius, spacing } from '@/lib/theme';

export interface SwipeDeckProps<T> {
  items: T[];
  keyExtractor: (item: T) => string;
  renderCard: (item: T) => ReactNode;
  onSwipe: (item: T, liked: boolean) => void;
  empty?: ReactNode;
}

type CardControl = { swipe: (liked: boolean) => void };

const SWIPE_OUT_MS = 220;

export function SwipeDeck<T>({ items, keyExtractor, renderCard, onSwipe, empty }: SwipeDeckProps<T>) {
  const { width } = useWindowDimensions();
  const progress = useSharedValue(0); // 0..1 : avancement du swipe de la carte du dessus
  const controlRef = useRef<CardControl | null>(null);

  const top = items[0];
  const next = items[1];
  const topKey = top !== undefined ? keyExtractor(top) : null;

  const handleSwiped = useCallback(
    (liked: boolean) => {
      if (top === undefined) return;
      onSwipe(top, liked);
    },
    [top, onSwipe],
  );

  const nextStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(progress.value, [0, 1], [0.94, 1], Extrapolation.CLAMP) }],
    opacity: interpolate(progress.value, [0, 1], [0.7, 1], Extrapolation.CLAMP),
  }));

  if (top === undefined || topKey === null) {
    return <View style={styles.emptyWrap}>{empty ?? null}</View>;
  }

  const press = (liked: boolean) => {
    controlRef.current?.swipe(liked);
  };

  return (
    <View style={styles.root}>
      <View style={styles.stack}>
        {next !== undefined ? (
          <Animated.View key={`next-${keyExtractor(next)}`} pointerEvents="none" style={[styles.card, nextStyle]}>
            {renderCard(next)}
          </Animated.View>
        ) : null}
        <TopCard
          key={topKey}
          width={width}
          progress={progress}
          controlRef={controlRef}
          onSwiped={handleSwiped}
        >
          {renderCard(top)}
        </TopCard>
      </View>

      <View style={styles.buttons}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Pas intéressé"
          onPress={() => press(false)}
          style={({ pressed }) => [styles.roundBtn, styles.nopeBtn, pressed && styles.pressed]}
        >
          <Text style={[styles.btnIcon, { color: colors.nope }]}>✕</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="J'aime"
          onPress={() => press(true)}
          style={({ pressed }) => [styles.roundBtn, styles.likeBtn, pressed && styles.pressed]}
        >
          <Text style={[styles.btnIcon, { color: colors.like }]}>♥</Text>
        </Pressable>
      </View>
    </View>
  );
}

function TopCard({
  children,
  width,
  progress,
  controlRef,
  onSwiped,
}: {
  children: ReactNode;
  width: number;
  progress: SharedValue<number>;
  controlRef: RefObject<CardControl | null>;
  onSwiped: (liked: boolean) => void;
}) {
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const gone = useSharedValue(false);
  const threshold = width * 0.28;
  const outX = width * 1.5;

  // Carte fraîchement montée : la carte suivante repart de l'arrière
  useEffect(() => {
    progress.value = 0;
  }, [progress]);

  const finish = useCallback((liked: boolean) => onSwiped(liked), [onSwiped]);

  // Swipe déclenché par les boutons
  useEffect(() => {
    controlRef.current = {
      swipe: (liked: boolean) => {
        if (gone.value) return;
        gone.value = true;
        progress.value = withTiming(1, { duration: SWIPE_OUT_MS });
        ty.value = withTiming(-20, { duration: SWIPE_OUT_MS });
        tx.value = withTiming(liked ? outX : -outX, { duration: SWIPE_OUT_MS }, (finished) => {
          'worklet';
          if (finished) scheduleOnRN(finish, liked);
        });
      },
    };
    return () => {
      controlRef.current = null;
    };
  }, [controlRef, gone, progress, tx, ty, outX, finish]);

  const pan = usePanGesture({
    activeOffsetX: [-12, 12],
    failOffsetY: [-40, 40],
    onUpdate: (e) => {
      'worklet';
      if (gone.value) return;
      tx.value = e.translationX;
      ty.value = e.translationY * 0.3;
      progress.value = Math.min(1, Math.abs(e.translationX) / threshold);
    },
    onDeactivate: (e) => {
      'worklet';
      if (gone.value) return;
      const flung = Math.abs(e.velocityX) > 900 && Math.sign(e.velocityX) === Math.sign(e.translationX);
      if (Math.abs(e.translationX) > threshold || flung) {
        const liked = e.translationX > 0;
        gone.value = true;
        progress.value = withTiming(1, { duration: SWIPE_OUT_MS });
        tx.value = withTiming(liked ? outX : -outX, { duration: SWIPE_OUT_MS }, (finished) => {
          'worklet';
          if (finished) scheduleOnRN(finish, liked);
        });
      } else {
        tx.value = withSpring(0);
        ty.value = withSpring(0);
        progress.value = withSpring(0);
      }
    },
  });

  const cardStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: tx.value },
      { translateY: ty.value },
      { rotate: `${interpolate(tx.value, [-width, 0, width], [-14, 0, 14], Extrapolation.CLAMP)}deg` },
    ],
  }));
  const likeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(tx.value, [0, threshold * 0.8], [0, 1], Extrapolation.CLAMP),
  }));
  const nopeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(tx.value, [-threshold * 0.8, 0], [1, 0], Extrapolation.CLAMP),
  }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[styles.card, cardStyle]}>
        {children}
        <Animated.View pointerEvents="none" style={[styles.stamp, styles.likeStamp, likeStyle]}>
          <Text style={[styles.stampText, { color: colors.like }]}>LIKE</Text>
        </Animated.View>
        <Animated.View pointerEvents="none" style={[styles.stamp, styles.nopeStamp, nopeStyle]}>
          <Text style={[styles.stampText, { color: colors.nope }]}>NOPE</Text>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  emptyWrap: { flex: 1 },
  stack: { flex: 1, marginHorizontal: spacing.md, marginTop: spacing.sm },
  card: {
    ...StyleSheet.absoluteFill,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  stamp: {
    position: 'absolute',
    top: 36,
    borderWidth: 4,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    backgroundColor: 'rgba(0,0,0,0.25)',
  },
  likeStamp: { left: 24, borderColor: colors.like, transform: [{ rotate: '-16deg' }] },
  nopeStamp: { right: 24, borderColor: colors.nope, transform: [{ rotate: '16deg' }] },
  stampText: { fontSize: 34, fontWeight: '900', letterSpacing: 2 },
  buttons: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.xxl,
    paddingVertical: spacing.md,
  },
  roundBtn: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 2,
  },
  nopeBtn: { borderColor: colors.nope },
  likeBtn: { borderColor: colors.like },
  pressed: { opacity: 0.7, transform: [{ scale: 0.94 }] },
  btnIcon: { fontSize: 28, fontWeight: '800' },
});
