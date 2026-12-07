# Incruste (V1 en construction)

Logiciel de bureau pour créer et lancer des synthés TV en direct. Deux grandes parties :

- **Éditeur** : canevas 1920×1080 avec zones de sécurité, outils (Sélection V, Texte T, Forme R, Image I, Main H, Zoom Z), calques, propriétés, ligne de temps à images clés avec courbes (linéaire, douce, dépassement, élastique, rebond, maintien) et phases Entrée / Boucle / Sortie.
- **Effets** (tous animables, empilables, par univers) : Lueur, Balayage de lumière, Ombre portée, Contour, Biseau, Luminosité/contraste, Teinte, Flou de mouvement, Glitch, Séparation RVB.
- **Masques** : outil Masque (M) sur un calque, puis anime la largeur ou la position du masque pour révéler ; option inverser.
- **Formes** : rectangle (R) et ellipse (E), remplissage uni ou dégradé, arrondi, trait.
- **Texte** : alignement, interligne, largeur max (un nom trop long rétrécit tout seul).
- **Vidéos et sons** : glisse un fichier sur la fenêtre (ou outil I, ou Fichier › Importer). Vidéos WebM (avec transparence VP9), MP4 ; sons MP3, WAV, M4A, OGG. Ils démarrent à l'image choisie (barre déplaçable dans la ligne de temps), volume animable, lecture en boucle possible. Les fichiers restent à leur place sur le disque.
- **Bibliothèque** : effets et animations toutes faites à glisser sur un calque (Fondu, Glisser, Zoom rebond, Volet, Mise au point, Reflet, Glitch d'entrée, Lueur qui pulse…).
- **Séquence** : conducteur, Prévisualisation et Antenne, plusieurs couches simultanées, formulaire du direct (champs modifiables), touches F2 Antenne, F3 Retirer, F4 Tout retirer.

## Installer (sans rien compiler)

Télécharge l'installateur dans les [Releases](https://github.com/Hervinhio225/Inscruste-synth-s/releases) :

- **Windows** : `Incruste-<version>-win-x64.exe`
- **Mac Apple Silicon (M1, M2, M3, M4…)** : `Incruste-<version>-mac-arm64.dmg`
- **Mac Intel** : `Incruste-<version>-mac-x64.dmg`

FFmpeg est inclus (exports et conversions fonctionnent sans rien installer d'autre).

L'application n'est pas signée par un certificat payant, donc le système affiche un avertissement la première fois :

- **Windows** : « Windows a protégé votre ordinateur » (SmartScreen) → clique **Informations complémentaires** puis **Exécuter quand même**.
  Le navigateur peut aussi signaler le téléchargement comme peu courant : choisis **Conserver**.
- **Mac** : ouvre le .dmg et glisse Incruste dans **Applications**. Au premier lancement, macOS refuse de l'ouvrir :
  va dans **Réglages Système › Confidentialité et sécurité**, tout en bas, clique **Ouvrir quand même**, puis confirme.
  Si macOS dit que l'application « est endommagée », tape dans le Terminal :
  `xattr -cr /Applications/Incruste.app` puis relance-la.

Pour publier une nouvelle version : change `version` dans `package.json`, puis pousse une étiquette `vX.Y.Z`
(`git tag v1.0.1 && git push origin v1.0.1`), ou lance l'action « Installateurs » à la main dans l'onglet Actions (case « Mac » pour construire aussi les .dmg). GitHub construit les trois installateurs et crée la Release tout seul
(action « Installateurs »).

## Lancer sur ton ordinateur (Windows ou Mac)

1. Installe [Node.js](https://nodejs.org) version 20 ou plus récente (version « LTS »).
2. Décompresse le dossier, ouvre un terminal dedans, puis :

```
npm install
npm start
```

`npm start` construit l'interface et ouvre l'application. Pendant le développement, `npm run dev` recharge l'appli à chaque modification.

Pour fabriquer un installateur : `npm run dist` (crée un `.exe` sous Windows, un `.dmg` sur Mac, dans le dossier `release/` ou `dist/`).

## Sorties vers OBS, vMix et second écran

L'application ouvre un petit serveur local sur le port 5250 (visible dans la Séquence, barre des sorties).

- **OBS** : Sources › + › Navigateur, URL `http://localhost:5250/output.html`, largeur 1920, hauteur 1080. Le fond est transparent : le synthé se pose directement sur ta vidéo.
- **vMix** : Add Input › Web Browser, même adresse.
- **Depuis un autre ordinateur du réseau** : remplace `localhost` par l'adresse IP du poste Incruste.
- **Second écran** : dans la Séquence, choisis l'écran et le fond (noir, vert, transparent) puis « Ouvrir ». Échap ferme la fenêtre d'antenne.
- Le son des vidéos et des calques son sort aussi dans OBS / vMix ; dans la Séquence, l'icône haut-parleur de l'écran Antenne active ou coupe l'écoute sur l'ordinateur.
- Options de l'adresse : `?bg=black`, `?bg=green`, `?w=1280&h=720`.

## Projets portables (paquet .incruste)

Un fichier `.incruste` est un paquet (archive zip) qui contient le projet **et tous ses fichiers** :
vidéos, sons et polices importées (les images sont déjà incluses dans le projet). Copie-le sur une clé
USB ou un autre ordinateur, Windows ou Mac : il s'ouvre tel quel, même si les fichiers d'origine n'y sont pas.

- **Enregistrer** (Ctrl+S) / **Enregistrer sous…** (Ctrl+Maj+S) : crée ou met à jour le paquet.
- **Ouvrir** (Ctrl+O) ou glisser un `.incruste` sur la fenêtre. Les anciens projets (JSON) s'ouvrent toujours.
- **Polices** : dans le panneau Texte, le bouton **+** à côté de la police importe un fichier TTF, OTF, WOFF
  ou WOFF2. La police est alors embarquée dans le paquet et utilisée aussi par la sortie OBS / vMix.
- À l'ouverture, une fenêtre signale les fichiers introuvables et les polices absentes de l'ordinateur ;
  le panneau Texte le rappelle aussi sur le calque concerné.

Contenu du paquet : `manifest.json`, `project.json` (chemins relatifs `@pkg/…`), `media/…`, `fonts/…`.

## Exports

Fichier › Exporter… (Ctrl+E) exporte le synthé affiché dans l'éditeur, à sa résolution (ou à 50 % / 25 %) :

| Format | Transparence | Usage |
| --- | --- | --- |
| PNG | oui | image à la tête de lecture |
| JPEG | non (fond au choix) | image légère |
| Séquence PNG | oui | une image par image du synthé, dans un dossier |
| WebM (VP9) | oui | OBS, vMix, web |
| MOV · ProRes 4444 | oui | montage, serveurs de diffusion |
| MOV · Animation (QuickTime RLE) | oui | montage, sans perte (fichier lourd) |
| AVI · UT Video | oui | vMix, logiciels Windows, sans perte |
| MOV · H.264 | non (fond au choix) | QuickTime, Mac |
| MP4 (H.264) | non (fond au choix) | lecture partout |
| GIF | oui | réseaux, messageries |

Plage : synthé complet, Entrée seule ou Sortie seule. Les calques son sont mixés dans toutes les vidéos sauf le GIF.

À l'import, les vidéos MOV (ProRes, Animation…), AVI, MKV, MXF… sont converties une fois en WebM VP9
(transparence et son gardés) dans le dossier de l'application, puis utilisées comme les autres vidéos.
Les vidéos sont encodées par FFmpeg, fourni avec l'application (`ffmpeg-static`) ; à défaut, celui installé sur l'ordinateur.

## Logique visuelle

Le mode **Logique** (bouton en haut, à côté d'Éditeur et Séquence) relie des blocs avec des câbles pour piloter les synthés tout seuls :

- **Déclencheurs** : démarrage, bouton, minuterie, horloge, horaire, touche du clavier, passage à l'antenne, fichier surveillé, commentaires et réactions Facebook.
- **Données** : valeur, lire/écrire une variable, champ d'un objet, compteur.
- **Conditions** : comparer, mots-clés (liste noire), auteur, porte.
- **Transformations** : texte avec modèle (`{author}`, `{text|90|maj}`), calcul, nombre, date.
- **Flux** : file d'attente (un élément toutes les N s), modération, délai, compte à rebours, chrono.
- **Actions** : afficher un élément du conducteur en remplissant ses champs, prendre / sortir de l'antenne, journal.

Les variables s'écrivent `{{nom}}` dans n'importe quel texte de synthé, y compris dans la sortie OBS/vMix.
Le **débogueur** affiche la valeur qui passe sur chaque câble ; le journal liste tout ce qui se passe.
Une sélection de blocs peut être enregistrée comme **macro** et reposée d'un glisser.

**Mode simulation** : sans compte connecté, le bloc « Commentaires Facebook » génère de faux commentaires
(cas limites compris : très longs, emojis, insultes) pour répéter hors direct. Le moniteur Programme de la
Séquence peut être encadré comme un direct Facebook, Instagram (vertical) ou YouTube, zones masquées hachurées.

**Facebook réel** : renseigne l'identifiant de la Page et un jeton de Page (application Meta) dans le panneau du bloc,
puis « Tester ». Le jeton reste sur l'ordinateur, il n'est jamais enregistré dans le projet.

## Raccourcis

| Touche | Action |
| --- | --- |
| Tab | Basculer Éditeur / Séquence |
| Espace | Lecture / pause |
| ← → (Maj = ×10) | Image précédente / suivante |
| Ctrl+Z, Ctrl+Maj+Z | Annuler, rétablir |
| Ctrl+D, Suppr | Dupliquer, supprimer |
| Ctrl+S, Ctrl+O | Enregistrer, ouvrir |
| Ctrl+E | Exporter |
| Ctrl+molette | Zoom du canevas |

## Organisation du code

- `electron/` : fenêtre de l'application, enregistrement et ouverture des projets.
- `src/model/` : modèle de données (synthés, calques, images clés) et moteur d'animation.
- `src/render/` : rendu PixiJS (WebGL) des synthés, canevas de l'Éditeur et moniteurs.
- `src/ui/` : panneaux de l'Éditeur (outils, calques, propriétés, ligne de temps).
- `src/sequence/` : conducteur et moteur de diffusion (Entrée → Boucle → Sortie).
- `src/logic/` : logique visuelle (blocs, moteur, simulation, cadres réseaux sociaux) ; `electron/social.cjs` : connecteur Facebook.
