# Atelier Matière Déco — compte rendu technique et conceptuel

## 0. Comment lire ce document

Ce document a trois buts :

1. **Expliquer le code simplement** : ce que fait chaque fonction, avec des mots de tous les jours.
2. **Montrer les liens entre les fichiers** : quand on change une chose à un endroit, qu'est-ce qui bouge ailleurs.
3. **Justifier chaque choix** : pourquoi cette solution et pas une autre.

Plan : vue d'ensemble (2-3) → le code expliqué (4-5) → des parcours complets de bout en bout (6) → cartes de liens (7-8) → mesures, choix, IA, tests (9-14).

---

## 1. Le projet en une phrase

Une application web, installable sur téléphone, qui permet d'essayer une nouvelle **couleur** et une nouvelle **matière** (velours, lin, bouclé) sur un meuble d'une photo, puis de comparer **avant / après**.

Le point de départ était une application déjà dessinée (interface, images, textures). Il manquait le « cerveau » : trois fonctions de traitement d'image, le branchement de l'IA, une amélioration personnelle et la mise en ligne.

---

## 2. Vue d'ensemble : comment tout s'enchaîne

```
 PHOTO ──► SÉLECTION ──► FINITION ──► COMPOSITION ──► AFFICHAGE
 (canvas)   (masque)     (couleur +    (on colle         (avant/après,
            0 ou 1       matière, ou   seulement dans    téléchargement,
            par pixel    IA)           le masque)        galerie)
            model.js     studio.js     model.js          studio.js
            selectRegion synthesize    composite         show / finish
```

Une idée simple porte tout le projet : **le masque**. C'est un tableau avec un nombre par pixel : `1` = « ce pixel est le meuble, on peut le changer », `0` = « on n'y touche pas ». Toutes les étapes tournent autour de lui.

### Les fichiers et leur rôle

| Fichier | Rôle en une phrase | Ce que j'ai fait |
|---|---|---|
| `model.js` | Les 3 calculs de base (sélection, composition, score) | Écrit |
| `studio.js` | Le chef d'orchestre : réagit aux clics, appelle les calculs, met à jour l'écran | Modifié et étendu |
| `index.html` | La structure de la page (les boutons, les zones) | Refait |
| `style.css` | L'apparence (couleurs, tailles, disposition) | Refait |
| `sw.js` | Permet à l'application de marcher sans connexion | Numéro de cache changé |
| `manifest.webmanifest` | Nom et icône de l'application installée | Nom changé |
| `assets.js` | Images et paramètres des textures intégrés | Non touché |
| `Serveur_IA.ipynb` | Le serveur Colab (SAM + diffusion) | Non touché |

**Principe général :** tout ce qui est simple est calculé **dans le navigateur** (rapide, marche hors ligne). Seuls les gros modèles d'IA sont envoyés à **Colab**.

---

## 3. Le fil rouge entre les fichiers : les `id`

Trois fichiers parlent de la même page. Ce qui les relie, ce sont des **noms** (`id`) :

- Dans `index.html` : `<button id="apply">Appliquer la finition</button>`
- Dans `studio.js` : `$('apply').onclick = ...` (« quand on clique sur apply, fais ceci »)
- Dans `style.css` : `.primary { ... }` ou `#download { ... }` (« voici à quoi ça ressemble »)

`$` est un petit raccourci défini en première ligne de `studio.js` : `const $ = id => document.getElementById(id)`. Écrire `$('apply')` revient à dire « donne-moi l'élément de la page qui s'appelle apply ».

Il y a deux autres types de liens :
- **`data-…`** : une étiquette personnalisée posée sur un bouton. Exemple : `<button data-color="#2f4a6d">`. Le code lit `b.dataset.color` pour savoir quelle couleur ce bouton représente. Cela évite d'écrire un gestionnaire de clic par bouton : une seule boucle sert les 8 couleurs.
- **`aria-pressed`** : un état « enfoncé / pas enfoncé ». Le JS l'écrit (`setAttribute('aria-pressed', ...)`), le CSS le lit (`.tabs button[aria-pressed=true]` donne le fond blanc de l'onglet actif). C'est ce qui synchronise l'apparence avec l'état du programme, sans écrire de classe à la main, et c'est aussi utile pour les lecteurs d'écran.

**Conséquence importante :** si on renomme un `id` dans `index.html` sans modifier `studio.js`, le bouton ne fait plus rien (le code ne le trouve plus). C'est pourquoi chaque changement d'interface ci-dessous touche presque toujours deux ou trois fichiers à la fois.

---

## 4. `model.js` expliqué simplement

### 4.1 Comment une image est stockée

Une photo est un grand tableau de nombres. Chaque pixel prend **4 cases** : rouge, vert, bleu, transparence (RGBA). Le pixel numéro `i` commence donc à la case `4*i` :

```js
pixels[4*i]     // rouge
pixels[4*i + 1] // vert
pixels[4*i + 2] // bleu
pixels[4*i + 3] // transparence (alpha)
```

Le masque, lui, a **une seule case par pixel** (0 ou 1). C'est pour cela que l'on voit tantôt `i`, tantôt `4*i` dans le code.

### 4.2 `selectRegion` : « étendre la tache »

On touche un pixel. On regarde ses voisins : si leur couleur est assez proche de celle du pixel touché, on les ajoute, puis on regarde leurs voisins, et ainsi de suite. C'est comme verser de la peinture qui s'étale jusqu'à rencontrer une frontière de couleur.

```js
const limit = threshold * threshold;          // seuil de ressemblance, au carré
...
function visit(n) {
  if (mask[n]) return;                        // déjà pris : on passe
  const dr = pixels[k] - r0, dg = ..., db = ...;   // écart de couleur avec le point de départ
  if (dr*dr + dg*dg + db*db <= limit) {       // assez proche ?
    mask[n] = 1;                              // oui : on le sélectionne
    queue[tail++] = n;                        // et on ira voir ses voisins plus tard
  }
}
while (head < tail) {                         // tant qu'il reste des pixels à explorer
  const p = queue[head++];
  if (x > 0)     visit(p - 1);   // gauche
  if (x < w - 1) visit(p + 1);   // droite
  if (y > 0)     visit(p - w);   // haut
  if (y < h - 1) visit(p + w);   // bas
}
```

**Les choix, avec leur raison :**

- **Une file d'attente (`queue`) plutôt que des appels récursifs.** Une image a des centaines de milliers de pixels : une fonction qui s'appelle elle-même saturerait la mémoire du navigateur. La file est un simple tableau d'entiers, rapide et sûr.
- **On compare toujours au pixel de départ (`r0, g0, b0`), jamais au voisin précédent.** Sinon la sélection « dérive » nuance après nuance et finit par envahir tout le décor.
- **Le seuil au carré, sans racine carrée.** Le résultat est identique (comparer `d² ≤ s²` revient à comparer `d ≤ s`), mais le calcul est plus rapide.
- **4 voisins, pas 8.** Pas de fuite en diagonale entre deux zones qui se touchent seulement par un coin.
- **`x > 0` et `x < w - 1`.** Sans ces gardes, le pixel tout à gauche d'une ligne aurait comme « voisin de gauche » le dernier pixel de la ligne précédente, car dans un tableau à une dimension, ils se suivent.

### 4.3 `composite` : coller seulement dans le masque

```js
const out = new Uint8ClampedArray(source);    // on part d'une COPIE de l'original
for (let i = 0; i < mask.length; i++) {
  if (mask[i]) {                              // seulement là où le masque vaut 1
    out[k] = candidate[k]; out[k+1] = candidate[k+1]; out[k+2] = candidate[k+2];
  }                                           // l'alpha (k+3) n'est jamais touché
}
```

- On travaille sur une **copie** : l'original reste intact, ce qui permet « Revenir à l'original » et le curseur avant / après.
- On ne copie que R, V, B : la transparence de l'original est conservée.

### 4.4 `overlap` : le score IoU

IoU = **pixels communs ÷ pixels présents dans au moins un des deux masques**.

```js
inter += a & b;     // les deux masques disent 1
union += a | b;     // au moins un des deux dit 1
return union === 0 ? 1 : inter / union;
```

- 1 = identique, 0 = rien en commun. Exemple : `[1,1,0]` contre `[0,1,1]` donne 1 pixel commun sur 3 au total, soit 1/3.
- `union === 0 ? 1` : deux masques vides sont identiques, et cela évite une division 0/0.

---

## 5. `studio.js` expliqué par blocs

### 5.1 La mémoire de l'application (les variables d'état)

```js
let original, mask, reference, result, mode='auto', lastManual='add',
    finishMode='style', history=[], drawing=false, stamp=0;
```

| Variable | Ce qu'elle retient |
|---|---|
| `original` | La photo de départ (jamais modifiée) |
| `mask` | La sélection actuelle (0/1 par pixel) |
| `reference` | Le masque « correct » du salon témoin, pour mesurer l'IoU |
| `result` | La variante générée (vide tant qu'on n'a rien généré) |
| `mode` | La méthode de sélection : `auto`, `add`, `remove`, `sam` |
| `lastManual` | Ajouter ou Retirer ? Sert à revenir au bon pinceau en changeant d'onglet |
| `finishMode` | `style` (couleur + matière) ou `free` (description libre IA) |
| `history` | Les 8 derniers états du masque, pour « Annuler » |
| `stamp` | Un **numéro de version** (voir ci-dessous) |

### 5.2 `show()` : tout redessiner

C'est la fonction la plus appelée. Elle **redessine l'écran à partir de l'état**. Elle fait quatre choses :

1. Dessine la photo avec un voile rose sur le masque (`overlay`).
2. Dessine la comparaison : l'original, puis le résultat à droite de la ligne de coupe (`split` donne sa position de 0 à 100).
3. Met à jour les textes (« Zone sélectionnée : 20 % ») et active ou désactive les boutons (Enregistrer, Régénérer… ne servent à rien tant qu'il n'y a pas de résultat).
4. Met à jour la barre d'étapes 1-2-3 (en cours / terminée).

**Pourquoi cette organisation :** le reste du code ne dessine jamais directement. Il change l'état (`mask`, `result`) puis appelle `show()`. Ainsi l'écran ne peut pas être « en désaccord » avec les données.

### 5.3 `invalidate()` et `stamp` : annuler ce qui est périmé

```js
function invalidate(){ stamp++; result=null; $('download').removeAttribute('href'); show(); }
```

Quand la sélection change, le résultat précédent n'est plus valable (il correspondait à l'ancien masque) : on l'efface. Et `stamp++` incrémente un compteur.

À quoi sert le compteur ? Certaines actions sont **lentes et asynchrones** (charger une image, attendre Colab pendant 30 secondes). Pendant qu'elles tournent, l'utilisateur peut changer de photo ou de sélection. Chaque action note le numéro au départ :

```js
const version = stamp;           // on note le numéro
... on attend la réponse du serveur ...
if (stamp !== version) throw Error('Sélection modifiée. Relancez la génération.');
```

Si le numéro a changé entre-temps, la réponse est **ignorée** au lieu d'écraser un écran plus récent. C'est utilisé dans `openScene`, `segmentSAM` et `runDiffusion`.

### 5.4 `touch(e)` : transformer un toucher en sélection

1. Convertit la position du doigt en coordonnée dans l'image : l'image est affichée plus petite ou plus grande que sa vraie taille, donc `(e.clientX - r.left) * w / r.width`.
2. Selon `mode` :
   - `auto` : appelle `selectRegion` (de `model.js`) et **ajoute** le résultat au masque (`mask[i] |= part[i]`).
   - `add` / `remove` : peint un disque autour du doigt. Un pixel est dans le disque si `(i-x)² + (j-y)² <= rayon²` (c'est la formule du cercle).
   - `sam` : envoie la demande au serveur (`segmentSAM`).
3. Appelle `invalidate()`.

**Le garde-fou :** si `selectRegion` sélectionne plus de 35 % de l'image, on refuse (`history.pop()` annule la sauvegarde faite juste avant) et on explique pourquoi.

Côté événements : `pointerdown` prend une photo du masque (`snapshot`, pour l'annulation) et active `drawing` ; `pointermove` continue à peindre seulement pour Ajouter / Retirer ; `pointerup` arrête. `setPointerCapture` garantit que le dessin continue même si le doigt sort du canvas.

### 5.5 `noiseField` et `synthesize` : fabriquer le tissu

Le grain d'un tissu est un bruit aléatoire **organisé** : un pixel ressemble à ses voisins. Deux idées :

- **Un générateur pseudo-aléatoire avec graine** (`seed`) : `seed = (1664525*seed + 1013904223) mod 2³²`. Même graine = mêmes nombres = même grain. C'est ce que fait le curseur « Variation du grain » : changer la graine change le grain, la remettre redonne le même.
- **Une mémoire des voisins** : `v += poids * field[voisin]`, avec `weights` et `offsets` lus dans `textures`. Ces paramètres sont **différents pour chaque matière** (velours : grain fin et doux ; lin : traces plus allongées), d'où des rendus distincts avec le même code.

Puis `synthesize` applique la couleur :

```js
dst[k+c] = rgb[c] * (.35 + .65*lum) + field[i];
```

- `rgb[c]` : la couleur voulue.
- `lum` : la **luminosité du pixel d'origine**. En la gardant, les plis, ombres et reflets du vrai canapé restent visibles sous la nouvelle couleur. Sans elle, on obtiendrait une tache plate.
- `field[i]` : le grain de la matière.

Le résultat de `synthesize` est ensuite passé à `composite` (dans `finish`) pour ne l'appliquer que dans le masque.

### 5.6 `finish(raw)` : de la matière brute au résultat final

```js
result = new ImageData(composite(original.data, raw, mask), w, h);
$('download').href = canvas.toDataURL('image/png');   // active le téléchargement
show();
```

Que la matière vienne du calcul local (`synthesize`) ou de l'IA (`runDiffusion`), **tout passe par `finish`** : même composition, même comparaison, même téléchargement. C'est un point de convergence voulu.

### 5.7 L'IA : `buildPrompt`, `runDiffusion`, `segmentSAM`

- `buildPrompt()` renvoie la consigne. En mode **libre**, c'est ce que l'utilisateur a écrit. En mode **couleur + matière**, elle est **construite** : `colorName(couleur) + matériau en anglais + 'upholstery, realistic fabric texture'`, par exemple « brown linen upholstery, realistic fabric texture ».
- `colorName` convertit la couleur choisie en un nom anglais à partir de sa **teinte, saturation et luminosité** (pas de liste de 16 millions de couleurs).
- `runDiffusion()` : vérifie la consigne et l'adresse du serveur, envoie l'image et le masque à Colab, attend l'image retouchée, la redimensionne, puis l'envoie dans `finish`.
- `segmentSAM(x, y)` : envoie la photo et le point touché ; reçoit un masque que l'on **fusionne** avec l'existant (`|=`), pour pouvoir le corriger ensuite au pinceau.

### 5.8 Une seule règle pour deux moteurs : `aiMode`

```js
const aiMode = () => finishMode === 'free' || $('useAI').checked;
```

Le bouton **Appliquer** est le même pour tout. Au clic, il regarde `aiMode()` : si vrai → `runDiffusion()` ; sinon → `synthesize()` en local. `updateApply()` adapte son libellé (« Appliquer la finition » ou « Générer avec l'IA »).

### 5.9 Comparaison, galerie et mémoire du téléphone

- **Comparaison** : le curseur `#split` et le glissement du doigt sur l'image modifient la même valeur (0-100) puis appellent `show()`. Les boutons Avant / Comparaison / Après la règlent à 100, 50 et 0.
- **Galerie** : `localStorage` garde jusqu'à 5 images (`slice(0, 5)`) dans le téléphone, en JPEG compressé (qualité 0,77) pour ne pas saturer l'espace. Tout est dans un `try/catch` : si le stockage est indisponible, l'application ne plante pas et le dit.
- **Adresse du serveur** : mémorisée aussi dans `localStorage`, pour ne pas la recoller à chaque visite.

---

## 6. Parcours complets : ce qui se passe d'un fichier à l'autre

### Parcours A : « Je touche le canapé »

1. `index.html` : le canvas `<canvas id="edit">` reçoit le toucher.
2. `studio.js` : `edit.onpointerdown` → `snapshot()` (sauvegarde pour Annuler) → `touch(e)`.
3. `touch` convertit la position, lit la tolérance du curseur `#tol` (HTML), appelle **`selectRegion`**.
4. `model.js` : `selectRegion` renvoie le masque.
5. `touch` vérifie le garde-fou (35 %), fusionne dans `mask`, appelle `invalidate()` puis `show()`.
6. `show()` colore le canapé en rose sur le canvas et écrit « Zone sélectionnée : 20 % » dans `#selection` (HTML), met la barre d'étapes à jour (`#nav1` devient « terminée »).
7. `style.css` : `.stepper a.done` donne la couleur de l'étape terminée.

### Parcours B : « J'applique une finition locale »

1. Clic sur `#apply` → `$('apply').onclick`.
2. Pas de zone ? Message + remontée vers l'étape 1. Sinon, `busy()` met le bouton en « Application… » (la classe `.busy` du CSS affiche la roue qui tourne).
3. `synthesize()` lit `#color`, `#texture` (champ caché alimenté par `setTexture`), `#seed`, et fabrique la matière (`noiseField`).
4. `finish(raw)` → **`composite`** (`model.js`) → crée `result` et le lien de téléchargement.
5. `show()` active Enregistrer / Régénérer / Revenir, masque le texte « Appliquez une finition… » (`#empty`), et `goResult()` fait défiler jusqu'à l'étape 3.

### Parcours C : « Je lance l'IA »

1. Même clic sur `#apply`, mais `aiMode()` est vrai → `runDiffusion()`.
2. `buildPrompt()` fabrique la consigne ; l'adresse vient de `#server` (HTML).
3. Le navigateur envoie image + masque + consigne + graine à Colab. Le serveur (`Serveur_IA.ipynb`, fonction `retoucher`) renvoie l'image.
4. On vérifie `stamp` (la situation a-t-elle changé pendant l'attente ?), puis `finish(...)` → même sortie que le parcours B.

### Parcours D : « Style salle de lecture »

`$('preset').onclick` enchaîne : `setFinish('style')` (retour au bon mode), `useAI` décoché, `setColor('#7a5c3e')`, `setTexture('Lin')`, graine = 12, puis `$('apply').click()`, **c'est-à-dire le parcours B**. L'amélioration réutilise donc le code existant au lieu de le dupliquer.

---

## 7. Carte : fonctionnalité ↔ fichiers

| Fonctionnalité | `index.html` | `studio.js` | `model.js` | `style.css` |
|---|---|---|---|---|
| Sélection assistée | `#edit`, `#tol` | `touch`, garde-fou | `selectRegion` | `#edit` (curseur croix) |
| Pinceau / gomme | `[data-mode]`, `#radius` | `touch` (cercle) | — | `.tabs.small` |
| Annuler / effacer | `#undo`, `#clear` | `snapshot`, `history` | — | `.ghost` |
| Sélection IA (SAM) | onglet IA, `#openAdv` | `segmentSAM` | — | `.tabs` |
| Choix couleur | `#palette`, `#color` | `setColor`, `colorName` | — | `.sw`, `.sw.custom` |
| Choix matière | `#materials`, `#texture` | `setTexture`, `drawPreviews` | — | `.materials` |
| Finition locale | `#apply`, `#seed` | `synthesize`, `noiseField`, `finish` | `composite` | `.primary`, `.busy` |
| Finition par IA | `#useAI`, `#prompt`, `#server` | `buildPrompt`, `runDiffusion` | `composite` | `.check`, `#autoPrompt` |
| Préréglage | `#preset` | `$('preset').onclick` | — | `.ghost` |
| Comparaison | `#compare`, `#split`, `[data-view]` | `show`, `setSplit` | — | `#split`, `.tag`, `.empty` |
| Galerie | `#save`, `#gallery` | `gallery`, `localStorage` | — | `.gallery` |
| Score IoU | `#score`, `#iou` | `$('score').onclick` | `overlap` | — |
| Hors ligne | `<link rel="manifest">` | enregistrement du service worker | — | — (`sw.js`, `manifest`) |

---

## 8. Historique des changements et leurs répercussions

Chaque ligne montre **ce qui a changé**, **quels fichiers ont dû suivre**, et **pourquoi**.

| # | Changement | Fichiers touchés | Pourquoi / lien |
|---|---|---|---|
| 1 | Écriture des 3 fonctions | `model.js` | Le cœur du projet. Appelées ensuite par `touch` (sélection), `finish` (composition) et `#score` (IoU) dans `studio.js` |
| 2 | Préréglage « salle de lecture » | `index.html` (bouton), `studio.js` (lien) | Amélioration demandée. Il appelle `$('apply').click()` et reste donc valable quand le moteur change |
| 3 | Nouveau nom | `index.html` (titre), `manifest.webmanifest` | Le titre de la page et le nom sous l'icône viennent de deux fichiers différents |
| 4 | Correction « tout est coloré » | `index.html` (défaut 45), `studio.js` (garde-fou 35 %) | La cause était un réglage trop haut. Correction côté valeur par défaut **et** côté protection |
| 5 | Refonte de l'interface (avis d'expert) | `index.html`, `style.css`, `studio.js` | Trois fichiers à la fois, car les `id` relient structure, style et logique. Les fonctions de `model.js` n'ont **pas** bougé : la logique de calcul est indépendante de l'interface |
| 6 | Renommage de la classe `big` en `hero` | `index.html`, `style.css` | `big` servait à la fois aux gros boutons et à la zone de comparaison, ce qui lui donnait des marges parasites |
| 7 | Vignettes de matières dessinées par le code | `index.html` (canvas), `studio.js` (`noiseField`, `drawPreviews`) | Factorisation : `synthesize` et les vignettes partagent `noiseField`, donc l'aperçu ressemble exactement au résultat |
| 8 | Fusion couleur / consigne IA | `index.html` (le bouton `#diffuse` supprimé, `#prompt` déplacé, `#useAI` ajouté), `studio.js` (`aiMode`, `buildPrompt`, `runDiffusion`), `style.css` (`.check`, `#autoPrompt`) | Un seul bouton et une seule source de vérité. Le bouton Régénérer s'est simplifié (il clique sur `#apply`) |
| 9 | Texte d'erreur de SAM corrigé | `studio.js` | Après le changement 8, un message renvoyait vers un bloc « Édition libre par diffusion » qui n'existait plus. Trouvé en relisant le code pour ce document |
| 10 | Numéro de cache `-2` à `-6` | `sw.js` | Le service worker garde les anciens fichiers pour le mode hors ligne. Sans nouveau numéro, le téléphone aurait affiché l'ancienne version |

**Ce que montre ce tableau :** `model.js` est resté stable pendant toutes les refontes. C'est le résultat d'un choix de départ : **séparer le calcul (`model.js`) de l'affichage (`studio.js`, `index.html`, `style.css`)**. On peut ainsi refaire toute l'interface sans risquer de casser les algorithmes testés.

### Pourquoi les changements se propagent : deux exemples détaillés

**Exemple 1 : le bouton « Régénérer ».** Avant la fusion (changement 8), il devait savoir quel moteur avait été utilisé en dernier (variable `lastGen`) pour cliquer sur le bon bouton (`#apply` ou `#diffuse`). Après la fusion, il n'y a qu'un bouton : `lastGen` et `#diffuse` ont disparu, et `regen` se résume à « changer la graine, cliquer sur apply ». **Simplifier l'interface a simplifié le code.**

**Exemple 2 : le curseur de variation.** Avant, c'était un champ numérique ; il est devenu un curseur (`type="range"`) avec un affichage de la valeur (`#seedv`). Le code de `synthesize` n'a pas changé (il lit toujours `$('seed').value`), mais `studio.js` a dû ajouter la mise à jour de `#seedv` et des vignettes dans trois endroits : le curseur, le préréglage et la régénération. Le lien entre `#seed` (HTML), `#seedv` (HTML), `drawPreviews` (JS) et `.range` (CSS) est un bon exemple de changement qui traverse trois fichiers.

---

## 9. Les mesures d'IoU sur le salon témoin

Même point touché (milieu du dossier du canapé), tolérance variable. Ces valeurs viennent d'une **réplique de l'algorithme** exécutée sur `salon.png` et `reference.png`. Elles sont à **refaire dans l'application** (bouton « Évaluer le masque du salon ») pour le rendu final.

| Tolérance | IoU | Ce qu'on observe |
|---|---|---|
| 8 | 0,401 | Trop basse : beaucoup de morceaux manquent (assises, accoudoirs) |
| 15 | 0,536 | Toujours incomplet |
| 25 | 0,803 | Presque complet |
| 40 à 70 | 1,000 | Le canapé entier, rien d'autre |
| 100 | 0,566 | Trop haute : déborde sur le décor |
| 140 | 0,401 | Déborde largement (environ la moitié de l'image) |

**Lecture :** il existe une « bonne plage » de tolérance. En dessous, la sélection est incomplète ; au-dessus, elle fuit. Sur une vraie photo (ombres, reflets, tissu texturé), cette plage est plus étroite et le résultat moins parfait. À noter : le défaut « trop bas » vient de la **séparation** du canapé en zones de nuances différentes (dossier, assises) ; le défaut « trop haut » vient de la **ressemblance** avec le décor.

---

## 10. L'amélioration personnelle : le préréglage « salle de lecture »

Un bouton règle d'un geste **brun chaud (#7a5c3e), lin, variation 12**, puis applique.

**Pourquoi ce choix :** c'est l'exemple du guide, et c'est une vraie aide pour l'utilisateur (un style complet en un clic). Techniquement, il est aussi un bon test : il traverse `setFinish`, `setColor`, `setTexture`, `drawPreviews` et `apply`, donc il casserait vite si l'un de ces maillons était mal branché.

---

## 11. Les choix de conception, en trois idées

1. **Faire simple et local quand c'est possible.** Le calcul tourne dans le navigateur (rapide, hors ligne). L'IA est une option, pas une dépendance.
2. **Un seul endroit pour chaque information.** Une consigne construite à partir des choix de l'utilisateur, un seul bouton d'action, un seul point d'arrivée (`finish`) pour tous les moteurs. Deux réglages qui se contredisent sont un défaut de conception, pas seulement un détail d'interface.
3. **Concevoir autour de ce que veut l'utilisateur** (choisir son canapé, choisir un tissu, voir le résultat), pas autour des outils utilisés (SAM, tolérance, adresse Gradio). C'était l'avis central de la revue d'expert.

### La refonte d'interface : recommandations et réponses

| Recommandation de l'expert | Ce qui a été fait |
|---|---|
| Sélection en deux niveaux | 3 méthodes en onglets ; seuls les réglages utiles s'affichent |
| Personnalisation hiérarchisée | Palette, vignettes de matières, un seul bouton principal |
| Masquer les paramètres techniques | Adresse du serveur dans un bloc replié, mémorisée |
| Comparaison plus grande | Pleine largeur, curseur sur l'image, glissement, boutons Avant / Après, plein écran |
| États de génération | Indicateur de chargement, messages clairs, Régénérer, Revenir à l'original |
| Galerie plus visible | Vignettes plus grandes, message quand elle est vide |
| Moins de bordures | Cartes avec ombre douce |

**Non retenu :** la matière « Cuir » (le projet ne contient que 3 textures, je n'en ai pas inventé une quatrième) et le zoom libre (remplacé par le plein écran).

---

## 12. La partie IA

Le notebook `Serveur_IA.ipynb` charge deux modèles :
- **SAM** (Segment Anything) : on touche le meuble, il trouve ses contours.
- **Stable Diffusion 1.5 en mode inpainting** : il remplit la zone du masque avec une image qui correspond à une description.

**Pourquoi un serveur séparé :** ces modèles demandent un GPU et plusieurs Go. Un téléphone ne peut pas les exécuter. Le lien `gradio.live` est temporaire et change à chaque session.

### Ce que l'IA sait et ne sait pas faire

Un essai avec une consigne du type « mets une photo de Cristiano Ronaldo » n'a pas donné de portrait. Trois raisons :
1. Le modèle **ne lit pas des ordres** (« prends la zone et fais… ) ; il remplit une zone d'après une **description** du résultat final.
2. Ce modèle ancien **ne reproduit pas fiablement une personne précise**.
3. La **forme du masque** impose le résultat : remplir un canapé avec un portrait n'a pas de sens.

C'est une **erreur de génération** (masque correct, contenu mauvais), à distinguer d'une **erreur de contour** (le masque lui-même est mauvais, par exemple SAM qui déborde sur le coussin). L'application est conçue pour changer **couleur et matière**, là où le modèle est fiable.

---

## 13. Ce qui a été testé, et ce qui ne l'a pas été

**Testé** (navigateur automatisé, format ordinateur et format mobile) :
- sélection, garde-fou de tolérance, pinceau et gomme, onglets ;
- finition locale, préréglage, comparaison (curseur, glissement, boutons), régénération, retour à l'original, galerie, téléchargement ;
- les 4 tests de code et le calcul d'IoU ;
- le flux IA complet **avec un faux serveur** (consigne envoyée, état de chargement, erreurs, régénération) ;
- l'absence de débordement horizontal sur mobile.

**Non testé par moi :**
- le **vrai** serveur Colab (SAM et diffusion) ;
- l'installation sur un **vrai téléphone** (iPhone, Android) et le mode hors ligne réel ;
- des **photos réelles** (la tolérance y est moins nette que sur le salon témoin).

---

## 14. Limites connues et pistes

- La sélection assistée repose sur la couleur : elle peine sur un tissu très texturé ou fortement ombré. Piste : combiner avec SAM, ou lisser l'image avant la sélection.
- La finition locale applique couleur et grain, mais ne recrée ni les plis ni la forme (c'est le rôle de la diffusion).
- Le serveur Colab est temporaire (quota GPU, lien qui change) : la démonstration doit le lancer juste avant.
- Les noms de couleur envoyés à l'IA sont approximatifs (« green », « brown », « cream »).
- La galerie est limitée à 5 images par appareil, et chaque appareil a la sienne.

---

## 15. Glossaire rapide

| Mot | Sens simple |
|---|---|
| Pixel | Un point de l'image, avec 4 valeurs (R, V, B, transparence) |
| Masque | Un tableau 0/1 : 1 = zone à modifier |
| Canvas | Une zone de dessin de la page, que le code peut lire et modifier |
| Flood fill | « Étendre la tache » : propagation de proche en proche |
| IoU | Score de ressemblance entre deux masques (0 à 1) |
| Graine (seed) | Nombre de départ d'un générateur aléatoire : même graine, même grain |
| Inpainting | Remplir une zone masquée d'une image avec du contenu généré |
| Service worker | Petit programme qui garde l'application en cache pour le mode hors ligne |
| `localStorage` | Petite mémoire du navigateur, propre à l'appareil |
| Asynchrone | Action lente dont on attend le résultat sans bloquer l'écran |
