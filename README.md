# Cool 🪩 — trouve ta prochaine soirée

**Cool**, c’est un « Tinder des fêtes » pour Android :

- **Tu cherches une soirée ?** Tu swipes les fêtes autour de toi : photos, titre, description, type de fête, nombre max de personnes, nombre de personnes déjà acceptées, date et heure. Tu ne vois que la **ville et une distance approximative**, jamais l’adresse exacte. ❤️ = tu postules, ✕ = tu passes.
- **Tu organises ?** Tu crées ta fête, puis tu swipes les personnes qui l’ont likée : photos, bio, types de fêtes préférés, centres d’intérêt et leur **note de participant·e**. ❤️ = acceptée.
- **Une fois accepté·e**, tu reçois les infos privées choisies par l’orga (adresse exacte, code, consignes…) et tu rejoins le **chat de la fête**, où les orgas sont mis en avant. Tu peux aussi écrire **en privé à un·e orga**, uniquement si tu fais partie de la fête.
- Chaque profil a **deux notes** : une note de participant·e et une note d’organisateur·rice.
- **Filtres** : rayon de recherche en km, types de fête, note minimale de l’orga.
- **Mises à jour intégrées** : l’app détecte les nouvelles versions et propose de se mettre à jour toute seule, sans désinstaller.

## Architecture

```
app/        Application Expo (React Native + expo-router, TypeScript)
  src/app/        écrans (routes)
  src/components/ composants partagés (cartes swipe, chat, popup de mise à jour…)
  src/lib/        Supabase, authentification, photos, localisation, mises à jour
supabase/
  migrations/0001_init.sql   tables, sécurité (Row Level Security), fonctions RPC, stockage photos
.github/workflows/android.yml  compile un APK signé et le publie dans les Releases GitHub
```

Le backend est **Supabase** (base Postgres + authentification + stockage des photos + temps réel pour le chat). Toutes les règles d’accès (qui voit l’adresse, qui peut écrire dans le chat…) sont appliquées **côté serveur**.

## Installation pas à pas (faisable depuis un téléphone 📱)

### 1. Créer le backend Supabase (gratuit)

1. Va sur [supabase.com](https://supabase.com), crée un compte puis **New project** (choisis une région proche, ex. Paris / Francfort).
2. Dans le projet, ouvre **SQL Editor** → **New query**.
3. Copie-colle tout le contenu du fichier [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql) puis clique sur **Run** — **une seule fois**. Ça crée les tables, la sécurité et les fonctions.
4. *(Conseillé pour tester vite)* : **Authentication → Sign In / Providers → Email** et désactive **Confirm email**. Sinon chaque nouveau compte devra cliquer sur un lien reçu par mail avant de pouvoir se connecter.
5. Récupère tes clés dans **Project Settings → API** (ou **Data API**) :
   - **Project URL** (ex. `https://abcd1234.supabase.co`)
   - **anon / public key** (la clé publique, *pas* la `service_role`).

### 2. Ajouter les secrets dans GitHub

Dans ce dépôt GitHub : **Settings → Secrets and variables → Actions → New repository secret**. Il faut **4 secrets** :

| Secret | Valeur |
| --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL` | la Project URL Supabase |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | la clé anon / public |
| `ANDROID_KEYSTORE_BASE64` | le keystore de signature encodé en base64 (une seule ligne) |
| `ANDROID_KEYSTORE_PASSWORD` | le mot de passe du keystore |

Par défaut, l’alias de la clé est **`cool`** et le mot de passe de la clé est **le même que celui du keystore**. Seulement si ton keystore est différent, ajoute aussi (optionnel) `ANDROID_KEY_ALIAS` et/ou `ANDROID_KEY_PASSWORD`.

#### Le keystore de signature

🔑 **Un keystore a déjà été généré pour toi par Claude** : la valeur base64 et le mot de passe t’ont été transmis à part (ils ne sont **jamais** commités dans le dépôt). Colle-les simplement dans `ANDROID_KEYSTORE_BASE64` et `ANDROID_KEYSTORE_PASSWORD`.

*Alternative* — en générer un toi-même (ordinateur avec Java, ou terminal en ligne avec `keytool`, ex. GitHub Codespaces) :

```bash
keytool -genkeypair -keystore cool-release.p12 -storetype PKCS12 \
  -alias cool -keyalg EC -groupname secp256r1 -validity 36500

# Encodage en base64 (une seule ligne) à coller dans ANDROID_KEYSTORE_BASE64
base64 -w 0 cool-release.p12 > cool-release.p12.b64     # Linux
base64 -i cool-release.p12 | tr -d '\n' > cool-release.p12.b64   # macOS
```

Avec un keystore PKCS12, le mot de passe de la clé est celui du keystore : les 4 secrets suffisent.

> ⚠️ **Garde ce keystore (et ses mots de passe) précieusement, pour toujours.**
> Android n’accepte une mise à jour que si elle est signée avec **la même clé** que l’app installée.
> Si tu perds ou changes le keystore, les mises à jour ne pourront plus s’installer par-dessus :
> il faudra désinstaller l’app (et perdre la session) pour réinstaller la nouvelle.

### 3. Compiler et installer

1. Chaque `push` qui touche `app/` (ou le workflow) lance automatiquement la compilation dans l’onglet **Actions** (environ 15–25 min). Tu peux aussi la lancer à la main : **Actions → Android APK → Run workflow**.
2. À la fin, une nouvelle **Release** apparaît (onglet **Releases** du dépôt), nommée `Cool 1.0.<N>`, avec le fichier **`cool.apk`**.
3. Sur ton téléphone Android, ouvre la page Releases, télécharge `cool.apk` **une seule fois** et installe-le (Android te demandera d’autoriser l’installation depuis ton navigateur).
4. C’est tout ! Ensuite, à chaque nouvelle version publiée, **l’app la détecte toute seule** (au démarrage et quand tu reviens dessus) et propose **« Mettre à jour »** : elle télécharge le nouvel APK et ouvre l’installeur, qui remplace l’app **en gardant tes données** — pas besoin de désinstaller. La première fois, Android te demandera d’autoriser Cool à « installer des applis inconnues ».
   Tu peux aussi vérifier à la main : **Profil → Rechercher une mise à jour**.

> ℹ️ L’app interroge l’API publique GitHub et prend la release `build-<N>` au **plus grand N** contenant `cool.apk`
> (peu importe la branche ou l’ordre de fin des builds). Le dépôt doit donc être **public**.
> Le dépôt utilisé est celui où tourne le workflow (`UPDATE_REPO`).
>
> 📦 L’APK est aligné sur des pages de **16 Ko** (exigence des Android récents), puis signé et vérifié par la CI.

### Développement local (optionnel)

```bash
cd app
npm install
EXPO_PUBLIC_SUPABASE_URL=... EXPO_PUBLIC_SUPABASE_ANON_KEY=... npx expo run:android
npm run typecheck
```

## Vie privée et sécurité

- **Position approximative** : la position publique d’une fête est **arrondie à ~1 km côté serveur** ; l’app n’affiche que la ville et une distance approximative, jamais l’adresse exacte.
- **Infos privées protégées** : l’adresse exacte et les détails privés sont dans une table séparée, protégée par **Row Level Security** — seuls les orgas et les personnes **acceptées** peuvent les lire. Ce n’est pas l’app qui « cache » l’info : le serveur refuse tout simplement de l’envoyer aux autres.
- **Chat et messages privés** : lisibles uniquement par les membres de la fête ; un message privé à un·e orga n’est possible que si tu fais partie de la fête.
- **Âge** : il faut avoir 16 ans ou plus. Ta **date de naissance n’est jamais montrée** aux autres : le serveur n’expose que ton **âge**. Ton profil complet n’est lisible que par toi ; les autres ne voient que ta fiche publique.
- La clé `anon` embarquée dans l’app est publique par nature : la sécurité repose sur les règles RLS de `0001_init.sql`. **Ne mets jamais la clé `service_role` dans l’app.**
