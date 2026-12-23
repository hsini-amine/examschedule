"""Tests de la fonction objectif, du glouton et de l'algorithme génétique."""

import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from baselines import greedy_schedule  # noqa: E402
from data import build_instance  # noqa: E402
from fitness import full_report, verify_hard_constraints  # noqa: E402
from genetic import genetic_algorithm, random_individual  # noqa: E402


@pytest.fixture(scope="module")
def inst():
    return build_instance()


@pytest.fixture
def planning_valide(inst):
    return greedy_schedule(inst)["best"].copy()


def test_glouton_respecte_les_contraintes_strictes(inst, planning_valide):
    assert full_report(planning_valide, inst)["hard"] == 0
    assert (verify_hard_constraints(planning_valide, inst)["statut"] == "OK").all()


def test_conflit_etudiants_detecte(inst, planning_valide):
    a, b = inst.group_exams[0][:2]
    planning_valide[b, 0] = planning_valide[a, 0]
    assert full_report(planning_valide, inst)["h_student"] >= 1


def test_conflit_de_salle_detecte(inst, planning_valide):
    planning_valide[1] = planning_valide[0]
    assert full_report(planning_valide, inst)["h_room"] >= 1


def test_capacite_insuffisante_detectee(inst, planning_valide):
    examen = int(np.argmax(inst.exam_size))
    planning_valide[examen, 1] = int(np.argmin(inst.room_cap))
    assert full_report(planning_valide, inst)["h_capacity"] >= 1


def test_duree_trop_longue_detectee(inst, planning_valide):
    examen = int(np.argmax(inst.exam_dur))
    planning_valide[examen, 0] = int(np.argmin(inst.ts_len))
    assert full_report(planning_valide, inst)["h_duration"] >= 1


def test_les_deux_verifications_concordent(inst):
    """Le calcul NumPy et la vérification pandas donnent le même verdict."""
    rng = np.random.default_rng(0)
    for _ in range(100):
        ind = random_individual(inst, rng)
        valide = full_report(ind, inst)["hard"] == 0
        assert valide == (verify_hard_constraints(ind, inst)["statut"] == "OK").all()


@pytest.mark.parametrize("seed", [0, 42])
def test_algorithme_genetique_sans_violation(inst, seed):
    res = genetic_algorithm(inst, seed=seed, verbose=False)
    assert full_report(res["best"], inst)["hard"] == 0
    assert res["best_cost"] <= greedy_schedule(inst)["best_cost"]


def test_algorithme_genetique_reproductible(inst):
    a = genetic_algorithm(inst, n_generations=20, seed=1, verbose=False)
    b = genetic_algorithm(inst, n_generations=20, seed=1, verbose=False)
    assert np.array_equal(a["best"], b["best"])
