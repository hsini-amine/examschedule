"""
fitness.py — Évaluation d'un planning (fonction objectif) et vérification.

Codage d'un planning (chromosome)
---------------------------------
Un individu est un tableau NumPy d'entiers de forme (n_exams, 2) :
    ind[i, 0] = créneau global t de l'examen i   (0 .. 14)
    ind[i, 1] = salle r de l'examen i            (0 .. 5)
Chaque ligne est un « gène » ; un planning complet = 15 gènes.

Fonction de coût (à MINIMISER)
------------------------------
    F = 1000 x H  +  100 x C  +  10 x S
avec
    H = violations strictes  = H1 (étudiants) + H2 (salles) + H3 (capacité) + H4 (durée)
    C = conflits de proximité = examens d'un même groupe sur 2 créneaux consécutifs
    S = pénalités de confort  = S2 (déséquilibre) + S3 (difficiles) + S4 (attentes)
"""

import numpy as np
import pandas as pd

from data import (W_HARD, W_CONFLICT, W_SOFT, MAX_DIFFICULT_PER_DAY, MAX_GAP)

PENALTY_NAMES = {
    "h_student": "H1 Conflit étudiants",
    "h_room": "H2 Conflit de salle",
    "h_capacity": "H3 Capacité insuffisante",
    "h_duration": "H4 Durée > créneau",
    "s_consecutive": "S1 Examens consécutifs",
    "s_balance": "S2 Déséquilibre journalier",
    "s_difficult": "S3 Difficiles le même jour",
    "s_gap": "S4 Attente trop longue",
}


def compute_penalties(ind: np.ndarray, inst) -> dict:
    """Calcule le détail de chaque type de pénalité pour un planning."""
    ts, rooms = ind[:, 0], ind[:, 1]
    G, R, T = inst.n_groups, inst.n_rooms, inst.n_timeslots
    D, P = inst.n_days, inst.n_slots_per_day

    # Matrice groupe x créneau : nombre d'examens du groupe g au créneau t
    gt = np.zeros((G, T), dtype=int)
    np.add.at(gt, (inst.exam_group, ts), 1)
    # Matrice salle x créneau : nombre d'examens dans la salle r au créneau t
    rt = np.zeros((R, T), dtype=int)
    np.add.at(rt, (rooms, ts), 1)

    # --- Contraintes strictes ------------------------------------------------
    # H1 : k examens d'un même groupe au même créneau -> k(k-1)/2 paires en conflit
    h_student = int((gt * (gt - 1) // 2).sum())
    # H2 : k examens dans la même salle au même créneau -> k(k-1)/2 paires
    h_room = int((rt * (rt - 1) // 2).sum())
    # H3 : effectif > capacité de la salle
    h_capacity = int((inst.exam_size > inst.room_cap[rooms]).sum())
    # H4 : durée de l'examen > durée du créneau
    h_duration = int((inst.exam_dur > inst.ts_len[ts]).sum())

    # --- Contraintes souples -------------------------------------------------
    # S1 : paires d'examens d'un même groupe sur 2 créneaux consécutifs
    #      d'une même journée (C1-C2 ou C2-C3).
    gdp = gt.reshape(G, D, P)
    s_consecutive = int((gdp[:, :, :-1] * gdp[:, :, 1:]).sum())

    # S2 : écart absolu au nombre idéal d'examens par jour (ici 15/5 = 3)
    per_day = np.bincount(inst.ts_day[ts], minlength=D)
    s_balance = float(np.abs(per_day - inst.n_exams / D).sum())

    # S3 : plus de MAX_DIFFICULT_PER_DAY examens difficiles pour un groupe un même jour
    gd_diff = np.zeros((G, D), dtype=int)
    hard = inst.exam_difficult
    np.add.at(gd_diff, (inst.exam_group[hard], inst.ts_day[ts[hard]]), 1)
    s_difficult = int(np.maximum(gd_diff - MAX_DIFFICULT_PER_DAY, 0).sum())

    # S4 : attentes trop longues — pour chaque groupe, écart (en créneaux)
    #      entre deux examens successifs au-delà de MAX_GAP
    s_gap = 0
    for idx in inst.group_exams:
        gaps = np.diff(np.sort(ts[idx]))
        s_gap += int(np.maximum(gaps - MAX_GAP, 0).sum())

    return {
        "h_student": h_student, "h_room": h_room,
        "h_capacity": h_capacity, "h_duration": h_duration,
        "s_consecutive": s_consecutive, "s_balance": s_balance,
        "s_difficult": s_difficult, "s_gap": s_gap,
    }


def aggregate(p: dict) -> dict:
    """Regroupe les pénalités en H, C, S et calcule le coût total F."""
    H = p["h_student"] + p["h_room"] + p["h_capacity"] + p["h_duration"]
    C = p["s_consecutive"]
    S = p["s_balance"] + p["s_difficult"] + p["s_gap"]
    return {"hard": H, "conflicts": C, "soft": S,
            "cost": W_HARD * H + W_CONFLICT * C + W_SOFT * S}


def evaluate_fitness(ind: np.ndarray, inst) -> float:
    """Fonction objectif : coût total F du planning (plus petit = meilleur)."""
    return aggregate(compute_penalties(ind, inst))["cost"]


def evaluate_population(pop: np.ndarray, inst) -> np.ndarray:
    """Évalue tous les individus d'une population."""
    return np.array([evaluate_fitness(ind, inst) for ind in pop])


def full_report(ind: np.ndarray, inst) -> dict:
    """Pénalités détaillées + agrégats (pour l'affichage et la comparaison)."""
    p = compute_penalties(ind, inst)
    p.update(aggregate(p))
    return p


# ---------------------------------------------------------------------------
# Vérification indépendante des contraintes strictes
# ---------------------------------------------------------------------------

def verify_hard_constraints(ind: np.ndarray, inst) -> pd.DataFrame:
    """
    Vérifie les 4 contraintes strictes avec une implémentation DIFFÉRENTE de
    celle de compute_penalties (Pandas + groupby au lieu de matrices NumPy).
    Si les deux implémentations concordent, on a une bonne garantie que la
    fonction fitness ne contient pas d'erreur.

    Retourne un tableau : contrainte, nb de vérifications, nb respectées, statut.
    """
    df = inst.subjects.copy()
    df["t"] = ind[:, 0]
    df["salle"] = ind[:, 1]
    df["capacite"] = inst.room_cap[ind[:, 1]]
    df["duree_creneau"] = inst.ts_len[ind[:, 0]]

    G, R, T, n = inst.n_groups, inst.n_rooms, inst.n_timeslots, inst.n_exams

    # H1 : chaque couple (groupe, créneau) contient au plus 1 examen
    by_gt = df.groupby(["groupe", "t"]).size()
    h1_bad = int((by_gt > 1).sum())
    # H2 : chaque couple (salle, créneau) contient au plus 1 examen
    by_rt = df.groupby(["salle", "t"]).size()
    h2_bad = int((by_rt > 1).sum())
    # H3 : capacité
    h3_bad = int((df["effectif"] > df["capacite"]).sum())
    # H4 : durée
    h4_bad = int((df["duree"] > df["duree_creneau"]).sum())

    rows = [
        ("H1 Un groupe = au plus 1 examen par créneau", G * T, G * T - h1_bad),
        ("H2 Une salle = au plus 1 examen par créneau", R * T, R * T - h2_bad),
        ("H3 Effectif <= capacité de la salle", n, n - h3_bad),
        ("H4 Durée examen <= durée du créneau", n, n - h4_bad),
    ]
    out = pd.DataFrame(rows, columns=["contrainte", "verifications", "respectees"])
    out["statut"] = np.where(out["verifications"] == out["respectees"], "OK", "VIOLÉE")
    return out


def count_soft_checks(ind: np.ndarray, inst) -> pd.DataFrame:
    """Nombre de contraintes souples élémentaires respectées."""
    ts = ind[:, 0]
    G, D, P = inst.n_groups, inst.n_days, inst.n_slots_per_day
    gt = np.zeros((G, inst.n_timeslots), dtype=int)
    np.add.at(gt, (inst.exam_group, ts), 1)
    gdp = gt.reshape(G, D, P)
    # S1 : couples (groupe, paire de créneaux adjacents) sans double occupation
    adj = gdp[:, :, :-1] * gdp[:, :, 1:]
    s1 = (adj.size, int((adj == 0).sum()))
    # S2 : jours dont la charge est égale à l'idéal (arrondi)
    per_day = np.bincount(inst.ts_day[ts], minlength=D)
    ideal = inst.n_exams / D
    s2 = (D, int((np.abs(per_day - ideal) < 1).sum()))
    # S3 : couples (groupe, jour) avec au plus 1 examen difficile
    gd = np.zeros((G, D), dtype=int)
    hard = inst.exam_difficult
    np.add.at(gd, (inst.exam_group[hard], inst.ts_day[ts[hard]]), 1)
    s3 = (gd.size, int((gd <= MAX_DIFFICULT_PER_DAY).sum()))
    # S4 : intervalles entre examens successifs d'un groupe <= MAX_GAP
    tot, ok = 0, 0
    for idx in inst.group_exams:
        gaps = np.diff(np.sort(ts[idx]))
        tot += len(gaps)
        ok += int((gaps <= MAX_GAP).sum())
    rows = [("S1 Pas d'examens consécutifs (groupe)", *s1),
            ("S2 Charge journalière équilibrée", *s2),
            ("S3 Au plus 1 examen difficile / jour / groupe", *s3),
            (f"S4 Attente <= {MAX_GAP} créneaux", tot, ok)]
    out = pd.DataFrame(rows, columns=["contrainte", "verifications", "respectees"])
    out["statut"] = np.where(out["verifications"] == out["respectees"], "OK", "partiel")
    return out
