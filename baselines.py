"""
baselines.py — Méthodes de référence pour juger l'intérêt de l'AG.

* random_search    : on tire N plannings aléatoires et on garde le meilleur
                     (même budget d'évaluations que l'AG -> comparaison équitable).
* greedy_schedule  : heuristique gloutonne constructive classique
                     (« plus gros effectif d'abord », premier créneau libre,
                     plus petite salle suffisante).
"""

import time

import numpy as np

from fitness import evaluate_fitness
from genetic import random_individual


def random_search(inst, n_evaluations: int, seed: int = 0):
    """Recherche aléatoire pure avec un budget de n_evaluations plannings."""
    rng = np.random.default_rng(seed)
    t0 = time.perf_counter()
    best, best_cost = None, np.inf
    for _ in range(n_evaluations):
        ind = random_individual(inst, rng)
        c = evaluate_fitness(ind, inst)
        if c < best_cost:
            best, best_cost = ind, c
    return {"best": best, "best_cost": best_cost, "time": time.perf_counter() - t0}


def greedy_schedule(inst):
    """
    Heuristique gloutonne (type « Largest Enrollment First ») :
      1. trier les examens par effectif décroissant (les plus contraints d'abord) ;
      2. pour chaque examen, parcourir les créneaux dans l'ordre chronologique
         et prendre le PREMIER où :
            - le créneau est assez long,
            - le groupe n'a pas déjà un examen,
            - une salle assez grande est libre (on prend la plus petite : best-fit).
    Elle garantit les contraintes strictes (si une place existe) mais ignore
    totalement les contraintes souples : c'est sa principale faiblesse.
    """
    t0 = time.perf_counter()
    ind = np.full((inst.n_exams, 2), -1, dtype=int)
    room_busy = np.zeros((inst.n_rooms, inst.n_timeslots), dtype=bool)
    group_busy = np.zeros((inst.n_groups, inst.n_timeslots), dtype=bool)
    rooms_by_cap = np.argsort(inst.room_cap)          # de la plus petite à la plus grande

    for i in np.argsort(-inst.exam_size, kind="stable"):
        g = inst.exam_group[i]
        placed = False
        for t in range(inst.n_timeslots):
            if inst.ts_len[t] < inst.exam_dur[i] or group_busy[g, t]:
                continue
            for r in rooms_by_cap:
                if inst.room_cap[r] >= inst.exam_size[i] and not room_busy[r, t]:
                    ind[i] = (t, r)
                    room_busy[r, t] = group_busy[g, t] = True
                    placed = True
                    break
            if placed:
                break
        if not placed:
            raise RuntimeError(f"Glouton : impossible de placer {inst.subjects.id[i]}")
    return {"best": ind, "best_cost": evaluate_fitness(ind, inst),
            "time": time.perf_counter() - t0}
