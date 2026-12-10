# Mon Cycle Admin

Console de gestion locale pour l'application **Mon Cycle** (suivi de cycle menstruel).

Fonctionne sans serveur : un seul fichier `index.html`, à ouvrir dans un navigateur.

## Fonctionnalités

- **Tableau de bord** : inventaire des clés `mon-cycle-*` du navigateur, tailles, activité, zones chiffrées (jamais affichées)
- **Utilisateurs** : sessions, préférences et apprentissages de l'assistant détectés sur l'appareil + sonde du serveur de comptes Netlify
- **Données de cycle** : entrées, statistiques (intervalles, régularité) et prédictions avec les mêmes algorithmes que l'application (règles, ovulation, fenêtre fertile)
- **Diagnostic** : validation d'intégrité (dates, flux, doublons, JSON cassé), état WebCrypto, avertissements
- **Maintenance** : export/import de sauvegardes, nettoyage des entrées invalides, suppressions ciblées et remise à zéro (double confirmation, journalisée)

## Sources de données

- **Mode direct** : lit le `localStorage` du site sur lequel la console est hébergée (à déployer sur le même site que Mon Cycle pour analyser son stockage)
- **Mode import** : charge une exportation `mon-cycle-donnees.json` de l'application ou une sauvegarde Admin (lecture seule)

## Confidentialité

Le contenu du Journal intime et de l'Espace privé est chiffré (PBKDF2 + AES-GCM) : la console n'affiche que leur existence et leur taille, jamais leur contenu.

---
Francis Glodi Company ® — 33 Rue Saint Martin, Nkombo Brazzaville — Congo

## Serveur de collecte des appareils (Render)

Le dossier `server/` contient un serveur Node autonome (zéro dépendance) qui centralise les rapports d'appareils.

### Déploiement sur Render

1. **New +** → **Web Service** → connecter le dépôt `Mon-cycle-admin`
2. **Root Directory** : `server` — **Build Command** : (vide) — **Start Command** : `node server.js`
3. **Environment** → ajouter `ADMIN_KEY` avec une valeur secrète
4. L'URL obtenue (ex. `https://mon-cycle-collecte.onrender.com`) devient l'**URL de collecte** à indiquer dans l'onglet « Appareils & mises à jour » lors de la publication du manifeste

### API

| Méthode | Route | Accès |
|---|---|---|
| `POST /accounts` | inscription / login / logout / me | public (utilisé par l'app) |
| `GET /users?key=CLE` | liste des comptes | protégé |
| `DELETE /users?username=X&key=CLE` | supprime un compte | protégé |
| `POST /devices` | enregistre un rapport d'appareil | public (utilisé par l'app) |
| `GET /devices?key=CLE` | liste tous les appareils | protégé |
| `DELETE /devices?deviceId=X&key=CLE` | supprime un appareil | protégé |
| `GET /` | état du service | public |

Mots de passe : hachés avec scrypt + sel aléatoire (jamais stockés en clair). Pour activer le serveur de comptes sur toutes les applications : publier un manifeste avec « URL du serveur de comptes » remplie — l'app l'adopte automatiquement au prochain démarrage.

Stockage : mémoire + `/tmp/mon-cycle-devices.json`. Sur l'hébergement gratuit de Render, le fichier est effacé au redéploiement, mais chaque appareil se ré-inscrit automatiquement toutes les 12 heures : le registre se reconstitue tout seul.

> Alternative Netlify : une fonction équivalente existe dans le dépôt `Mon-cycle-` (`netlify/functions/devices.mjs`) si le site de l'app reste sur Netlify.
