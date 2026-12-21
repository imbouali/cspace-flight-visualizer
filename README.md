# C’Space Flight Lab

Prototype web local de visualisation 3D d’une fusée C’Space. Le tableau affiche une simulation déterministe de télémétrie en temps réel, une orientation IMU et une trajectoire locale, avec import d’un modèle CAO.

## Démarrer

```sh
npm install
npm run dev
```

Vérifications disponibles :

```sh
npm run build
npm run lint
```

## Capteurs et données

La liste d’achat indique :

- **LSM6DSO32** : accéléromètre et gyroscope 3 axes. Le prototype expose l’accélération en m/s², la vitesse angulaire en rad/s et l’orientation sous forme de quaternion.
- **MS5607 ou BMP390** : baromètre. La liste ne tranche pas entre les deux ; confirmer le modèle, la carte breakout et la configuration avant de définir le format de vol.
- **ESP32** : microcontrôleur provisoire à confirmer.
- **microSD** : prévue pour les journaux de vol, mais le schéma des fichiers n’est pas encore défini. L’import de données SD n’est pas inclus dans ce prototype.
- **SA828** : module radio listé ; liaison série et protocole non spécifiés.

La simulation tourne à 10 échantillons/s dans le tableau et illustre propulsion, vol balistique et descente. Elle démarre à 4× par défaut, peut être réglée à 1× ou 2×, et s’arrête automatiquement à la fin du scénario (environ T+49,9 s). Le bouton « Rejouer » relance le vol. Ce n’est ni une télémétrie matérielle ni un modèle certifié de dynamique de vol. La trajectoire affichée est un profil de référence auquel on ajoute une dérive inertielle simulée ; elle ne représente pas une position absolue mesurée.

## Profil StabTraj fourni

Le profil de démonstration reprend quelques jalons arrondis de l’onglet `Trajecto` de `ESA_stabtraj_v0.4_RCE1.xlsx` : fusée de 1,4599 kg, rampe à 80°, sortie de rampe vers 0,19 s, fin de propulsion vers 1,11 s, apogée vers 7,96 s à 319,6 m, puis récupération sous parachute vers 49,9 s. Le tableau associe aussi un vent de 5 m/s et un déport latéral d’environ 209,8 m. Les points d’ascension sont interpolés ; la descente est simplifiée à une vitesse moyenne constante.

Le fichier fourni identifie StabTraj v3.5.3 et indique une licence CC BY-SA 3.0. Ce prototype ne redistribue pas le classeur et ne reprend pas ses formules ; il utilise uniquement ces jalons de scénario. Attribution : [StabTraj, Planète Sciences Espace](http://www.planete-sciences.org/espace/basedoc/), [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).

Le scénario mentionne le moteur Pandora / Pro24-6G-BS 143G150 et un largage de satellite à 3,5 s ; le prototype n’intègre pas le satellite. Confirmer que cette configuration StabTraj correspond bien à la fusée et au moteur réellement prévus avant d’utiliser ces valeurs comme cible.

## Import CAO

Le visualiseur accepte `.step`, `.stp`, `.glb`, `.gltf`, `.obj` et `.stl`. L’assemblage complet `fusee.stp` est inclus dans `public/models` et chargé automatiquement au démarrage ; le fichier Inventor natif `.iam` n’est pas directement importable par le navigateur. Les fichiers STEP sont triangulés localement dans le navigateur grâce à `occt-import-js` (licence LGPL-2.1). Les références externes de textures, binaires glTF ou fichiers matériaux OBJ peuvent nécessiter un export autonome.

Le parachute visible dans la scène est une surimpression 3D de démonstration, distincte du modèle CAO. Il commence à s’ouvrir à l’apogée StabTraj (T+7,96 s) et se déploie visuellement sur une seconde ; ce rendu n’est pas une consigne ni une validation de sécurité de vol.

## Réserves matérielles

Les limites nominales du module de télémétrie sont indicatives et décrivent les plages de mesure configurées des références mentionnées, pas les limites électriques absolues. Vérifier la référence exacte, le breakout, les plages choisies et le repère des axes sur les fiches techniques avant tout usage avec le matériel.
