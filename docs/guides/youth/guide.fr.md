# DigiMenu Lab · Guide du participant

**Atelier « Du menu papier au menu QR » · American Corner Sousse · mardi 15 et samedi 19 décembre 2026**
Version 1 (décembre 2026) · [English version](guide.en.md)

Dans cet atelier, vous faites ce que fait l'équipe DigiMenu pour un café de Monastir : vous utilisez son menu comme un client, vous le gérez comme son équipe, et vous apprenez à mettre en ligne le menu d'un vrai café. Vous travaillez **en binôme** sur un **café d'entraînement** (Café Atelier 01, 02…) : il fonctionne comme un vrai café, mais ses commandes sont des essais et aucun vrai client ne le voit.

## Ce qu'il vous faut

- **Un téléphone** avec un appareil photo et Internet (données mobiles ou Wi-Fi). Dans le binôme, le deuxième téléphone sert à scanner et à vérifier.
- **La fiche de votre binôme**, donnée par l'animateur : votre café d'entraînement, votre **nom d'utilisateur** (par exemple `atelier03`) et un **code à usage unique**.
- L'adresse de l'espace équipe : **https://digimenu-preview.wnsolutions-tn.workers.dev/admin/**

> **Trois règles.** Votre code est personnel : ne le photographiez pas, ne l'envoyez à personne. Ne tapez jamais vos vraies données (nom, numéro de téléphone) : votre café d'entraînement ne les demande pas. Ne prenez en photo que les personnes qui ont signé l'autorisation de photo.

## 1. Le menu, côté client

1. **Scannez le code QR de la table** avec l'appareil photo du téléphone (aucune application à installer). Le menu s'ouvre : en haut, le nom du café, s'il est ouvert, et le **numéro de la table**.
2. **Changez de langue** : touchez **FR ▾**, puis **English**. Tout le menu passe en anglais. Un nom que le café n'a pas traduit reste en français.

<p><img src="img/fr-01-menu.webp" width="250" alt="Le menu ouvert sur la table 3"> <img src="img/fr-02-languages.webp" width="250" alt="Le choix de la langue"></p>

3. Touchez **+** pour ajouter un article. En bas, **Ma liste** montre le nombre d'articles et le total.
4. Ouvrez **Ma liste** : changez les quantités, écrivez une note. Deux choix :
   - **Commander** envoie la commande directement à l'équipe du café ;
   - **Montrer au serveur** affiche la liste en grand, à montrer au serveur.
5. Touchez **Commander**, puis **Envoyer la commande**. La commande reçoit un **numéro du jour** (A1, A2…). En haut du menu, « Commande A1 » montre où elle en est : Reçue, Acceptée, Prête.

<p><img src="img/fr-03-list.webp" width="250" alt="Ma liste, avec Commander et Montrer au serveur"> <img src="img/fr-04-checkout.webp" width="250" alt="Commander : la table, le total, le paiement"> <img src="img/fr-05-sent.webp" width="250" alt="Commande enregistrée, numéro A1"></p>

**Bon à savoir.** Un article **Épuisé** ne peut pas être ajouté. Quand le café est fermé ou que l'équipe a mis les commandes en pause, le menu reste visible et le client montre sa liste au serveur.

## 2. L'espace équipe

Ouvrez **https://digimenu-preview.wnsolutions-tn.workers.dev/admin/** sur votre téléphone.

**Première connexion.** Touchez **Première connexion ou code reçu**. Tapez votre **nom d'utilisateur**, le **code reçu**, puis choisissez un **nouveau mot de passe** (10 caractères au moins) et confirmez-le. Touchez **Choisir mon mot de passe**. Les fois suivantes, entrez simplement votre nom d'utilisateur et votre mot de passe. Ne cochez **Se souvenir de cet appareil** que sur votre propre téléphone.

Les onglets utiles aujourd'hui :

| Onglet | Pour |
|---|---|
| **Commandes** | Recevoir les commandes : **Accepter**, puis **Prête**, puis **Servie** (ou **Refuser**, avec la raison que le client lit). |
| **Carte** | Marquer un article épuisé (**Disponible**), changer un prix, un nom, une traduction, ranger un article (**Modifier**). |
| **Tables** | Le lien et le code QR de chaque table, pour vérifier qu'une table ouvre le bon menu. |

<p><img src="img/fr-06-first-sign-in.webp" width="250" alt="Première connexion"> <img src="img/fr-07-orders.webp" width="250" alt="Commandes : une nouvelle commande"> <img src="img/fr-09-carte.webp" width="250" alt="Carte : Disponible et Modifier"></p>

**Commencer le service** active le son des nouvelles commandes et garde l'écran allumé : c'est pour le téléphone du comptoir pendant le service, pas besoin aujourd'hui.

## 3. Les cinq tâches

Faites-les seul, sur votre café d'entraînement, avec l'aide de votre binôme pour vérifier. **Il en faut 4 sur 5** pour l'attestation de réussite. L'animateur vérifie chaque tâche avec vous.

### Tâche 1 · Scanner la carte de table

Scannez la carte de table de votre café que l'animateur vous donne.
**Réussi quand** le menu s'ouvre avec le **même numéro de table** que sur la carte.

### Tâche 2 · Marquer un article épuisé

1. **Carte** → trouvez l'article → **décochez « Disponible »**. « Enregistré » s'affiche.
2. Sur le téléphone de votre binôme, rechargez le menu : l'article est marqué **Épuisé** et ne peut plus être ajouté. Les clients voient chaque changement **en moins d'une minute**.
3. Recochez **Disponible** quand vous avez fini.

**Réussi quand** l'article est épuisé sur le menu, puis de nouveau disponible.

<p><img src="img/fr-13-soldout-staff.webp" width="250" alt="Capucin décoché, Enregistré"> <img src="img/fr-12-customer-price.webp" width="250" alt="Sur le menu : Capucin épuisé, Express à 1,500 DT"></p>

### Tâche 3 · Changer un prix

1. **Carte** → l'article → **Modifier**.
2. Dans **Prix (DT)**, tapez le nouveau prix **avec une virgule** et trois chiffres : `2,500` pour deux dinars cinq cents. Si vous tapez `2500`, l'application vous demande : 2,500 DT ou 2 500,000 DT ?
3. Touchez **Enregistrer**, juste sous le prix.

**Réussi quand** le nouveau prix s'affiche sur le menu (en moins d'une minute).

<p><img src="img/fr-10-edit-price.webp" width="250" alt="Modifier : le champ Prix (DT)"></p>

### Tâche 4 · Créer et tester la carte QR d'une table

1. **Tables** → la table demandée par l'animateur → **Voir le code QR**.
2. Votre binôme scanne le code sur votre écran.

**Réussi quand** le menu s'ouvre **sur cette table**.

<p><img src="img/fr-16-qr.webp" width="250" alt="Tables : le code QR de la table 3"></p>

Les cartes à imprimer pour un vrai café sont faites par l'équipe DigiMenu avec l'outil des cartes : chaque lien imprimé est enregistré et testé.

### Tâche 5 · Trouver et corriger l'erreur cachée

Chaque café d'entraînement a **une erreur** dans son menu, comme il en arrive dans un vrai menu :

- un **prix** qui ne va pas avec l'article ;
- un nom **pas traduit** en anglais (il reste en français dans le menu anglais) ;
- un article **mal rangé** (dans la mauvaise catégorie).

1. Parcourez le menu **comme un client**, en français **et** en anglais.
2. Corrigez dans **Carte** → **Modifier** : **Prix (DT)**, **Nom (anglais)** ou **Ranger dans**, puis **Enregistrer**.
3. Dites à l'animateur ce que vous avez trouvé et corrigé.

**Réussi quand** l'erreur est corrigée sur le menu.

## 4. Mettre en ligne le menu d'un vrai café

C'est ce que vous ferez pendant votre stage pratique ou votre tâche à distance. Comptez **environ 2 heures** pour un menu de 60 articles. Vous n'écrivez **pas de code** : vous préparez le contenu, l'équipe DigiMenu le vérifie et le met en ligne.

1. **Au café**, avec le responsable du projet : les photos de chaque page du menu, la liste des tables (exactement comme elles seront imprimées : `1` à `12`, `T1` à `T4`…), les horaires de chaque jour, le logo si le café en a un, et ce que le café veut (commandes à table, WhatsApp, paiement, allergènes). L'accord écrit du café est demandé par le responsable du projet. **Aucun numéro personnel** du personnel dans les fichiers.
2. **Le tableur du menu** : une ligne par prix, dans le modèle donné par l'animateur.

   | Colonne | Exemple | Règle |
   |---|---|---|
   | `category_fr` · `category_en` | Cafés · Coffee | La catégorie, en français et en anglais |
   | `group_fr` · `group_en` | Au lait · With milk | Un sous-groupe, facultatif |
   | `item_fr` · `item_en` | Café crème · Café crème | Le nom ; un plat tunisien garde son nom (Lablabi, Bsissa) |
   | `description_fr` · `description_en` | Espresso et lait chaud | Courte, facultative |
   | `variant_fr` · `variant_en` | Grand · Large | Seulement si l'article a plusieurs prix : une ligne par prix |
   | `price` | 2,800 | En dinars, **avec la virgule** et 3 chiffres après |
   | `available` | oui | `oui` ou `non` (épuisé) |

3. **Traduire en anglais** : court et naturel, comme sur un menu. En cas de doute sur un plat, gardez son nom et ajoutez une description simple.
4. **Les photos d'articles** (facultatif) : nettes, à la lumière du jour, sans personne, l'article seul. L'équipe DigiMenu les réduit à la bonne taille.
5. **Envoyez** le tableur, les photos et la liste des tables au responsable du projet. L'équipe DigiMenu vérifie tout avec son outil de contrôle, met le café en ligne et imprime les cartes de table.

## 5. Aider le café et ses clients

| Problème | Que faire |
|---|---|
| Le code QR ne s'ouvre pas | Plus de lumière, nettoyez la carte, utilisez l'appareil photo du téléphone. Sinon, tapez l'adresse imprimée sous le code. |
| Le menu ne charge pas | Vérifiez les données ou le Wi-Fi, puis rechargez la page. |
| Un prix est faux, un plat est épuisé | Le gérant le corrige dans **Carte** : les clients le voient en moins d'une minute. |
| Mot de passe oublié | Le gérant ou l'administrateur donne un **nouveau code**, en privé. Jamais dans un groupe ou une publication. |
| Une commande n'arrive pas | Sur le téléphone du comptoir : l'onglet **Commandes** est ouvert, **Commencer le service** est actif, les commandes ne sont pas en pause. En attendant, le client montre sa liste au serveur. |

**À ne jamais faire** : demander le numéro d'un client pour vous, partager un code ou un mot de passe, photographier des clients.

## 6. Vos attestations

- **Attestation de participation** : présent (ou connecté) **au moins 3 heures**. Envoyée le mardi 22 décembre (groupe du 15) ou le samedi 26 décembre (groupe du 19).
- **Attestation de réussite** : la participation **+ 4 tâches sur 5 + un stage pratique de 2 heures** dans un café partenaire (ou une tâche à distance approuvée), entre le **mercredi 16 décembre et le dimanche 3 janvier**. Envoyée le mercredi 6 janvier 2027.

Ce sont des attestations du projet DigiMenu TN, signées par son responsable : elles décrivent ce que vous avez fait et ne sont pas un diplôme officiel.

---

DigiMenu TN · Logiciel libre (MIT) · Ce guide : [`docs/guides/youth/`](.) dans [github.com/WNSolutions/digimenu-tn](https://github.com/WNSolutions/digimenu-tn)

*Support for this project was provided in part by the YES Alumni Grant program, a component of the Kennedy-Lugar Youth Exchange & Study (YES) Program. YES is a program of the U.S. Department of State with funding provided by the U.S. government. The YES Alumni Grants Program is administered by the American Councils for International Education. The opinions expressed herein are the author's own and do not necessarily express the views of either the U.S. Department of State or American Councils for International Education.*
