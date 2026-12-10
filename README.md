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
