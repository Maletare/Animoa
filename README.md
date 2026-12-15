# Animoa Public 3.16.2 — version préparée, non déployée

Application utilisateur statique : animoa.fr. Dossier unique de référence du backend partagé Supabase (SQL historiques, Edge Functions, modèles e-mail). L’administration est indépendante.

## Local
Double-cliquer sur `Ouvrir_Animoa.bat` ou `py -m http.server 8015` puis `http://localhost:8015`.

## Mise à jour de la production 3.16.1
Conserver le dossier `.git` local et les données de développement. Ne pas supprimer le dossier de travail. Ne pas rejouer SQL 01 à 15. Vérifier la sauvegarde Supabase et les tâches cron avant SQL 16. Les seules fonctions à redéployer dans ce lot sont `animoa-push-dispatch` et `google-calendar-connect` (les versions des autres fonctions présentes dans ce dossier ne sont pas toutes confirmées identiques à la production). Conserver les secrets actuels et les réglages JWT. Déployer l’interface publique via GitHub après le backend. Voir le guide de mise à jour fourni séparément.

## Structure
`index.html`, `app.js`, CSS : application ; `auth.js`, `cloud.js`, `i18n.js` : compte et données ; `funnel.js`, `usage.js` : suivi ; `questionnaire.*` : questionnaire ; `sw.js`, manifest et assets : application installable. `supabase/` : source serveur unique, même pour l’Admin. Le suivi facultatif n’est pas rétroactif.

## Maintenance
Pas de nettoyage du stockage des utilisateurs, pas de réinitialisation des données, pas de pop-up pour les correctifs mineurs. Réparation des Push sur un appareil ayant déjà consenti lorsque le navigateur l’autorise. Google Agenda : reconnexion si nécessaire. Délais Push calculés depuis l’acceptation de l’e-mail, avec repli autonome et heures silencieuses.

Les clés privées ne figurent pas dans les fichiers publics. `.git`, `.vercel` et `.env.local` ne font pas partie des archives distribuées. Ne pas supprimer les métadonnées locales du dépôt.
