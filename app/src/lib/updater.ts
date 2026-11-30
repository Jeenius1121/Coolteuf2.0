// Mises à jour in-app : la CI publie chaque build comme "GitHub Release" (tag build-<N>,
// asset cool.apk). L'app compare N à son propre versionCode et propose de télécharger
// puis d'installer le nouvel APK par-dessus (même clé de signature => données conservées).
import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { File, Paths } from 'expo-file-system';
import * as IntentLauncher from 'expo-intent-launcher';
import { Platform } from 'react-native';

export interface UpdateInfo {
  build: number;
  version: string;
  notes: string;
  apkUrl: string;
  /** Taille de l'APK en octets (si connue), pour la barre de progression */
  size?: number;
}

const extra = (Constants.expoConfig?.extra ?? {}) as { updateRepo?: string; buildNumber?: number };

export const UPDATE_REPO = extra.updateRepo || 'jeenius1121/coolteuf2.0';
const APK_ASSET_NAME = 'cool.apk';
const APK_MIME = 'application/vnd.android.package-archive';
const FLAG_GRANT_READ_URI_PERMISSION = 1;

/** Numéro de build installé (versionCode Android). */
export function currentBuild(): number {
  const native = Number(Application.nativeBuildVersion);
  if (Number.isFinite(native) && native > 0) return native;
  const fromConfig = Number(extra.buildNumber);
  return Number.isFinite(fromConfig) ? fromConfig : 0;
}

/** Libellé de version affiché à l'utilisateur, ex. « 1.0.42 ». */
export function currentVersionLabel(): string {
  return Application.nativeApplicationVersion || `1.0.${currentBuild()}`;
}

/** Les mises à jour in-app ne fonctionnent que sur Android (installation d'APK). */
export function updatesSupported(): boolean {
  return Platform.OS === 'android';
}

interface GithubAsset {
  name: string;
  browser_download_url: string;
  size?: number;
}
interface GithubRelease {
  tag_name: string;
  name: string | null;
  body: string | null;
  draft?: boolean;
  prerelease?: boolean;
  assets: GithubAsset[];
}

/** Nombre de releases examinées (les plus récentes d'abord, côté GitHub). */
const RELEASES_PAGE_SIZE = 20;

/** Extrait N d'un tag « build-N », ou null si le tag ne suit pas ce format. */
function buildNumberFromTag(tag: string | null | undefined): number | null {
  const match = /^build-(\d+)$/.exec(tag ?? '');
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/**
 * Cherche la release GitHub la plus récente. On ne se fie pas à « latest » : des builds
 * de plusieurs branches peuvent se terminer dans le désordre. On liste donc les dernières
 * releases, on ignore les brouillons, et on garde le plus grand N (tag build-N) qui possède
 * bien un asset cool.apk. Renvoie ses infos seulement si N dépasse la version installée,
 * sinon null. Ignoré hors Android, et en dev sauf si `force`.
 * Lance une erreur (message en français) si GitHub est injoignable — à afficher seulement
 * lors d'une vérification manuelle.
 */
export async function checkForUpdate(options: { force?: boolean } = {}): Promise<UpdateInfo | null> {
  if (!updatesSupported()) return null;
  if (__DEV__ && !options.force) return null;

  let res: Response;
  try {
    res = await fetch(`https://api.github.com/repos/${UPDATE_REPO}/releases?per_page=${RELEASES_PAGE_SIZE}`, {
      headers: { Accept: 'application/vnd.github+json' },
    });
  } catch {
    throw new Error('Impossible de joindre le serveur de mises à jour. Vérifie ta connexion.');
  }
  if (res.status === 404) return null; // dépôt introuvable ou privé : rien à proposer
  if (res.status === 403 || res.status === 429) {
    throw new Error('Trop de vérifications d’affilée, réessaie dans quelques minutes.');
  }
  if (!res.ok) throw new Error(`Le serveur de mises à jour a répondu ${res.status}.`);

  let releases: GithubRelease[];
  try {
    const data: unknown = await res.json();
    releases = Array.isArray(data) ? (data as GithubRelease[]) : [];
  } catch {
    throw new Error('Réponse inattendue du serveur de mises à jour.');
  }

  let best: { build: number; release: GithubRelease; asset: GithubAsset } | null = null;
  for (const release of releases) {
    if (!release || release.draft) continue;
    const build = buildNumberFromTag(release.tag_name);
    if (build == null || (best && build <= best.build)) continue;
    const asset = release.assets?.find((a) => a.name === APK_ASSET_NAME && !!a.browser_download_url);
    if (!asset) continue; // build pas encore (ou mal) publié
    best = { build, release, asset };
  }

  if (!best || best.build <= currentBuild()) return null;

  const { build, release, asset } = best;
  const versionFromTitle = /(\d+\.\d+\.\d+)/.exec(release.name ?? '')?.[1];
  return {
    build,
    version: versionFromTitle ?? `1.0.${build}`,
    notes: (release.body ?? '').trim(),
    apkUrl: asset.browser_download_url,
    size: asset.size,
  };
}

/** Supprime les anciens APK téléchargés du cache. */
function cleanupOldApks(keepName?: string) {
  try {
    for (const entry of Paths.cache.list()) {
      if (entry instanceof File && /^cool-\d+\.apk$/.test(entry.name) && entry.name !== keepName) {
        try {
          entry.delete();
        } catch {
          // pas grave
        }
      }
    }
  } catch {
    // le cache peut ne pas être listable : on ignore
  }
}

/**
 * Télécharge l'APK dans le cache puis ouvre l'installeur Android.
 * L'installation remplace l'app en place et conserve les données (même signature).
 * `onProgress` reçoit une fraction 0..1, ou -1 si la taille est inconnue (progression indéterminée).
 */
export async function downloadAndInstall(info: UpdateInfo, onProgress: (fraction: number) => void): Promise<void> {
  if (!updatesSupported()) throw new Error('Les mises à jour in-app ne sont disponibles que sur Android.');

  const fileName = `cool-${info.build}.apk`;
  cleanupOldApks(fileName);

  const dest = new File(Paths.cache, fileName);
  let file: File;
  if (dest.exists && info.size && dest.size === info.size) {
    // Déjà téléchargé en entier (ex. installation annulée puis relancée)
    file = dest;
  } else {
    if (dest.exists) dest.delete(); // éventuel téléchargement partiel précédent
    onProgress(0);
    file = await downloadTo(info, dest, onProgress);
  }
  onProgress(1);

  const contentUri = file.contentUri;
  if (!contentUri) throw new Error('Impossible de préparer le fichier d’installation.');

  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: contentUri,
    flags: FLAG_GRANT_READ_URI_PERMISSION,
    type: APK_MIME,
  });
}

async function downloadTo(info: UpdateInfo, dest: File, onProgress: (fraction: number) => void): Promise<File> {
  try {
    return await File.downloadFileAsync(info.apkUrl, dest, {
      idempotent: true,
      onProgress: ({ bytesWritten, totalBytes }) => {
        const total = totalBytes > 0 ? totalBytes : info.size ?? 0;
        onProgress(total > 0 ? Math.min(1, bytesWritten / total) : -1);
      },
    });
  } catch {
    try {
      if (dest.exists) dest.delete();
    } catch {
      // ignore
    }
    throw new Error('Le téléchargement a échoué. Vérifie ta connexion et réessaie.');
  }
}

// ---------------------------------------------------------------------
// Petit émetteur d'événements : permet à l'écran Profil de déclencher la
// vérification manuelle gérée par <UpdatePrompt /> (monté à la racine).
// ---------------------------------------------------------------------
type ManualListener = () => Promise<void> | void;
const manualListeners = new Set<ManualListener>();

/** Utilisé par <UpdatePrompt /> pour s'abonner aux demandes manuelles. */
export function onManualUpdateCheck(listener: ManualListener): () => void {
  manualListeners.add(listener);
  return () => {
    manualListeners.delete(listener);
  };
}

/** Demande une vérification manuelle : affiche la popup, ou « Tu as déjà la dernière version ». */
export async function requestManualUpdateCheck(): Promise<boolean> {
  if (manualListeners.size === 0) return false;
  await Promise.all([...manualListeners].map((l) => l()));
  return true;
}
