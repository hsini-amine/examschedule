"""
genetic.py — Algorithme génétique pour l'emploi du temps des examens.

Étapes (une « génération ») :
    1. Initialisation : population de plannings aléatoires
    2. Évaluation     : coût F de chaque planning (fitness.py)
    3. Sélection      : tournoi de taille k
    4. Croisement     : croisement uniforme examen par examen
    5. Mutation       : changement de créneau / de salle / échange de créneaux
    6. Remplacement   : générationnel + élitisme (les meilleurs survivent)
    7. Arrêt          : nb max de générations, coût nul ou stagnation
"""

import time

import numpy as np

from fitness import evaluate_fitness, evaluate_population, full_report


# ---------------------------------------------------------------------------
# 1. Initialisation
# ---------------------------------------------------------------------------

def random_individual(inst, rng) -> np.ndarray:
    """Un planning totalement aléatoire : créneau et salle tirés uniformément."""
    ts = rng.integers(0, inst.n_timeslots, size=inst.n_exams)
    rooms = rng.integers(0, inst.n_rooms, size=inst.n_exams)
    return np.column_stack([ts, rooms])


def generate_initial_population(inst, pop_size: int, rng) -> np.ndarray:
    """
    Génère `pop_size` plannings aléatoires -> tableau (pop_size, n_exams, 2).
    On part volontairement de solutions « naïves » (beaucoup de violations)
    pour montrer la capacité de l'AG à les corriger.
    """
    return np.stack([random_individual(inst, rng) for _ in range(pop_size)])


# ---------------------------------------------------------------------------
# 3. Sélection
# ---------------------------------------------------------------------------

def selection(pop: np.ndarray, costs: np.ndarray, n_parents: int, rng, k: int = 3) -> np.ndarray:
    """
    Sélection par TOURNOI : on tire k individus au hasard et on garde le
    meilleur (coût le plus faible). Répété n_parents fois.

    Pourquoi le tournoi plutôt que la roulette ?
      * on minimise un coût qui varie de 0 à plusieurs milliers : la roulette
        (proportionnelle à la fitness) serait très sensible à l'échelle ;
      * le tournoi ne dépend que du CLASSEMENT des individus ;
      * k règle simplement la pression de sélection (k grand = plus élitiste).
    """
    contenders = rng.integers(0, len(pop), size=(n_parents, k))
    winners = contenders[np.arange(n_parents), np.argmin(costs[contenders], axis=1)]
    return pop[winners]


# ---------------------------------------------------------------------------
# 4. Croisement
# ---------------------------------------------------------------------------

def crossover(p1: np.ndarray, p2: np.ndarray, rng, rate: float = 0.9):
    """
    Croisement UNIFORME au niveau de l'examen : pour chaque examen i,
    l'enfant 1 hérite du couple (créneau, salle) de p1 ou de p2 avec
    probabilité 1/2 ; l'enfant 2 reçoit le complément.

    Le couple (créneau, salle) est transmis en bloc : une affectation
    cohérente (bonne salle pour le bon créneau) n'est jamais cassée.
    Avec probabilité 1 - rate, les parents sont recopiés tels quels.
    """
    if rng.random() > rate:
        return p1.copy(), p2.copy()
    mask = rng.random(len(p1)) < 0.5
    c1 = np.where(mask[:, None], p1, p2)
    c2 = np.where(mask[:, None], p2, p1)
    return c1, c2


# ---------------------------------------------------------------------------
# 5. Mutation
# ---------------------------------------------------------------------------

def mutation(ind: np.ndarray, inst, rng, rate: float = 0.1) -> np.ndarray:
    """
    Chaque examen subit une mutation avec probabilité `rate`. Trois opérateurs :
      * 40 % : nouveau CRÉNEAU tiré dans son domaine admissible
               (créneaux assez longs pour sa durée) ;
      * 30 % : nouvelle SALLE tirée dans son domaine admissible
               (salles assez grandes pour son effectif) ;
      * 30 % : ÉCHANGE du créneau avec un autre examen (conserve la
               répartition par jour, utile pour réduire les conflits).
    Tirer dans les domaines admissibles est une mutation « informée » :
    elle répare naturellement les violations H3/H4 sans les interdire
    complètement (la population initiale peut toujours en contenir).
    """
    child = ind.copy()
    n = inst.n_exams
    for i in np.flatnonzero(rng.random(n) < rate):
        u = rng.random()
        if u < 0.4:
            child[i, 0] = rng.choice(inst.allowed_ts[i])
        elif u < 0.7:
            child[i, 1] = rng.choice(inst.allowed_rooms[i])
        else:
            j = rng.integers(n)
            child[i, 0], child[j, 0] = child[j, 0], child[i, 0]
    return child


# ---------------------------------------------------------------------------
# 6-7. Boucle principale
# ---------------------------------------------------------------------------

def genetic_algorithm(inst, pop_size: int = 100, n_generations: int = 500,
                      crossover_rate: float = 0.9, mutation_rate: float = 0.1,
                      tournament_k: int = 3, elite_size: int = 2,
                      patience: int = 200, seed: int = 42, verbose: bool = True):
    """
    Exécute l'algorithme génétique et retourne un dictionnaire :
        best       : meilleur planning trouvé (n_exams, 2)
        best_cost  : son coût
        history    : coût min / moyen / max et nb de violations strictes par génération
        initial_best : meilleur individu de la génération 0 (planning « initial »)
        evaluations, generations, time
    """
    rng = np.random.default_rng(seed)
    t0 = time.perf_counter()

    # 1. Initialisation + 2. Évaluation
    pop = generate_initial_population(inst, pop_size, rng)
    costs = evaluate_population(pop, inst)
    n_evals = pop_size

    best_idx = int(np.argmin(costs))
    best, best_cost = pop[best_idx].copy(), costs[best_idx]
    initial_best = best.copy()
    history = {"best": [], "mean": [], "worst": [], "best_hard": []}
    stagnation = 0

    for gen in range(n_generations + 1):
        # --- Statistiques de la génération courante ---------------------------
        history["best"].append(costs.min())
        history["mean"].append(costs.mean())
        history["worst"].append(costs.max())
        history["best_hard"].append(full_report(pop[np.argmin(costs)], inst)["hard"])
        if verbose and (gen % 50 == 0):
            print(f"  gén {gen:4d} | meilleur = {costs.min():8.1f} | moyen = {costs.mean():9.1f}")

        # --- 7. Critères d'arrêt ---------------------------------------------
        if best_cost == 0:            # objectif atteint : coût minimal possible
            if verbose:
                print(f"  -> coût nul atteint à la génération {gen} (optimum prouvé)")
            break
        if stagnation >= patience:    # plus d'amélioration depuis `patience` générations
            if verbose:
                print(f"  -> arrêt pour stagnation à la génération {gen}")
            break
        if gen == n_generations:
            break

        # --- 6. Élitisme : les meilleurs passent directement ------------------
        order = np.argsort(costs)
        elites = pop[order[:elite_size]].copy()

        # --- 3. Sélection des parents ------------------------------------------
        n_children = pop_size - elite_size
        parents = selection(pop, costs, n_children + 1, rng, k=tournament_k)

        # --- 4. Croisement + 5. Mutation ----------------------------------------
        children = []
        for a in range(0, n_children, 2):
            c1, c2 = crossover(parents[a], parents[a + 1], rng, crossover_rate)
            children.append(mutation(c1, inst, rng, mutation_rate))
            children.append(mutation(c2, inst, rng, mutation_rate))
        children = np.stack(children[:n_children])

        # --- 6. Remplacement générationnel -------------------------------------
        pop = np.concatenate([elites, children])
        child_costs = evaluate_population(children, inst)
        n_evals += len(children)
        costs = np.concatenate([costs[order[:elite_size]], child_costs])

        # Mise à jour du meilleur individu global
        gen_best = int(np.argmin(costs))
        if costs[gen_best] < best_cost:
            best, best_cost = pop[gen_best].copy(), costs[gen_best]
            stagnation = 0
        else:
            stagnation += 1

    return {
        "best": best, "best_cost": best_cost, "initial_best": initial_best,
        "history": {k: np.array(v) for k, v in history.items()},
        "evaluations": n_evals, "generations": len(history["best"]) - 1,
        "time": time.perf_counter() - t0,
    }
