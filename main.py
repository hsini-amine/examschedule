"""
main.py — Point d'entrée : exécute toute l'expérience et produit les résultats.

Utilisation :
    python main.py               # expérience complète (graine 42, 10 exécutions)
    python main.py --runs 20     # plus d'exécutions pour l'étude de robustesse
    python main.py --seed 7      # autre graine pour l'exécution de référence

Tous les fichiers produits sont écrits dans le dossier ./outputs/
"""

import argparse
import json
import os
import sys
import time

import numpy as np
import pandas as pd

from data import build_instance, export_dataset, W_HARD, W_CONFLICT, W_SOFT
from fitness import full_report, verify_hard_constraints, count_soft_checks, PENALTY_NAMES
from genetic import genetic_algorithm, random_individual
from baselines import greedy_schedule, random_search
from visualization import (display_schedule, schedule_pivot, plot_schedule_grid, plot_heatmaps,
                           plot_convergence, plot_penalties, plot_methods)

GA_PARAMS = dict(pop_size=100, n_generations=500, crossover_rate=0.9, mutation_rate=0.1,
                 tournament_k=3, elite_size=2, patience=200)


def line(title=""):
    print("\n" + "=" * 78 + (f"\n{title}\n" + "=" * 78 if title else ""))


def main():
    # Affichage correct des accents et symboles (★, →) dans le terminal Windows
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description="Emploi du temps des examens par AG")
    parser.add_argument("--seed", type=int, default=42, help="graine de l'exécution de référence")
    parser.add_argument("--runs", type=int, default=10, help="nb d'exécutions pour la robustesse")
    parser.add_argument("--out", default="outputs", help="dossier de sortie")
    args = parser.parse_args()
    os.makedirs(args.out, exist_ok=True)
    out = lambda name: os.path.join(args.out, name)

    # ------------------------------------------------------------------ données
    inst = build_instance()
    export_dataset(args.out)
    line("1. JEU DE DONNÉES")
    print(inst.subjects.to_string(index=False))
    print("\n", inst.groups.to_string(index=False))
    print("\n", inst.rooms.to_string(index=False))
    print(f"\n{inst.n_days} jours x {inst.n_slots_per_day} créneaux = {inst.n_timeslots} créneaux ;"
          f" espace de recherche = ({inst.n_timeslots} x {inst.n_rooms})^{inst.n_exams}"
          f" ≈ 10^{inst.n_exams * np.log10(inst.n_timeslots * inst.n_rooms):.0f} plannings")
    print(f"Fonction objectif : F = {W_HARD}·H + {W_CONFLICT}·C + {W_SOFT}·S")

    # ------------------------------------------------- exécution de référence
    line(f"2. ALGORITHME GÉNÉTIQUE (graine {args.seed})")
    print("Paramètres :", GA_PARAMS)
    ga = genetic_algorithm(inst, seed=args.seed, verbose=True, **GA_PARAMS)
    initial, best = ga["initial_best"], ga["best"]
    rep_init, rep_best = full_report(initial, inst), full_report(best, inst)
    print(f"Terminé en {ga['time']:.2f} s, {ga['generations']} générations, "
          f"{ga['evaluations']} évaluations.")

    display_schedule(initial, inst, "PLANNING INITIAL (meilleur individu de la génération 0)")
    df_best = display_schedule(best, inst, "PLANNING OPTIMISÉ PAR L'AG")
    df_best.to_csv(out("planning_optimise.csv"), index=False)
    display_schedule(initial, inst, show=False).to_csv(out("planning_initial.csv"), index=False)
    schedule_pivot(best, inst).to_csv(out("planning_optimise_grille.csv"))
    print("\nVue grille :\n", schedule_pivot(best, inst).to_string())

    # ------------------------------------------------------------- évaluation
    line("3. ÉVALUATION AVANT / APRÈS")
    eval_df = pd.DataFrame({
        "Avant (initial)": {PENALTY_NAMES[k]: rep_init[k] for k in PENALTY_NAMES},
        "Après (AG)": {PENALTY_NAMES[k]: rep_best[k] for k in PENALTY_NAMES},
    })
    for label, key in [("H  Violations strictes (total)", "hard"),
                       ("C  Conflits de proximité", "conflicts"),
                       ("S  Pénalités souples", "soft"), ("F  COÛT TOTAL", "cost")]:
        eval_df.loc[label] = [rep_init[key], rep_best[key]]
    print(eval_df.to_string())

    line("4. VÉRIFICATION AUTOMATIQUE DES CONTRAINTES (planning final)")
    hard_check = verify_hard_constraints(best, inst)
    soft_check = count_soft_checks(best, inst)
    print(hard_check.to_string(index=False))
    print()
    print(soft_check.to_string(index=False))
    all_hard_ok = bool((hard_check["statut"] == "OK").all())
    # Cohérence entre les deux implémentations indépendantes
    n_hard_fail = int((hard_check["verifications"] - hard_check["respectees"]).sum())
    assert (n_hard_fail == 0) == (rep_best["hard"] == 0), "Incohérence fitness / vérification !"
    print(f"\n>>> Toutes les contraintes strictes sont respectées : {'OUI' if all_hard_ok else 'NON'}")
    print(f">>> Contraintes strictes respectées : {hard_check['respectees'].sum()}"
          f"/{hard_check['verifications'].sum()}")
    print(f">>> Contraintes souples respectées  : {soft_check['respectees'].sum()}"
          f"/{soft_check['verifications'].sum()}")

    # ------------------------------------------------------------ comparaison
    line("5. COMPARAISON DES MÉTHODES")
    rng = np.random.default_rng(args.seed)
    rand1 = random_individual(inst, rng)
    rs = random_search(inst, ga["evaluations"], seed=args.seed)
    gr = greedy_schedule(inst)
    methods = [("Planning aléatoire\n(1 tirage)", rand1, 0.0),
               ("Recherche aléatoire\n(même budget)", rs["best"], rs["time"]),
               ("Glouton\n(plus gros effectif d'abord)", gr["best"], gr["time"]),
               ("Algorithme génétique", best, ga["time"])]
    summary = []
    for name, ind, t in methods:
        r = full_report(ind, inst)
        summary.append({"Méthode": name, "Coût F": r["cost"], "Violations strictes": r["hard"],
                        "Consécutifs": r["conflicts"], "Pénalités souples": r["soft"],
                        "Temps (s)": round(t, 3)})
    summary = pd.DataFrame(summary)
    print(summary.assign(Méthode=summary["Méthode"].str.replace("\n", " ")).to_string(index=False))
    display_schedule(gr["best"], inst, show=False).to_csv(out("planning_glouton.csv"), index=False)

    # ----------------------------------------------------- robustesse (multi-runs)
    line(f"6. ROBUSTESSE : {args.runs} EXÉCUTIONS INDÉPENDANTES")
    runs, histories = [], []
    for s in range(args.runs):
        g = genetic_algorithm(inst, seed=s, verbose=False, **GA_PARAMS)
        r = random_search(inst, g["evaluations"], seed=1000 + s)
        rg, rr = full_report(g["best"], inst), full_report(r["best"], inst)
        histories.append(g["history"])
        runs.append({"Graine": s, "Méthode": "Algorithme génétique", "Coût F": rg["cost"],
                     "H": rg["hard"], "Générations": g["generations"],
                     "Évaluations": g["evaluations"], "Temps (s)": g["time"]})
        runs.append({"Graine": s, "Méthode": "Recherche aléatoire", "Coût F": rr["cost"],
                     "H": rr["hard"], "Générations": np.nan,
                     "Évaluations": g["evaluations"], "Temps (s)": r["time"]})
        print(f"  graine {s:2d} : AG F = {rg['cost']:6.0f} (H={rg['hard']}, {g['generations']:3d} gén.,"
              f" {g['time']:.2f} s)  |  aléatoire F = {rr['cost']:6.0f} (H={rr['hard']})")
    runs = pd.DataFrame(runs)
    runs.to_csv(out("robustesse_runs.csv"), index=False)
    stats = runs.groupby("Méthode").agg(
        cout_moyen=("Coût F", "mean"), ecart_type=("Coût F", "std"),
        cout_min=("Coût F", "min"), cout_max=("Coût F", "max"),
        taux_H0=("H", lambda x: (x == 0).mean()),
        taux_optimum=("Coût F", lambda x: (x == 0).mean()),
        temps_moyen=("Temps (s)", "mean"), evaluations_moy=("Évaluations", "mean"))
    print("\n", stats.round(2).to_string())

    # ------------------------------------------------------------ figures
    line("7. FIGURES")
    plot_schedule_grid(initial, inst, "Emploi du temps initial (aléatoire)", rep_init,
                       out("fig1_planning_initial.png"))
    plot_schedule_grid(best, inst, "Emploi du temps optimisé par l'algorithme génétique",
                       rep_best, out("fig2_planning_optimise.png"))
    plot_heatmaps(initial, best, inst, out("fig3_heatmap_repartition.png"))
    plot_convergence(ga["history"], histories, out("fig4_convergence.png"))
    plot_penalties(rep_init, rep_best, out("fig5_penalites_avant_apres.png"))
    plot_methods(summary, runs, out("fig6_comparaison_methodes.png"))
    plot_schedule_grid(gr["best"], inst, "Emploi du temps glouton (référence)",
                       full_report(gr["best"], inst), out("fig7_planning_glouton.png"))
    print("Figures enregistrées dans", os.path.abspath(args.out))

    # ------------------------------------------------------------ sauvegarde
    results = {
        "seed": args.seed, "ga_params": GA_PARAMS,
        "ga": {"generations": ga["generations"], "evaluations": ga["evaluations"],
               "time_s": ga["time"], "first_gen_hard0": int(np.argmax(ga["history"]["best_hard"] == 0))},
        "initial": rep_init, "final": rep_best,
        "greedy": full_report(gr["best"], inst), "random_search": full_report(rs["best"], inst),
        "random_single": full_report(rand1, inst),
        "hard_checks": hard_check.to_dict("records"), "soft_checks": soft_check.to_dict("records"),
        "robustness": stats.reset_index().to_dict("records"),
    }
    with open(out("resultats.json"), "w", encoding="utf-8") as f:
        json.dump(results, f, ensure_ascii=False, indent=2, default=float)
    print("Résultats enregistrés dans", out("resultats.json"))


if __name__ == "__main__":
    t0 = time.perf_counter()
    main()
    print(f"\nTemps total d'exécution du script : {time.perf_counter() - t0:.1f} s")
