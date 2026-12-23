---
title: "Optimisation automatique de l'emploi du temps des examens par algorithme génétique"
subtitle: "Module : Optimisation combinatoire et métaheuristiques"
lang: fr
---

# 1. Introduction et problématique

Chaque session d'examens oblige l'université à placer un ensemble d'épreuves dans un nombre limité de **créneaux horaires** et de **salles**. Faite à la main, cette planification produit souvent les mêmes erreurs :

* un étudiant convoqué à deux examens au même moment ;
* une salle attribuée à deux examens simultanément ;
* une salle trop petite pour l'effectif ;
* un examen de 3 h placé sur un créneau de 2 h ;
* des examens d'un même groupe enchaînés sans pause, des journées surchargées et d'autres vides, ou au contraire de longues attentes entre deux épreuves.

Ce problème est un **problème d'emploi du temps d'examens** (*Examination Timetabling Problem*, ETP). Il généralise la **coloration de graphe** : chaque examen est un sommet, deux examens qui partagent des étudiants sont reliés, et chaque « couleur » est un créneau. Il est donc **NP-difficile**. Sur notre petite instance, l'espace de recherche compte déjà $(15 \times 6)^{15} \approx 10^{29}$ plannings possibles, ce qui interdit toute énumération.

**Objectif du projet** : concevoir une application Python qui génère automatiquement un planning
(i) respectant **toutes** les contraintes strictes et
(ii) minimisant les pénalités liées au confort des étudiants,
à l'aide d'une **métaheuristique : l'algorithme génétique (AG)**. Nous comparons ensuite ses résultats à ceux de deux méthodes de référence, une recherche aléatoire et une heuristique gloutonne.

# 2. Jeu de données

Le jeu de données est fictif mais réaliste. Il est **entièrement déterministe**, et donc reproductible ; il est défini dans `data.py` et exporté en CSV dans `outputs/`.

**Calendrier** : 5 jours (lundi → vendredi) × 3 créneaux = **15 créneaux**. Les créneaux n'ont pas tous la même durée, ce qui rend la contrainte de durée réellement active :

| Créneau | Horaire | Durée disponible |
|---|---|---|
| C1 | 08:00–10:00 | 120 min |
| C2 | 10:30–13:00 | 150 min |
| C3 | 14:00–17:00 | 180 min |

**Groupes** (4) : L1 Informatique (125 étudiants), L2 Informatique (92), L3 Informatique (64), M1 Recherche Opérationnelle (38).

**Salles** (6) : Amphi A (130 places), Amphi B (100), Salle 101 (70), Salle 102 (60), Salle TD1 (40), Salle TD2 (30).

**Matières** (15) : difficulté 1 = facile, 2 = moyenne, 3 = difficile.

| Id | Matière | Groupe | Effectif | Durée | Diff. |
|---|---|---|---|---|---|
| M01 | Algorithmique 1 | L1 | 122 | 120 | 2 |
| M02 | Analyse mathématique | L1 | 125 | 180 | 3 |
| M03 | Architecture des ordinateurs | L1 | 118 | 120 | 2 |
| M04 | Anglais scientifique | L1 | 110 | 90 | 1 |
| M05 | Structures de données | L2 | 92 | 150 | 3 |
| M06 | Probabilités et statistiques | L2 | 90 | 120 | 3 |
| M07 | Bases de données | L2 | 88 | 120 | 2 |
| M08 | Systèmes d'exploitation | L2 | 85 | 180 | 2 |
| M09 | Théorie des graphes | L3 | 64 | 150 | 3 |
| M10 | Génie logiciel | L3 | 60 | 120 | 1 |
| M11 | Réseaux informatiques | L3 | 62 | 120 | 2 |
| M12 | Compilation | L3 | 58 | 180 | 3 |
| M13 | Optimisation combinatoire | M1 | 38 | 180 | 3 |
| M14 | Programmation linéaire | M1 | 36 | 120 | 2 |
| M15 | Apprentissage automatique | M1 | 35 | 150 | 2 |

Les données sont construites pour créer de la tension :

* les examens de L1 (110 à 125 étudiants) ne tiennent **que** dans l'Amphi A ;
* ceux de L2 tiennent dans l'Amphi A ou l'Amphi B ;
* les examens de 3 h (M02, M08, M12, M13) ne peuvent avoir lieu **que l'après-midi** (C3).

# 3. Modélisation mathématique

## 3.1 Ensembles et paramètres

* $E$ : examens ($|E| = 15$) ; $G$ : groupes ; $R$ : salles ; $T = \{0,\dots,14\}$ : créneaux, avec $D = 5$ jours et $P = 3$ créneaux par jour.
* Pour $e \in E$ : groupe $g_e$, effectif $n_e$, durée $d_e$, indicateur « difficile » $\delta_e \in \{0,1\}$ (difficulté = 3).
* Pour $r \in R$ : capacité $\mathrm{cap}_r$. Pour $t \in T$ : durée $L_t$, jour $\mathrm{day}(t)$ et position $\mathrm{pos}(t)$ dans la journée.

## 3.2 Variables de décision

Formulation binaire classique : $x_{e,t,r} = 1$ si l'examen $e$ a lieu au créneau $t$ dans la salle $r$, avec
$$\sum_{t \in T}\sum_{r \in R} x_{e,t,r} = 1 \quad \forall e \in E \qquad \text{(chaque examen est placé exactement une fois).}$$

Dans l'AG, nous utilisons un **codage entier compact** équivalent : chaque examen $e$ reçoit un couple $(t_e, r_e)$. La contrainte ci-dessus est alors **satisfaite par construction**, ce qui illustre l'intérêt d'un bon codage.

## 3.3 Contraintes strictes (*hard*) : elles doivent être satisfaites

Notons $y_{g,t} = \#\{e : g_e = g,\ t_e = t\}$ (nombre d'examens du groupe $g$ au créneau $t$) et $z_{r,t} = \#\{e : r_e = r,\ t_e = t\}$.

| | Contrainte | Formulation | Mesure de violation |
|---|---|---|---|
| H1 | Un étudiant ne passe pas deux examens simultanément | $y_{g,t} \le 1\ \ \forall g,t$ | $\sum_{g,t} \binom{y_{g,t}}{2}$ (paires en conflit) |
| H2 | Une salle n'accueille qu'un examen à la fois | $z_{r,t} \le 1\ \ \forall r,t$ | $\sum_{r,t} \binom{z_{r,t}}{2}$ |
| H3 | Capacité suffisante | $n_e \le \mathrm{cap}_{r_e}\ \ \forall e$ | $\#\{e : n_e > \mathrm{cap}_{r_e}\}$ |
| H4 | Durée compatible avec le créneau | $d_e \le L_{t_e}\ \ \forall e$ | $\#\{e : d_e > L_{t_e}\}$ |

$$H = H_1 + H_2 + H_3 + H_4$$

## 3.4 Contraintes souples (*soft*) : elles doivent être optimisées

| | Contrainte | Pénalité |
|---|---|---|
| S1 | Pas deux examens d'un même groupe sur des créneaux **consécutifs d'une même journée** (C1–C2 ou C2–C3) | $C = \sum_{g}\sum_{d}\sum_{p=1}^{P-1} y_{g,(d,p)}\, y_{g,(d,p+1)}$ |
| S2 | Équilibrer le nombre d'examens par jour | $S_2 = \sum_d \lvert N_d - \lvert E\rvert / D \rvert$, avec $N_d$ le nombre d'examens du jour $d$ (idéal : 3) |
| S3 | Pas trop d'examens difficiles le même jour (par groupe) | $S_3 = \sum_{g,d} \max(0,\ \Delta_{g,d} - 1)$, avec $\Delta_{g,d}$ le nombre d'examens difficiles du groupe $g$ le jour $d$ |
| S4 | Éviter les longues attentes entre deux examens d'un groupe | $S_4 = \sum_g \sum_k \max(0,\ t_{g,(k+1)} - t_{g,(k)} - \Gamma)$, avec $\Gamma = 3$ créneaux (≈ 1 jour) |

$$S = S_2 + S_3 + S_4$$

S1 et S4 tirent dans des **directions opposées** : S1 pousse à espacer les examens, S4 à ne pas trop les espacer. Le bon planning est un compromis, et c'est précisément ce qui rend l'optimisation intéressante.

## 3.5 Fonction objectif (à minimiser)

$$\boxed{F = 1000 \cdot H \;+\; 100 \cdot C \;+\; 10 \cdot S}$$

**Différence entre contraintes strictes et souples.**

* Une contrainte **stricte** définit la *faisabilité*. Un planning qui la viole est inutilisable : un étudiant ne peut pas être à deux endroits à la fois.
* Une contrainte **souple** mesure la *qualité* d'un planning faisable. La violer est indésirable mais tolérable.

En optimisation exacte (PLNE), les contraintes strictes seraient de vraies contraintes et seules les souples entreraient dans l'objectif. Avec un AG, on les **relâche en pénalités**. On laisse ainsi la population traverser des zones infaisables, ce qui facilite l'exploration, tout en les rendant extrêmement coûteuses.

**Interprétation de la formule et justification des coefficients.** La formule définit trois niveaux hiérarchiques, séparés chacun par un facteur 10 :

1. **×1000 : violations strictes ($H$).** Elles doivent dominer tout le reste. Une seule violation (1000) coûte plus cher que le pire planning faisable observé : le glouton, avec $100C + 10S = 990$. L'AG préfère donc toujours rendre un planning faisable avant de l'améliorer.
2. **×100 : « conflits » ($C$ = examens consécutifs).** C'est la contrainte souple la plus pénalisante pour l'étudiant : enchaîner deux épreuves sans récupération. On la considère comme un quasi-conflit d'emploi du temps.
3. **×10 : pénalités de confort ($S$).** Équilibre des journées, examens difficiles regroupés, attentes : elles affinent la qualité.

L'écart d'un ordre de grandeur entre niveaux réalise une **optimisation quasi-lexicographique** : on réduit d'abord $H$, puis $C$, puis $S$. Pour une garantie lexicographique *stricte*, il faudrait $1000 > 100\,C_{\max} + 10\,S_{\max}$, ce qui n'est pas assuré dans le pire cas théorique. En pratique, l'expérience montre que $H$ tombe à 0 dès la 8ᵉ génération et que l'AG ne « sacrifie » jamais une contrainte stricte. Changer ces poids change la définition même de l'« optimum ». C'est un choix du **décideur**, pas de l'algorithme.

**Borne inférieure.** $F \ge 0$. Un planning de coût $F = 0$ est donc **optimal de façon prouvée**, ce qui nous fournit un critère d'arrêt naturel.

# 4. L'algorithme génétique

## 4.1 Principe

Un AG imite la sélection naturelle. Il fait évoluer une **population** de solutions candidates (les plannings). Les meilleures sont **sélectionnées** puis se **reproduisent** : le croisement combine deux parents, la mutation introduit des modifications aléatoires. Le croisement **exploite** les bonnes structures existantes ; la mutation **explore** de nouvelles régions de l'espace.

## 4.2 Codage (chromosome)

Un individu est une matrice NumPy `(15, 2)`. La ligne $i$ (un **gène**) contient le couple *(créneau, salle)* de l'examen $i$.

```
           créneau  salle
M01  ->  [   14,      0  ]   (Vendredi C3, Amphi A)
M02  ->  [   11,      0  ]   (Jeudi C3,    Amphi A)
...
```

Ce codage direct garantit qu'un examen est toujours placé exactement une fois. Il permet aussi des opérateurs simples, et l'évaluation est vectorisable avec NumPy.

## 4.3 Les sept étapes

1. **Initialisation** (`generate_initial_population`). On génère 100 plannings **totalement aléatoires** : créneau et salle sont tirés uniformément. On part volontairement de solutions naïves, pleines de violations, pour démontrer la capacité de correction de l'AG.

2. **Évaluation** (`evaluate_fitness`). On calcule $F$ pour chaque individu. Les matrices $y_{g,t}$ et $z_{r,t}$ sont construites avec `np.add.at`, puis toutes les pénalités s'en déduisent par des opérations vectorielles (≈ 50 µs par planning).

3. **Sélection** (`selection`) : **tournoi de taille $k = 3$**. On tire 3 individus au hasard et on garde le meilleur. Ce choix est préférable à la roulette ici, pour trois raisons :
    * on minimise un coût qui varie de 0 à plus de 15 000, alors que la roulette est très sensible à cette échelle ;
    * le tournoi ne dépend que du **rang** des individus ;
    * $k$ règle simplement la pression de sélection.

4. **Croisement** (`crossover`) : **croisement uniforme au niveau de l'examen**, avec un taux de 0,9. Pour chaque examen, l'enfant hérite du couple *(créneau, salle)* de l'un ou l'autre parent avec probabilité ½. Le couple est transmis **en bloc** : une affectation cohérente, comme « M02 en C3 dans l'Amphi A », n'est jamais cassée. Le croisement uniforme convient bien ici car l'ordre des examens dans le chromosome n'a pas de signification ; il n'existe donc pas de « blocs contigus » à préserver, contrairement à ce que suppose le croisement à un point.

5. **Mutation** (`mutation`). Chaque gène mute avec probabilité 0,1, soit ≈ 1,5 gène par enfant. Trois opérateurs sont possibles :
    * **40 %** : nouveau créneau tiré dans le **domaine admissible** de l'examen (créneaux assez longs) ;
    * **30 %** : nouvelle salle tirée dans le domaine admissible (salles assez grandes) ;
    * **30 %** : **échange** des créneaux de deux examens, ce qui conserve la charge par jour.

    C'est une **mutation informée** : elle réduit la taille de l'espace exploré et répare naturellement H3 et H4, sans pour autant interdire ces violations dans la population.

6. **Remplacement** : **générationnel avec élitisme**. Les 2 meilleurs individus sont recopiés tels quels ; les 98 autres places reviennent aux enfants. L'élitisme garantit que le meilleur coût ne peut **jamais augmenter**, d'où une courbe monotone.

7. **Critère d'arrêt.** On s'arrête dès que l'une des conditions suivantes est remplie :
    * **$F = 0$** : optimum prouvé ;
    * **stagnation** : 200 générations sans amélioration ;
    * **500 générations** au maximum.

## 4.4 Paramètres

| Paramètre | Valeur | Justification |
|---|---|---|
| Taille de population | 100 | bon compromis diversité / coût pour 15 gènes |
| Générations max | 500 | jamais atteint en pratique (arrêt plus tôt) |
| Taux de croisement | 0,9 | valeur classique (0,6–0,95) |
| Taux de mutation / gène | 0,1 | ≈ 1,5 mutation par enfant (règle $1/n$ légèrement renforcée) |
| Taille du tournoi $k$ | 3 | pression de sélection modérée |
| Élitisme | 2 | monotonie sans perte de diversité |
| Patience (stagnation) | 200 | évite de calculer inutilement |
| Graine aléatoire | 42 | reproductibilité |

## 4.5 Pseudo-code

```
P ← population aléatoire de taille N ; évaluer P
tant que non (F* = 0 ou stagnation ≥ 200 ou gen = 500) :
    élites ← 2 meilleurs de P
    parents ← tournoi(P, k=3)
    pour chaque paire (p1, p2) : (c1, c2) ← croisement_uniforme(p1, p2)
                                  muter(c1), muter(c2)
    P ← élites ∪ enfants ; évaluer ; mettre à jour le meilleur F*
retourner le meilleur planning
```

# 5. Architecture de l'application

```
projet_examens/
├── data.py           # jeu de données + Instance (vecteurs NumPy, domaines admissibles)
├── fitness.py        # compute_penalties, evaluate_fitness, verify_hard_constraints
├── genetic.py        # generate_initial_population, selection, crossover, mutation, genetic_algorithm
├── baselines.py      # random_search, greedy_schedule (méthodes de référence)
├── visualization.py  # display_schedule + 7 figures (Matplotlib / Seaborn)
├── main.py           # orchestre l'expérience complète
└── outputs/          # CSV, JSON et figures produits
```

Exécution : `pip install -r requirements.txt` puis `python main.py`. L'expérience complète, avec 10 exécutions de robustesse, prend environ 20 s.

**Vérification indépendante.** `verify_hard_constraints` recontrôle le planning final avec une **seconde implémentation** (Pandas `groupby`) distincte de la fonction fitness (matrices NumPy). Une assertion vérifie que les deux concordent : si la fitness contenait une erreur, le programme s'arrêterait.

# 6. Résultats expérimentaux

Tous les chiffres ci-dessous sont produits par `python main.py` (graine 42) ; ils sont exactement reproductibles.

## 6.1 Avant / après optimisation

| Indicateur | Avant (meilleur de la génération 0) | Après (AG) |
|---|---|---|
| H1 Conflits étudiants | 1 | **0** |
| H2 Conflits de salle | 0 | **0** |
| H3 Capacité insuffisante | 5 | **0** |
| H4 Durée > créneau | 1 | **0** |
| **H Violations strictes** | **7** | **0** |
| C Examens consécutifs | 3 | **0** |
| S2 Déséquilibre journalier | 8 | **0** |
| S3 Difficiles le même jour | 0 | **0** |
| S4 Attentes trop longues | 14 | 1 |
| **Coût total F** | **7 520** | **10** |
| Contraintes strictes respectées | — | **180 / 180** |
| Contraintes souples respectées | — | **75 / 76** |
| Temps d'exécution | — | **≈ 1,5 s** (280 générations, 27 540 évaluations) |

Le dénombrement des contraintes élémentaires se fait ainsi :

* H1 : 4 groupes × 15 créneaux ;
* H2 : 6 salles × 15 créneaux ;
* H3 et H4 : 15 examens chacune ;
* contraintes souples : 40 paires de créneaux adjacents (groupe × jour × 2), 5 journées, 20 couples (groupe, jour) et 11 intervalles entre examens successifs.

La **vérification automatique** confirme : *« Toutes les contraintes strictes sont respectées : OUI »*.

![Emploi du temps initial : 7 violations strictes, encadrées en rouge](outputs/fig1_planning_initial.png)

![Emploi du temps optimisé par l'AG](outputs/fig2_planning_optimise.png)

![Heatmaps de répartition : groupes × créneaux et salles × créneaux](outputs/fig3_heatmap_repartition.png)

![Évolution de la fonction de coût au fil des générations](outputs/fig4_convergence.png)

![Pénalités par type, avant / après optimisation](outputs/fig5_penalites_avant_apres.png)

## 6.2 Comparaison des méthodes

| Méthode | Coût F | Violations strictes H | Consécutifs C | Pénalités S | Temps |
|---|---|---|---|---|---|
| Planning aléatoire (1 tirage) | 15 360 | 15 | 2 | 16 | ~0 s |
| Recherche aléatoire (27 540 tirages = même budget que l'AG) | 4 150 | 4 | 0 | 15 | 1,4 s |
| Glouton « plus gros effectif d'abord » | 990 | **0** | 8 | 19 | < 1 ms |
| **Algorithme génétique** | **10** | **0** | **0** | **1** | 1,5 s |

**Robustesse sur 10 exécutions indépendantes** (graines 0 à 9, même budget d'évaluations pour les deux méthodes) :

| Méthode | Coût moyen | Écart-type | Min | Max | Plannings faisables (H = 0) | Optimum prouvé (F = 0) | Temps moyen |
|---|---|---|---|---|---|---|---|
| Recherche aléatoire | 5 178 | 579 | 4 130 | 6 110 | 0 / 10 | 0 / 10 | 0,70 s |
| **Algorithme génétique** | **6** | **9,7** | **0** | **20** | **10 / 10** | **7 / 10** | 0,72 s |

![Comparaison des méthodes](outputs/fig6_comparaison_methodes.png)

![Planning glouton : faisable, mais tous les examens sont entassés lundi et mardi](outputs/fig7_planning_glouton.png)

# 7. Analyse et interprétation

1. **Les contraintes strictes sont résolues très vite.** Grâce au poids 1000, la pression de sélection élimine d'abord les violations strictes : le meilleur individu est **faisable dès la génération 8**. La suite de la recherche sert uniquement à améliorer le confort, ce qui produit les paliers successifs 120 → 70 → 40 → 30 → 20 → 10 visibles sur la courbe.

2. **Le planning final est de très bonne qualité.**
    * Exactement 3 examens par jour.
    * Aucun groupe n'enchaîne deux créneaux consécutifs.
    * Aucun groupe n'a deux examens difficiles le même jour.
    * Tous les examens de 3 h ont lieu l'après-midi.
    * Les effectifs sont logés dans des salles adaptées.

    La seule pénalité restante, S4 = 1, est une attente de 4 créneaux au lieu de 3 pour un groupe.

3. **Le coût moyen de la population reste élevé (≈ 1000).** Ce n'est pas un défaut. La mutation crée régulièrement des enfants avec une violation stricte, ce qui **maintient la diversité** et la capacité d'exploration. Seul le meilleur individu, protégé par l'élitisme, compte pour le résultat.

4. **L'AG trouve l'optimum prouvé dans 70 % des cas.** Les 3 autres exécutions s'arrêtent à F = 20, et celle de référence à F = 10 : ce sont des **optima locaux**. Il s'agit d'une limite connue des AG, la convergence prématurée : la population devient homogène et la mutation seule ne suffit plus à sortir du bassin. Pour cette raison, on présente toujours une **étude multi-exécutions** plutôt qu'un résultat unique.

5. **La recherche aléatoire échoue**, même avec le même budget. Dans un espace de $10^{29}$ solutions, la proportion de plannings faisables est infime ; elle ne trouve **jamais** de planning faisable (H ≥ 4 dans 10 exécutions sur 10). L'AG, lui, **accumule l'information** : la sélection conserve les bons gènes et le croisement les combine. C'est exactement l'intérêt d'une métaheuristique par rapport au hasard.

6. **Le glouton est faisable mais myope.** Il place chaque examen au **premier** créneau libre. Résultat : les 15 examens sont regroupés lundi et mardi, avec 8 enchaînements consécutifs et un déséquilibre journalier de 18. Il garantit les contraintes strictes, mais ignore totalement la qualité. L'AG fait **99 % mieux** (990 → 10) pour un temps de calcul d'environ 1,5 s, négligeable à l'échelle d'une session d'examens.

# 8. Conclusion, limites et perspectives

**Conclusion.** L'algorithme génétique développé produit, en moins de 2 secondes, un emploi du temps qui respecte **100 % des contraintes strictes** (180/180, vérifiées par deux implémentations indépendantes) et 75/76 contraintes souples. Il fait beaucoup mieux qu'une recherche aléatoire de même budget, qui ne produit jamais de planning faisable, et qu'une heuristique gloutonne (coût 990 → 10). Dans 70 % des exécutions, il atteint l'optimum prouvé (F = 0).

**Limites.**

* Instance de petite taille et fictive ; un examen n'est associé qu'à un seul groupe (pas de tronc commun ni d'étudiants inscrits dans plusieurs groupes).
* Les poids (1000/100/10) sont fixés a priori : ils définissent l'optimum, et un autre décideur pourrait les choisir autrement.
* Aucune contrainte sur les surveillants ou les enseignants. Un examen ne peut pas être réparti sur plusieurs salles. L'occupation d'un amphi par un petit groupe n'est pas pénalisée.
* Risque de convergence prématurée (30 % des exécutions bloquées à F = 10 ou 20).

**Perspectives.**

* **Algorithme mémétique** : ajouter une recherche locale (descente ou recherche tabou) sur les meilleurs enfants pour sortir des optima locaux.
* **Mutation adaptative / redémarrages / modèle en îles** pour préserver la diversité.
* **Approche multi-objectif (NSGA-II)** : fournir un front de Pareto (faisabilité × confort × équilibre) au lieu de poids fixes.
* **Comparaison** avec le recuit simulé, la recherche tabou ou un solveur exact PLNE (PuLP, OR-Tools) pour mesurer l'écart à l'optimum sur des instances plus grandes.
* **Enrichissement du modèle** : examens communs à plusieurs groupes, inscriptions individuelles des étudiants, surveillants, salles indisponibles, répartition d'un examen sur plusieurs salles, instances réelles (benchmarks de Toronto ou d'ITC 2007).

# Annexe : questions probables du jury

* **Pourquoi un AG plutôt qu'une méthode exacte ?** Le problème est NP-difficile. Pour 15 examens, un solveur PLNE serait rapide, mais le temps explose sur une instance réelle (centaines d'examens, milliers d'étudiants). L'AG est flexible : ajouter une contrainte revient à ajouter une pénalité.
* **Comment savez-vous que le résultat est bon ?** On dispose de trois éléments : (1) la borne inférieure $F \ge 0$, atteinte dans 7 exécutions sur 10, donc optimum prouvé ; (2) la comparaison à deux méthodes de référence ; (3) une vérification indépendante des contraintes strictes.
* **Pourquoi l'élitisme ?** Sans lui, le meilleur planning pourrait être perdu par croisement ou mutation. Avec 2 élites, la courbe du meilleur coût est monotone.
* **Pourquoi des pénalités plutôt que d'interdire les plannings infaisables ?** Interdire rendrait l'initialisation et les opérateurs très compliqués et fragmenterait l'espace de recherche. Les pénalités laissent l'AG traverser des zones infaisables pour atteindre de meilleures zones faisables.
* **Que se passe-t-il si on change les poids ?** On change la notion d'optimum. Par exemple, avec un poids de S4 plus faible, l'AG étalerait davantage les examens.
* **Le résultat est-il reproductible ?** Oui. Les données sont fixes et toutes les sources de hasard passent par `np.random.default_rng(seed)`.
