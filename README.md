# Emploi du temps des examens par algorithme génétique

Projet du module « Optimisation combinatoire et métaheuristiques ».

## Installation et exécution

```bash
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

## Fichiers

| Fichier | Rôle |
|---|---|
| `data.py` | Jeu de données (15 matières, 4 groupes, 6 salles, 5 jours × 3 créneaux) et poids |
| `fitness.py` | Fonction objectif `evaluate_fitness`, détail des pénalités, vérification indépendante |
| `genetic.py` | `generate_initial_population`, `selection`, `crossover`, `mutation`, `genetic_algorithm` |
| `baselines.py` | Recherche aléatoire (même budget) et heuristique gloutonne |
| `visualization.py` | `display_schedule` et les 7 figures |
| `main.py` | Lance toute l'expérience et écrit les résultats dans `outputs/` |
| `rapport.md` / `rapport.docx` | Rapport complet |
| `presentation.pptx` | Présentation de soutenance (10 diapositives) |

## Résultats (graine 42)

| Méthode | Coût F | Violations strictes |
|---|---|---|
| Planning aléatoire | 15 360 | 15 |
| Recherche aléatoire (même budget) | 4 150 | 4 |
| Glouton | 990 | 0 |
| **Algorithme génétique** | **10** | **0** |

Sur 10 exécutions, l'AG produit 10 plannings sans aucune violation stricte et atteint l'optimum prouvé (F = 0) dans 7 cas.
