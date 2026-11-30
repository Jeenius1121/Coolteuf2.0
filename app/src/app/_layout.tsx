import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Text } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { UpdatePrompt } from '@/components/UpdatePrompt';
import { AuthProvider, useAuth } from '@/lib/auth';
import { colors, font, neonText } from '@/lib/theme';

/** Titre d'en-tête façon enseigne néon. */
function NeonHeaderTitle({ children }: { children: string }) {
  return (
    <Text numberOfLines={1} style={[{ color: colors.text, fontSize: font.body + 2, fontWeight: '900', letterSpacing: 2.5 }, neonText(colors.primary)]}>
      {children.toUpperCase()}
    </Text>
  );
}

function AuthGate() {
  const { session, loading } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    const inAuth = segments[0] === '(auth)';
    if (!session && !inAuth) router.replace('/(auth)/login');
    else if (session && inAuth) router.replace('/');
  }, [session, loading, segments, router]);

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerShadowVisible: false,
        headerTintColor: colors.accent,
        headerTitleStyle: { fontWeight: '900', color: colors.text },
        headerTitle: (props) => <NeonHeaderTitle>{props.children}</NeonHeaderTitle>,
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      <Stack.Screen name="filters" options={{ presentation: 'modal', title: 'Filtres' }} />
      <Stack.Screen name="party/new" options={{ title: 'Nouvelle fête' }} />
      <Stack.Screen name="party/[id]/index" options={{ title: 'Fête' }} />
      <Stack.Screen name="party/[id]/edit" options={{ title: 'Modifier la fête' }} />
      <Stack.Screen name="party/[id]/applicants" options={{ title: 'Candidats' }} />
      <Stack.Screen name="party/[id]/chat" options={{ title: 'Chat' }} />
      <Stack.Screen name="party/[id]/dm/[userId]" options={{ title: 'Message privé' }} />
      <Stack.Screen name="party/[id]/rate" options={{ title: 'Noter' }} />
      <Stack.Screen name="user/[id]" options={{ title: 'Profil' }} />
      <Stack.Screen name="profile/edit" options={{ title: 'Modifier mon profil' }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <SafeAreaProvider>
        <AuthProvider>
          <StatusBar style="light" />
          <AuthGate />
          <UpdatePrompt />
        </AuthProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
