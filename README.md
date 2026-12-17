# Animoa Public 3.17.5 — Pilotage des campagnes (préparée)

**Installation obligatoire :** appliquer d’abord `supabase/sql/17_pilotage_campagnes.sql` dans le SQL Editor Supabase, après sauvegarde. Tester avant tout push. Ne pas rejouer les scripts précédents. La 3.17.4 (précision du poids) est conservée.

- Mesures marketing : administrateurs et sessions identifiées exclus ; mode test par navigateur via `https://animoa.fr/?animoa_test=1` (annulation : `?animoa_test=0`). Le mode local localhost est exclu des mesures client. Les anciennes visites anonymes non identifiées restent incluses ; les statistiques Vercel ne sont pas modifiées.
- Conservation UTM pendant la session du navigateur, sans identification supplémentaire des visiteurs non connectés.
- Premier animal mesuré à la sauvegarde Supabase, sans réécriture de l’historique ; les anciens comptes qui ont déjà un animal ne sont pas reconstitués.
- Statistiques d’utilisation toujours facultatives. Totaux du carnet et données techniques des rappels inchangés.
- Les fiches utilisateurs, le bilan hebdomadaire et les liens de campagne sont dans le correctif Admin 3.18.4 (Studio 3.18.3 inchangé).

---

# Animoa Public 3.17.4 — Guides compacts et SEO élargi (préparée)

Base : ZIP public 3.17.1 fourni le 16 décembre 2026. Les fonctions Supabase, SQL, données et administration restent inchangés. Ne rejouer aucun SQL et ne redéployer aucune Edge Function pour ce lot.

## Nouveautés
- Trois guides publics HTML : `/carnet-sante-animal/`, `/chien/`, `/chat/`.
- Styles isolés `guides.css`, liens discrets sur la page d’accueil, sitemap à quatre URL.
- Lien `/#inscription` vers le formulaire existant pour les visiteurs non connectés.
- Version de l’interface et cache mis à jour ; aucune réinitialisation de données ou de consentement Push.

## Installation
Conserver le dossier `.git` local. Extraire le ZIP puis copier le contenu du dossier `Animoa` dans `C:\Dev\Animoa`, en remplaçant les fichiers existants. Aucun fichier de la 3.16.2 n’est retiré. GitHub Desktop : vérifier les changements, commit puis push. Vérifier Vercel Ready, les trois URL, le formulaire d’inscription et la version de l’application. Soumettre le sitemap existant dans Search Console après vérification. Pas de garantie de classement ou d’indexation immédiate.

## Local
`Ouvrir_Animoa.bat` ou `py -m http.server 8015` puis `http://localhost:8015/`. Les pages guides ne nécessitent pas de connexion ni de JavaScript. Les visites des guides sont à mesurer via Search Console ; elles ne sont pas directement enregistrées par le parcours utilisateur de l’Admin, qui reprend à l’entrée dans l’application.

## Structure
`index.html`, `app.js`, CSS : application ; `auth.js`, `cloud.js`, `i18n.js` : compte et données ; `funnel.js`, `usage.js` : suivi ; `questionnaire.*` : questionnaire ; `sw.js`, manifest et assets : application installable. `supabase/` : source serveur unique, même pour l’Admin, non modifiée dans cette version. Ne jamais publier les fichiers `.env.local` ni supprimer les métadonnées locales du dépôt.


## 3.17.1 — Refonte des guides publics

- Trois guides mobile-first, aperçu illustratif du carnet en HTML/CSS, médias locaux originaux (chien : séquence de poses générées interpolées ; chat : portrait généré avec mouvement simulé).
- Vidéos H.264 sans son, posters WebP, chargement conditionnel, pause accessible, respect de la préférence de réduction des mouvements et du mode économie de données lorsqu’il est détectable.
- URLs, canonical, descriptions, contenus des guides et sitemap conservés. Aucun changement Supabase, Admin, ni logique métier.
- Vérifier les trois pages et le bouton d’inscription en production ; tester la lecture et la pause sur le téléphone.

## 3.17.2 — Animation de fond discrète

- Les trois guides conservent leurs portraits WebP, leur téléphone illustratif, leur texte, leur navigation et leur design. Aucun mouvement des animaux, du téléphone ou des cartes.
- Seul un élément décoratif du fond se déplace lentement (18 secondes, 5 px horizontalement et 3 px verticalement). Pause, réduction des mouvements et économie de données conservées.
- Les trois anciens MP4 ne sont plus référencés et ne sont pas inclus dans le ZIP. Si vous copiez les fichiers par-dessus une installation existante, ils peuvent rester dans assets sans être utilisés ; vous pouvez les supprimer précisément si souhaité.
- Version et cache actualisés ; aucune modification de logique métier, de Supabase ou de l’Admin.

## 3.17.4 — Guides compacts et SEO élargi

- Trois guides existants condensés, design et portraits statiques conservés. FAQ déroulantes, vocabulaire élargi aux espèces, aux étapes de vie et aux fonctionnalités réellement proposées. Titres, descriptions, liens et sitemap actualisés.
- Supprimer localement `guides-motion.js` après copie du ZIP : il n’est plus utilisé ni fourni.
- Aucun changement de logique métier, Supabase ou Admin ; seulement numéro de version et cache pour l’application.
- Vérifier le rendu et l’inscription en production ; contrôler l’indexation dans Search Console. Les volumes des mots-clés ne sont pas mesurés.
