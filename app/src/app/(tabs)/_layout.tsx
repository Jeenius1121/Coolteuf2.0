import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Tabs } from 'expo-router/js-tabs';
import type { ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, gradients, neonText } from '@/lib/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

function TabIcon({ name, focused }: { name: IconName; focused: boolean }) {
  return (
    <View style={styles.iconWrap}>
      <Ionicons
        name={focused ? name : (`${name}-outline` as IconName)}
        size={focused ? 25 : 23}
        color={focused ? colors.primary : colors.textMuted}
        style={focused ? neonText(colors.primary) : undefined}
      />
    </View>
  );
}

/** Barre d'onglets noire vitrée, liseré laser en haut. */
function TabBarBackground() {
  return (
    <View style={StyleSheet.absoluteFill}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg + 'F2' }]} />
      <LinearGradient
        colors={gradients.laser}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={styles.laser}
      />
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: { backgroundColor: colors.bg, borderTopWidth: 0, elevation: 0, height: 64, paddingTop: 6 },
        tabBarBackground: () => <TabBarBackground />,
        tabBarLabelStyle: { fontWeight: '800', fontSize: 10, letterSpacing: 1, textTransform: 'uppercase' },
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: 'Découvrir', tabBarIcon: ({ focused }) => <TabIcon name="flame" focused={focused} /> }}
      />
      <Tabs.Screen
        name="organize"
        options={{ title: 'Organiser', tabBarIcon: ({ focused }) => <TabIcon name="sparkles" focused={focused} /> }}
      />
      <Tabs.Screen
        name="chats"
        options={{ title: 'Mes fêtes', tabBarIcon: ({ focused }) => <TabIcon name="chatbubbles" focused={focused} /> }}
      />
      <Tabs.Screen
        name="profile"
        options={{ title: 'Profil', tabBarIcon: ({ focused }) => <TabIcon name="person" focused={focused} /> }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  iconWrap: { alignItems: 'center', justifyContent: 'center', minWidth: 32 },
  laser: { position: 'absolute', top: 0, left: 0, right: 0, height: StyleSheet.hairlineWidth * 2, opacity: 0.85 },
});
