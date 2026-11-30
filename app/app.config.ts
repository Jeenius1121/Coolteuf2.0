import type { ExpoConfig } from 'expo/config';

// BUILD_NUMBER est fourni par la CI GitHub (numéro de build croissant).
// Il sert de versionCode Android et permet à l'app de détecter les mises à jour.
const buildNumber = Number(process.env.BUILD_NUMBER ?? '1');

const config: ExpoConfig = {
  name: 'Cool',
  slug: 'cool',
  scheme: 'cool',
  version: `1.0.${buildNumber}`,
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'dark',
  backgroundColor: '#0E0B16',
  android: {
    package: 'com.coolteuf.cool',
    versionCode: buildNumber,
    adaptiveIcon: {
      backgroundColor: '#0E0B16',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    // Nécessaire pour installer les mises à jour téléchargées depuis l'app
    permissions: ['REQUEST_INSTALL_PACKAGES', 'ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION'],
    blockedPermissions: ['android.permission.RECORD_AUDIO', 'android.permission.SYSTEM_ALERT_WINDOW'],
    predictiveBackGestureEnabled: false,
  },
  plugins: [
    'expo-router',
    'expo-image',
    '@react-native-community/datetimepicker',
    [
      'expo-location',
      { locationWhenInUsePermission: 'Cool utilise ta position pour te montrer les fêtes autour de toi.' },
    ],
    [
      'expo-image-picker',
      { photosPermission: 'Cool a besoin de tes photos pour ton profil et tes fêtes.' },
    ],
  ],
  experiments: { typedRoutes: false },
  extra: {
    supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
    supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '',
    // Dépôt GitHub dont les "Releases" contiennent les APK de mise à jour
    updateRepo: process.env.UPDATE_REPO ?? 'jeenius1121/coolteuf2.0',
    buildNumber,
  },
};

export default config;
