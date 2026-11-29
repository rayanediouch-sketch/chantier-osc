# Chantier OS

**Version 1.2** : aucune entreprise n'est préchargée (le code peut être publié sans révéler les intervenants). Ajoutez les vôtres dans **Plus → Entreprises** avant la première dictée. Les noms des exemples ci-dessous sont fictifs.

**Depuis la 1.1** : constats négatifs (« je n'ai pas constaté de fissure ») sans fausse non-conformité ; effectifs dictés en liste (« ALFA 5, BRAVO 3, D4D 6 ») ; interventions sur plusieurs jours (« du 2 au 4 décembre »).

Assistant personnel de conduite de travaux. PWA en français, données stockées sur l'appareil, sans compte, sans abonnement, sans clé API.

> **Avant d'y mettre de vraies données** : demandez à votre tuteur ou à votre entreprise si vous pouvez stocker des informations et des photos de chantier sur votre téléphone.

---

## 1. Mettre en ligne gratuitement (HTTPS)

L'hébergeur ne reçoit que le **programme**. Vos observations et photos restent dans le navigateur de votre appareil.

### Option A : Cloudflare Pages par glisser-déposer (sans rien installer)

1. Sur un ordinateur, créez un compte sur dash.cloudflare.com.
2. Ouvrez **Workers & Pages** → **Create application** → **Get started** → **Drag and drop your files**.
3. Donnez un nom au projet et déposez `chantier-os-site.zip`.
4. Cliquez **Deploy site**. L'adresse est du type `https://nom-du-projet.pages.dev`.

Mise à jour : **Create a new deployment**, environnement production, avec le nouveau zip. Gardez le même projet, donc la même adresse.

Choisissez l'offre gratuite. La page de documentation consultée ne précise pas les conditions de l'offre et aucun compte n'a été créé pour le vérifier : **si une carte bancaire est demandée, abandonnez et prenez l'option B**. Les menus peuvent évoluer. Documentation : https://developers.cloudflare.com/pages/get-started/direct-upload/

### Option B : GitHub Pages

Avec un compte GitHub gratuit, Pages exige un **dépôt public** : le code est visible (vos données, non).

1. Créez un dépôt public `chantier-os`.
2. Envoyez-y le contenu du code source, **y compris le dossier caché `.github`** (branche `main`) :
   ```bash
   git init -b main && git add . && git commit -m "Chantier OS 1.2"
   git remote add origin https://github.com/VOTRE_COMPTE/chantier-os.git
   git push -u origin main
   ```
3. Dans **Settings → Pages → Source**, choisissez **GitHub Actions**.
4. L'onglet **Actions** teste, construit et publie. Adresse : `https://VOTRE_COMPTE.github.io/chantier-os/`.
   Si le premier lancement a échoué avant l'étape 3, relancez-le.

Le workflow fourni n'a pas été exécuté sur GitHub. Le fonctionnement depuis un sous-dossier a été testé en local.

---

## 2. Installer sur iPhone

1. Déployez l'application sur une adresse **HTTPS** (section 1).
2. Ouvrez cette adresse dans **Safari**.
3. Touchez **Partager** (carré avec une flèche vers le haut ; selon la version d'iOS, il peut être dans le menu « ••• »).
4. Choisissez **Sur l'écran d'accueil**, puis **Ajouter**. Laissez « Ouvrir comme app web » activé si l'option apparaît.
5. Ouvrez l'application depuis son **icône**. Faites cette première ouverture avec du réseau et attendez quelques secondes avant de passer hors ligne.

**Important :**
- **Saisissez vos données uniquement dans l'app ouverte depuis l'icône.** Sur iPhone, son stockage est séparé de celui de l'onglet Safari.
- Chaque adresse a sa propre base. Avant de changer d'adresse, exportez une sauvegarde.
- Supprimer l'icône peut effacer les données.

Sur ordinateur : ouvrez la même adresse dans Chrome, Edge ou Safari.

### Contrôle à faire sur votre iPhone (5 minutes, avant tout usage réel)

Safari iOS **n'a pas pu être testé** pendant le développement.

- [ ] L'icône s'ouvre en plein écran et la barre du bas n'est pas masquée.
- [ ] Une observation survit à la fermeture complète de l'app.
- [ ] « Prendre une photo » ouvre l'appareil photo et la photo reste.
- [ ] Un vocal s'enregistre, se met en pause et se réécoute.
- [ ] La dictée par le micro du clavier fonctionne dans la zone de texte.
- [ ] En mode avion, l'app s'ouvre et enregistre.
- [ ] La sauvegarde JSON s'enregistre dans « Fichiers » et se restaure (faites ce test avec la démonstration).
- [ ] Un PDF et un CSV s'ouvrent correctement.

---

## 3. Utilisation

**+** → vocal, texte, photo, document ou tâche → **Analyser et vérifier** → corriger → cocher les points signalés en orange → **Confirmer et enregistrer**.

Pour une bonne extraction :
- une idée par phrase ;
- citez l'entreprise par son nom (ajoutez ses surnoms dans sa fiche, champ « Autres appellations ») ;
- dites « bâtiment A1 », « R+2 », « chambre 204 » ;
- pour une reprise, enchaînez : « … 90 cm au lieu de 100 cm. D4D doit reprendre ça mercredi. » ;
- pour les effectifs : « ALFA 5, BRAVO 3, D4D 6 » ;
- pour une période : « BRAVO intervient du 2 au 4 décembre ».

Vérifiez le nom du chantier et les bâtiments dans **Réglages**. Un jeu de démonstration, marqué « [DÉMO] » et supprimable, s'y trouve aussi.

**Règles métier**
- « Reprise effectuée » ne clôture rien. Seule « Vérifier la conformité » (nominative, datée) clôture un point qualité.
- Une réserve ne peut être levée qu'après une reprise. Lever la réserve ne clôture pas le point qualité d'origine, qui se vérifie à part.
- Les relevés d'effectifs successifs ne sont jamais additionnés : le total du jour additionne le **dernier relevé** de chaque entreprise.
- Un travail du look ahead reste « non réalisable » tant qu'un prérequis ou une dépendance n'est pas validé.

## 4. Sauvegarde

**Réglages → Préparer la sauvegarde JSON → Enregistrer le fichier**, puis rangez-le hors de l'application. Faites-le chaque semaine.

- La sauvegarde contient tout, photos, audios et documents compris. Elle **n'est pas chiffrée**.
- « Remplacer » écrase l'appareil. « Fusionner » ajoute les fiches et garde la version la plus récente de chacune.
- Il n'y a **aucune synchronisation automatique** entre téléphone et ordinateur. La fusion ne propage pas les suppressions et peut renuméroter des réserves en double.
- Autres exports : effectifs et tâches en CSV ; observations et comptes rendus en PDF.

---

## 5. « Intelligence » : ce qu'elle fait réellement

| Niveau | État | Contenu |
|---|---|---|
| 1 | fait | dates, heures, quantités, cotes « x au lieu de y », entreprises connues, bâtiment, niveau, local, priorité |
| 2 | fait | découpage en propositions, classement par mots-clés, rattachement d'une reprise au constat précédent |
| 3 | **non fait** | aucun modèle IA. Seul le point d'extension existe (`ExtractionEngine`, `src/ai/types.ts`) ; le choix du moteur dans l'interface resterait à écrire |

Ce **n'est pas une compréhension du sens**. L'assistant n'est pas conversationnel : il reconnaît des familles de questions (réserves, qualité, reprises, tâches, retards, effectifs, interventions, bilan qualité, points à aborder) et refuse les autres. Une question mal tournée peut être mal interprétée : la ligne en gras de la réponse indique ce qu'il a compris et le filtre appliqué.

## 6. Limites connues

**Voix**
- Un vocal enregistré ou un audio importé **n'est pas transcrit**. Le fichier est conservé.
- La voie conseillée est le micro du clavier iPhone. Son fonctionnement hors ligne dépend de l'iPhone et de ses réglages.
- « Dictée en direct » utilise l'API vocale du navigateur : elle peut être absente ou instable (en particulier dans une app installée sur iOS), exiger du réseau et envoyer la voix à Apple ou Google. Elle ne démarre jamais seule.

**Compréhension**
- Phrases longues, sous-entendus, ironie, fautes de dictée sur les noms : résultat à corriger. Sans ponctuation, le découpage est moins fiable.
- Une phrase hors des mots-clés (ex. « les gaines gênent le faux plafond ») devient une simple note, signalée.
- La négation n'est gérée que pour des tournures courantes (« pas de fuite », « je n'ai pas constaté de fissure », « aucun défaut »). D'autres (« rien à signaler sur les fissures ») peuvent créer un faux désordre : relisez avant de valider.
- Annoncer qu'une reprise est faite (« D4D a terminé la reprise ») ne met pas à jour la fiche existante : cela crée une note. Changez le statut dans la fiche.
- « ECHO a 2 réserves » ne propose qu'une fiche, avec un avertissement.
- Le local ou le responsable ne sont reconnus que sous certaines formes.
- « Mercredi prochain » peut être ambigu : selon le jour, l'app le signale. Une date sans année est déduite et à confirmer.
- Réunions : une ligne = un point. Seules les « actions » peuvent créer une tâche.

**Stockage et iOS**
- Le navigateur peut effacer des données (manque de place, inactivité). L'app demande le stockage persistant, sans garantie. Référence : https://webkit.org/blog/14403/updates-to-storage-policy/
- Pas de notifications ni de rappels quand l'app est fermée : les rappels sont visuels, dans l'app.
- Pas de chiffrement ni de code d'accès propre à l'application : verrouillez votre téléphone.
- Beaucoup de photos et d'audios alourdissent la sauvegarde ; une très grosse base peut la faire échouer sur un vieux téléphone (volume non testé).

**Documents**
- PDF scannés : pas de reconnaissance de caractères. La mise en page du texte extrait peut être imparfaite.
- Word et Excel sont conservés en pièces jointes, sans lecture de leur contenu.
- PDF générés : les caractères hors alphabet latin (emojis, certains symboles) sont retirés. Les photos non JPEG/PNG n'y figurent pas.

**Calendrier et planning**
- Un événement sur plusieurs jours apparaît les jours ouvrés, ainsi que le jour de début et le jour de fin. « Lundi et mardi » ne retient qu'une date, avec un avertissement.
- Pas d'événements récurrents ni d'affichage Gantt. Le look ahead apparaît les jours ouvrés (jours fériés non gérés).

**Améliorations possibles** : transcription locale (type Whisper dans le navigateur, téléchargement lourd à évaluer sur iPhone), modèle local de niveau 3, synchronisation, chiffrement de la sauvegarde, récurrences, OCR.

---

## 7. Tests

```bash
npm install
npm test                          # 49 tests unitaires et d'intégration
npm run build && npm run preview  # dans un premier terminal
npm run test:e2e                  # dans un second : 21 scénarios navigateur
```
`test:e2e` demande Playwright et Chromium installés sur la machine (non inclus dans les dépendances).

Résultats de la version livrée : **49/49** et **21/21**, à la racine (le parcours depuis un sous-dossier, 19/19, avait été vérifié sur la version 1.0 et n'a pas été relancé). Navigateur : **Chromium** avec le format d'écran iPhone 13, horloge fixée au 27/11/2026, fuseau de La Réunion, micro simulé.

| Critère | Vérification | Résultat |
|---|---|---|
| 1 Persistance | création, fermeture du navigateur, réouverture | OK |
| 2 Photo | ajout, rechargement, compression ≤ 1600 px, avant/après | OK |
| 3 Séparation NC / intervention | saisie, rien d'écrit avant validation, liens | OK |
| 4 Tâche D4D | visible dans la fiche entreprise | OK |
| 5 Intervention mercredi | vues jour, semaine, mois, modification | OK |
| 6 Effectifs | plusieurs entreprises, relevés non additionnés, correction, CSV | OK |
| 7 Réserve | cycle complet, levée prématurée refusée, historique | OK |
| 8 Compte rendu | 5 points, validation, 1 tâche, export et import PDF | OK |
| 9 Hors connexion | mode hors ligne simulé ; contrôle séparé avec serveur éteint (rechargement, création, PDF) | OK |
| 10 Sauvegarde | export, réinitialisation, restauration, comparaison des fiches (binaires comparés par taille ; contenu vérifié en test unitaire sur une photo) | OK |
| 11 Affichage | aucun débordement horizontal à 390, 320 et 1440 px | OK dans Chromium, **iPhone réel non testé** |
| 12 Gratuité | aucune requête hors de l'application pendant le parcours, aucune clé trouvée dans le code | OK |

Ajouté en 1.1 : constats négatifs, effectifs en liste, périodes (analyse, écran de validation, calendrier).

Également couverts : vocal (pause, écoute, conservation), modification et annulation avant enregistrement, clôture qualité, dépendances, assistant, recherche, démonstration, absence d'erreur JavaScript.

Non testés : Safari et iOS, caméra et micro réels, « Dictée en direct », feuille de partage iOS, installation sur l'écran d'accueil, mise à jour d'une version à l'autre, publication chez un hébergeur, fidélité visuelle des PDF.

---

## 8. Architecture

```
src/
  data/      modèles, base Dexie, écritures cohérentes + journal, démonstration
  logic/     règles métier, calendrier, dates (indépendant de l'interface)
  ai/        extraction, classification, réunions, assistant, enregistrement validé
  services/  audio, photo, texte des PDF
  exports/   sauvegarde JSON, CSV, PDF
  capture/   saisie intelligente et écran de validation
  ui/        design system, formulaires, médias
  pages/     un fichier par module
public/      manifest, service worker, icônes
tests/       engine.test.ts, data.test.ts, e2e.mjs
```

- Les dates métier sont des chaînes locales `AAAA-MM-JJ` : pas de décalage de fuseau.
- Une réserve référence son observation (description et lieu non recopiés). Le calendrier **dérive** les échéances, réunions et travaux planifiés au lieu de les dupliquer.
- `NonConformity` porte les cotes et la vérification de conformité.
- **Migrations** : ne jamais modifier `version(1)` dans `src/data/db.ts` ; ajouter `this.version(2).stores(...).upgrade(...)`. Prévoir alors la conversion des anciennes sauvegardes à la restauration.
- La version publiée ajoute une politique de sécurité (CSP) qui bloque les connexions vers d'autres serveurs. Elle ne couvre pas la dictée vocale gérée par le navigateur.
- Recharts n'est pas utilisé : le seul graphique (effectifs de la semaine) est fait sans bibliothèque.

Développement : `npm run dev` (Node 22).


## Tableau de visibilité Excel (version 1.5)

Onglet « Look ahead » → « Tableau Excel » : importer le fichier .xlsx (reconnu d'après ses en-têtes), le consulter par semaine, le modifier, puis l'exporter. Seules les cellules modifiées sont réécrites. Le fichier reste sur l'appareil et fait partie de la sauvegarde JSON.

- Pas de synchronisation automatique avec SharePoint : import et export se font à la main.
- Un import remplace le tableau (après affichage des différences) ; il ne fusionne pas deux versions.
- « Passer à la semaine suivante » (menu d'options) fait glisser les points et les en-têtes.
- Les tests utilisent un classeur fictif (`tests/boardFixture.ts`). Ne jamais déposer un vrai fichier de chantier dans le dépôt.

## Matériel (version 1.6)

Menu « Matériel » : bons de livraison et de retour, historique, stock par article.

- Un bon n'est enregistré qu'après validation. Un bon prérempli exige en plus la case « J'ai comparé avec le bon ».
- Stock réel affiché seulement si l'article a une quantité de départ datée ; les bons datés après cette date sont comptés.
- Scan : moteur libre Tesseract (licence Apache 2.0) et modèle français, servis par l'application, sans service externe. Les traits de tableau sont effacés avant lecture. Nécessite iOS 16.4 ou plus récent (à vérifier sur l'appareil).
- L'écriture manuscrite n'est pas fiable. Une quantité douteuse est laissée vide, mais une valeur mal lue reste possible.
- Pas encore disponible : import de la liste ou de la facture, relevé PDF par période, export Excel.
- Les tests utilisent du matériel fictif. Ne jamais déposer de bon, facture ou fichier réel dans le dépôt.

