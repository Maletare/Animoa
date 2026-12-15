# Version de travail 3.16.1 — lot Pilotage (non déployé)

Avant déploiement, vérifier la sauvegarde Supabase puis exécuter **une seule fois sur le projet partagé** `supabase/sql/14_pilotage.sql` et `supabase/sql/15_cadence_avis.sql` dans cet ordre. Ne pas rejouer les scripts historiques 01 à 13. Le SQL 14 exige les tables existantes (01, 03, 04, 05, 08, 13) et pg_cron. Le SQL 15 conserve les refus, avis déposés et relances closes. Les nouveaux délais s'appliquent aux fenêtres dans l'application, pas encore aux e-mails. Un report local antérieur peut encore différer une demande.

Déployer les deux projets sur leurs domaines habituels, sans modifier la configuration Brevo, SMTP ou les secrets. Le suivi facultatif d'usage ne collecte que le jour UTC et la rubrique, après accord dans Paramètres > Données et confidentialité. Retrait de l'accord = suppression des mesures personnelles. Les chiffres d'activité ne couvrent que les comptes ayant accepté, et ne sont pas rétroactifs. La purge quotidienne est dédiée et ne modifie pas les tâches des rappels.

À tester sur une base de test avant production : migration SQL, droits non-admin et admin, retrait de consentement, réinitialisation réelle, ouverture et fermeture des demandes d'avis, graphiques et données. Les tests de réception des rappels API et Push restent à réaliser. Aucun envoi collectif n'est prévu dans ce lot.

---

# Animoa — application utilisateur 3.15.0

Ce projet contient uniquement l'application destinée aux utilisateurs de **animoa.fr**.
L'administration a été séparée dans un projet indépendant afin de garder l'application publique plus légère et plus simple à maintenir.

## Lancer en local

Sous Windows, double-cliquer sur `Ouvrir_Animoa.bat`.

Ou :

```bash
py -m http.server 8015
```

Puis ouvrir `http://localhost:8015`.

## Nouveautés 3.15.0

- retrait complet de l'interface Administration du projet utilisateur ;
- retrait du générateur Facebook et de la Banque de médias côté utilisateur ;
- nettoyage des styles et du code devenus inutiles ;
- inscription e-mail compatible avec l'accès immédiat après création du compte ;
- ajout du parcours utilisateur : `landing_view` → `signup_click` → `signup_success` → `first_pet_created` ;
- aucune donnée du carnet (nom, santé, documents, photos) n'est envoyée dans ce parcours ;
- politique de confidentialité mise à jour pour décrire cette mesure technique.

## Supabase

Le nouveau script à exécuter pour la version 3.15.0 est :

`supabase/sql/13_parcours_utilisateur.sql`

Il crée le suivi du parcours, sécurise sa lecture pour l'administrateur et synchronise la liste légère des comptes utilisée par l'Admin Animoa.

Les fichiers `05` à `09` restent dans ce projet car les avis et demandes d'avis font partie du fonctionnement utilisateur et réutilisent le contrôle de rôle administrateur côté base de données.

## Structure

- `index.html`, `app.js`, `styles.css` : application utilisateur
- `auth.js`, `cloud.js`, `i18n.js` : compte, synchronisation et langue
- `funnel.js` : parcours utilisateur 3.15.0
- `questionnaire.html`, `questionnaire.js` : questionnaire public
- `supabase/functions/` : fonctions nécessaires à l'application utilisateur
- `supabase/sql/` : schéma partagé et scripts utilisateur
- `assets/` : identité visuelle et ressources

Aucun secret privé ne doit être ajouté à `supabase-config.js` ou au dépôt.
