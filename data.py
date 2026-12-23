"""
data.py — Jeu de données fictif (mais réaliste) et modèle du problème.

Ce module construit l'« instance » du problème d'emploi du temps des examens :
    * 5 jours x 3 créneaux = 15 créneaux horaires (de durées différentes) ;
    * 4 groupes d'étudiants ;
    * 6 salles de capacités différentes ;
    * 15 matières (examens), chacune liée à un groupe, avec un effectif,
      une durée et un niveau de difficulté.

Le jeu de données est 100 % déterministe (aucun tirage aléatoire) : il est donc
parfaitement reproductible d'une exécution à l'autre.
"""

from dataclasses import dataclass, field

import numpy as np
import pandas as pd

# ---------------------------------------------------------------------------
# 1) Données brutes
# ---------------------------------------------------------------------------

DAYS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi"]

# (identifiant, début, fin, durée disponible en minutes)
# Les créneaux n'ont pas tous la même longueur : un examen de 3 h ne peut
# donc avoir lieu que l'après-midi -> la contrainte de durée est « active ».
SLOTS = [
    ("C1", "08:00", "10:00", 120),
    ("C2", "10:30", "13:00", 150),
    ("C3", "14:00", "17:00", 180),
]

GROUPS = pd.DataFrame(
    [
        ("G1", "L1 Informatique", 125),
        ("G2", "L2 Informatique", 92),
        ("G3", "L3 Informatique", 64),
        ("G4", "M1 Recherche Opérationnelle", 38),
    ],
    columns=["id", "nom", "effectif"],
)

ROOMS = pd.DataFrame(
    [
        ("R1", "Amphi A", 130),
        ("R2", "Amphi B", 100),
        ("R3", "Salle 101", 70),
        ("R4", "Salle 102", 60),
        ("R5", "Salle TD1", 40),
        ("R6", "Salle TD2", 30),
    ],
    columns=["id", "nom", "capacite"],
)

# Difficulté : 1 = facile, 2 = moyen, 3 = difficile
SUBJECTS = pd.DataFrame(
    [
        # id     nom                               groupe  effectif durée(min) difficulté
        ("M01", "Algorithmique 1",                   "G1", 122, 120, 2),
        ("M02", "Analyse mathématique",              "G1", 125, 180, 3),
        ("M03", "Architecture des ordinateurs",      "G1", 118, 120, 2),
        ("M04", "Anglais scientifique",              "G1", 110,  90, 1),
        ("M05", "Structures de données",             "G2",  92, 150, 3),
        ("M06", "Probabilités et statistiques",      "G2",  90, 120, 3),
        ("M07", "Bases de données",                  "G2",  88, 120, 2),
        ("M08", "Systèmes d'exploitation",           "G2",  85, 180, 2),
        ("M09", "Théorie des graphes",               "G3",  64, 150, 3),
        ("M10", "Génie logiciel",                    "G3",  60, 120, 1),
        ("M11", "Réseaux informatiques",             "G3",  62, 120, 2),
        ("M12", "Compilation",                       "G3",  58, 180, 3),
        ("M13", "Optimisation combinatoire",         "G4",  38, 180, 3),
        ("M14", "Programmation linéaire",            "G4",  36, 120, 2),
        ("M15", "Apprentissage automatique",         "G4",  35, 150, 2),
    ],
    columns=["id", "nom", "groupe", "effectif", "duree", "difficulte"],
)

# ---------------------------------------------------------------------------
# 2) Paramètres de la fonction objectif
# ---------------------------------------------------------------------------

W_HARD = 1000      # poids d'une violation de contrainte stricte
W_CONFLICT = 100   # poids d'un « conflit » de proximité (examens consécutifs)
W_SOFT = 10        # poids d'une unité de pénalité de confort

DIFFICULT_LEVEL = 3   # difficulté à partir de laquelle un examen est « difficile »
MAX_DIFFICULT_PER_DAY = 1  # par groupe et par jour
MAX_GAP = 3           # écart maximal toléré (en créneaux) entre 2 examens d'un groupe


# ---------------------------------------------------------------------------
# 3) Instance « numérique » utilisée par l'algorithme
# ---------------------------------------------------------------------------

@dataclass
class Instance:
    """Représentation vectorisée (NumPy) du problème, pour un calcul rapide."""

    subjects: pd.DataFrame
    groups: pd.DataFrame
    rooms: pd.DataFrame
    days: list
    slots: list

    # Remplis automatiquement dans __post_init__
    n_exams: int = field(init=False)
    n_groups: int = field(init=False)
    n_rooms: int = field(init=False)
    n_days: int = field(init=False)
    n_slots_per_day: int = field(init=False)
    n_timeslots: int = field(init=False)

    def __post_init__(self):
        self.n_exams = len(self.subjects)
        self.n_groups = len(self.groups)
        self.n_rooms = len(self.rooms)
        self.n_days = len(self.days)
        self.n_slots_per_day = len(self.slots)
        self.n_timeslots = self.n_days * self.n_slots_per_day  # T = 15

        group_index = {g: i for i, g in enumerate(self.groups["id"])}

        # Attributs des examens (vecteurs de taille n_exams)
        self.exam_group = self.subjects["groupe"].map(group_index).to_numpy()
        self.exam_size = self.subjects["effectif"].to_numpy()
        self.exam_dur = self.subjects["duree"].to_numpy()
        self.exam_difficult = (self.subjects["difficulte"] >= DIFFICULT_LEVEL).to_numpy()

        # Attributs des salles et des créneaux
        self.room_cap = self.rooms["capacite"].to_numpy()
        # créneau global t = jour * 3 + position dans la journée
        self.ts_day = np.repeat(np.arange(self.n_days), self.n_slots_per_day)
        self.ts_pos = np.tile(np.arange(self.n_slots_per_day), self.n_days)
        self.ts_len = np.array([s[3] for s in self.slots])[self.ts_pos]

        # Domaines « admissibles » de chaque examen (utilisés par la mutation
        # et par l'heuristique gloutonne) : créneaux assez longs, salles assez
        # grandes. Ce sont exactement les contraintes strictes unaires.
        self.allowed_ts = [np.flatnonzero(self.ts_len >= d) for d in self.exam_dur]
        self.allowed_rooms = [np.flatnonzero(self.room_cap >= s) for s in self.exam_size]

        # Indices des examens de chaque groupe (pour la pénalité d'attente)
        self.group_exams = [np.flatnonzero(self.exam_group == g) for g in range(self.n_groups)]

    # Petits utilitaires d'affichage ---------------------------------------
    def timeslot_label(self, t: int) -> str:
        d, p = divmod(int(t), self.n_slots_per_day)
        sid, start, end, _ = self.slots[p]
        return f"{self.days[d]} {sid} ({start}-{end})"

    def check_feasibility(self):
        """Vérifie qu'il existe au moins un créneau et une salle pour chaque examen."""
        for i, (ts, rs) in enumerate(zip(self.allowed_ts, self.allowed_rooms)):
            if len(ts) == 0 or len(rs) == 0:
                raise ValueError(f"Examen {self.subjects.id[i]} impossible à placer")


def build_instance() -> Instance:
    """Construit l'instance du problème à partir des données ci-dessus."""
    inst = Instance(SUBJECTS.copy(), GROUPS.copy(), ROOMS.copy(), DAYS, SLOTS)
    inst.check_feasibility()
    return inst


def export_dataset(path_dir: str) -> None:
    """Sauvegarde le jeu de données en CSV (pratique pour le rapport)."""
    SUBJECTS.to_csv(f"{path_dir}/matieres.csv", index=False)
    GROUPS.to_csv(f"{path_dir}/groupes.csv", index=False)
    ROOMS.to_csv(f"{path_dir}/salles.csv", index=False)
    pd.DataFrame(SLOTS, columns=["id", "debut", "fin", "duree_min"]).to_csv(
        f"{path_dir}/creneaux.csv", index=False)
