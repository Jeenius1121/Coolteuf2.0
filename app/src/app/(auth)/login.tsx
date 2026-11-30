// Connexion / inscription par e-mail + mot de passe
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Screen, TextField } from '@/components/ui';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { colors, font, neonText, radius, spacing } from '@/lib/theme';

type Mode = 'signin' | 'signup';

/** Traduit les erreurs Supabase Auth en messages sympas. */
function friendlyAuthError(e: unknown): string {
  const raw = e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : String(e);
  const msg = raw.toLowerCase();
  if (msg.includes('invalid login credentials')) return 'E-mail ou mot de passe incorrect.';
  if (msg.includes('email not confirmed')) return 'Confirme d’abord ton adresse e-mail grâce au lien reçu par mail.';
  if (msg.includes('already registered') || msg.includes('already exists'))
    return 'Un compte existe déjà avec cet e-mail. Connecte-toi plutôt !';
  if (msg.includes('password') && (msg.includes('at least') || msg.includes('short') || msg.includes('weak')))
    return 'Ton mot de passe est trop faible : au moins 6 caractères.';
  if (msg.includes('invalid') && msg.includes('email')) return 'Cette adresse e-mail n’a pas l’air valide.';
  if (msg.includes('rate limit') || msg.includes('too many') || msg.includes('security purposes'))
    return 'Trop de tentatives. Patiente un peu avant de réessayer.';
  if (msg.includes('network') || msg.includes('fetch')) return 'Pas de connexion internet ? Vérifie ton réseau.';
  if (msg.includes('signups not allowed') || msg.includes('signup is disabled'))
    return 'Les inscriptions sont désactivées pour le moment.';
  return raw || 'Une erreur est survenue.';
}

function SetupMessage() {
  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <Logo />
      <View style={styles.setupBox}>
        <Text style={styles.setupTitle}>⚙️ Configuration manquante</Text>
        <Text style={styles.setupText}>
          Cette version de Cool n’est pas reliée à un serveur Supabase.{'\n\n'}
          Ajoute les secrets <Text style={styles.code}>EXPO_PUBLIC_SUPABASE_URL</Text> et{' '}
          <Text style={styles.code}>EXPO_PUBLIC_SUPABASE_ANON_KEY</Text> dans les réglages du dépôt GitHub (Settings →
          Secrets and variables → Actions), puis relance la compilation. Tout est expliqué dans le README.
        </Text>
      </View>
    </ScrollView>
  );
}

function Logo() {
  return (
    <View style={styles.logoBox}>
      <Text style={styles.logo}>Cool</Text>
      <Text style={styles.tagline}>Trouve ta prochaine soirée 🪩</Text>
    </View>
  );
}

export default function LoginScreen() {
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(false);

  if (!isSupabaseConfigured) {
    return (
      <Screen edges={['top', 'bottom']}>
        <SetupMessage />
      </Screen>
    );
  }

  const submit = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      Alert.alert('Oups', 'Remplis ton e-mail et ton mot de passe.');
      return;
    }
    if (mode === 'signup') {
      const name = displayName.trim();
      if (name.length < 2) {
        Alert.alert('Oups', 'Choisis un prénom ou pseudo (2 caractères minimum).');
        return;
      }
      if (name.length > 40) {
        Alert.alert('Oups', 'Ton prénom ou pseudo est trop long (40 caractères max).');
        return;
      }
      if (password.length < 6) {
        Alert.alert('Oups', 'Ton mot de passe doit faire au moins 6 caractères.');
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
        if (error) throw error;
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: { data: { display_name: displayName.trim() } },
        });
        if (error) throw error;
        if (!data.session) {
          Alert.alert(
            'Presque fini ! 📬',
            'On t’a envoyé un e-mail de confirmation. Clique sur le lien puis reviens te connecter.',
          );
          setMode('signin');
        }
      }
      // La redirection est gérée par le layout racine dès que la session existe.
    } catch (e) {
      Alert.alert(mode === 'signin' ? 'Connexion impossible' : 'Inscription impossible', friendlyAuthError(e));
    } finally {
      setLoading(false);
    }
  };

  const isSignup = mode === 'signup';

  return (
    <Screen edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Logo />

          <View style={styles.form}>
            <Text style={styles.formTitle}>{isSignup ? 'Crée ton compte' : 'Content de te revoir 👋'}</Text>

            {isSignup ? (
              <TextField
                label="Prénom ou pseudo"
                value={displayName}
                onChangeText={setDisplayName}
                placeholder="Ex. Léa"
                autoCapitalize="words"
                maxLength={40}
                returnKeyType="next"
              />
            ) : null}

            <TextField
              label="E-mail"
              value={email}
              onChangeText={setEmail}
              placeholder="toi@exemple.fr"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              autoComplete="email"
              textContentType="emailAddress"
              returnKeyType="next"
            />

            <TextField
              label="Mot de passe"
              value={password}
              onChangeText={setPassword}
              placeholder={isSignup ? '6 caractères minimum' : '••••••'}
              secureTextEntry
              autoCapitalize="none"
              autoComplete={isSignup ? 'new-password' : 'current-password'}
              textContentType={isSignup ? 'newPassword' : 'password'}
              returnKeyType="go"
              onSubmitEditing={submit}
            />

            <Button title={isSignup ? 'Créer mon compte' : 'Se connecter'} onPress={submit} loading={loading} />

            <Pressable onPress={() => setMode(isSignup ? 'signin' : 'signup')} disabled={loading} style={styles.switch}>
              <Text style={styles.switchText}>
                {isSignup ? 'Déjà un compte ? ' : 'Pas encore de compte ? '}
                <Text style={styles.switchLink}>{isSignup ? 'Connecte-toi' : 'Inscris-toi'}</Text>
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, justifyContent: 'center', padding: spacing.xl, gap: spacing.xl },
  logoBox: { alignItems: 'center', gap: spacing.sm },
  logo: { color: colors.primary, fontSize: 64, fontWeight: '900', letterSpacing: 2, ...neonText(colors.primary) },
  tagline: { color: colors.accent, fontSize: font.body + 1, fontWeight: '600' },
  form: {
    gap: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
  },
  formTitle: { color: colors.text, fontSize: font.title, fontWeight: '800' },
  switch: { alignItems: 'center', paddingVertical: spacing.sm },
  switchText: { color: colors.textMuted, fontSize: font.body },
  switchLink: { color: colors.accent, fontWeight: '700' },
  setupBox: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.danger,
    padding: spacing.xl,
    gap: spacing.md,
  },
  setupTitle: { color: colors.text, fontSize: font.title, fontWeight: '800' },
  setupText: { color: colors.text, fontSize: font.body, lineHeight: 22 },
  code: { color: colors.accent, fontFamily: Platform.OS === 'android' ? 'monospace' : 'Menlo' },
});
