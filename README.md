# ExamSchedule AI

Planification automatique d'examens universitaires par algorithme génétique, avec une interface web.

Le programme place chaque examen dans un créneau et une salle. Il respecte les contraintes strictes (pas de conflit d'étudiants ni de salle, capacité, durée) et améliore le confort : examens espacés, journées équilibrées, attentes courtes.

![Emploi du temps généré, vue par semaine](docs/emploi-du-temps.png)

Projet du module « Optimisation combinatoire et métaheuristiques ».

## Résultats (graine 42)

| Méthode | Coût F | Violations strictes |
|---|---|---|
| Planning aléatoire | 15 360 | 15 |
| Recherche aléatoire (même budget) | 4 150 | 4 |
| Glouton | 990 | 0 |
| **Algorithme génétique** | **10** | **0** |

Sur 10 exécutions, l'AG produit 10 plannings sans aucune violation stricte et atteint l'optimum prouvé (F = 0) dans 7 cas.

![Comparaison des méthodes](outputs/fig6_comparaison_methodes.png)

## Installation et exécution

```bash
git clone https://github.com/hsini-amine/examschedule.git
cd examschedule
pip install -r requirements.txt
python main.py              # expérience complète (~20 s)
python main.py --runs 20    # étude de robustesse plus large
python main.py --seed 7     # autre graine pour l'exécution de référence
```

## Interface web ExamSchedule AI

```bash
python app.py               # ouvre http://127.0.0.1:8050 dans le navigateur
```

Sous Windows, double-cliquer sur `lancer_interface.bat` fait la même chose.

L'interface appelle directement les modules existants (aucune modification de
l'algorithme, des contraintes ni de la fonction objectif) : tableau de bord,
gestion des matières / groupes / salles, génération avec suivi en direct,
calendrier hebdomadaire (filtres, export CSV, impression), analyse,
vérification des contraintes et paramètres. Les données modifiées et le dernier
résultat sont enregistrés dans `webapp_data/` ; `data.py` n'est jamais modifié.

![Tableau de bord](docs/dashboard.png)

## Méthode

Un planning est un tableau de 15 couples (créneau, salle). On minimise `F = 1000 × H + 100 × C + 10 × S`, où H compte les violations strictes, C les examens consécutifs d'un même groupe et S les pénalités de confort.

L'algorithme utilise une sélection par tournoi, un croisement uniforme, une mutation à trois opérateurs et l'élitisme. Il s'arrête à F = 0, après stagnation ou au nombre maximal de générations. Le détail est dans [`rapport.pdf`](rapport.pdf).

## Fichiers

| Fichier | Rôle |
|---|---|
| `data.py` | Jeu de données (15 matières, 4 groupes, 6 salles, 5 jours × 3 créneaux) et poids |
| `fitness.py` | Fonction objectif `evaluate_fitness`, détail des pénalités, vérification indépendante |
| `genetic.py` | `generate_initial_population`, `selection`, `crossover`, `mutation`, `genetic_algorithm` |
| `baselines.py` | Recherche aléatoire (même budget) et heuristique gloutonne |
| `visualization.py` | `display_schedule` et les 7 figures |
| `main.py` | Lance toute l'expérience et écrit les résultats dans `outputs/` |
| `app.py`, `webapp/` | Serveur et interface web |
| `tests/` | Tests automatiques |
| `rapport.md` / `rapport.docx` / `rapport.pdf` | Rapport complet |
| `presentation.pptx` | Présentation de soutenance (10 diapositives) |

## Tests

```bash
pip install pytest
pytest
```

## Limites et suite

- Le jeu de données est petit (15 examens) : il reste à tester des instances plus grandes.
- L'AG reste à comparer à une méthode exacte (OR-Tools) et au recuit simulé.
