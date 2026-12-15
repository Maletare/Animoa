# Animoa Public 3.17.0 — Visibilité et référencement (préparée)

Base : version publique 3.16.2. Les fonctions Supabase, SQL, données et administration restent inchangés. Ne rejouer aucun SQL et ne redéployer aucune Edge Function pour ce lot.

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
