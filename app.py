"""
app.py — Serveur de l'interface web « ExamSchedule AI ».

Ce fichier ne contient AUCUNE logique d'optimisation : il appelle les modules
existants (data, fitness, genetic, baselines, visualization) exactement comme
main.py, et expose leurs résultats à l'interface web (dossier ./webapp/).

Lancement :
    python app.py            -> ouvre http://127.0.0.1:8050 dans le navigateur
    python app.py --port 9000 --no-browser

Aucune dépendance supplémentaire : serveur HTTP de la bibliothèque standard.
"""

import argparse
import csv
import io
import json
import os
import sys
import threading
import time
import traceback
import webbrowser
from datetime import datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

import numpy as np
import pandas as pd

import data as data_mod
import genetic as genetic_mod
from data import (Instance, DAYS, SLOTS, W_HARD, W_CONFLICT, W_SOFT, DIFFICULT_LEVEL,
                  MAX_DIFFICULT_PER_DAY, MAX_GAP)
from fitness import full_report, verify_hard_constraints, count_soft_checks, PENALTY_NAMES
from genetic import genetic_algorithm, random_individual
from baselines import greedy_schedule, random_search
from visualization import display_schedule, exam_violations

ROOT = os.path.dirname(os.path.abspath(__file__))
WEB_DIR = os.path.join(ROOT, "webapp")
STORE_DIR = os.path.join(ROOT, "webapp_data")
DATASET_FILE = os.path.join(STORE_DIR, "dataset.json")
RESULT_FILE = os.path.join(STORE_DIR, "dernier_resultat.json")
ACTIVITY_FILE = os.path.join(STORE_DIR, "activite.json")
SETTINGS_FILE = os.path.join(STORE_DIR, "parametres.json")

# Mêmes paramètres par défaut que main.py
DEFAULT_GA = dict(pop_size=100, n_generations=500, crossover_rate=0.9, mutation_rate=0.1,
                  tournament_k=3, elite_size=2, patience=200)
DEFAULT_SETTINGS = {
    "admin_name": "Administrateur",
    "admin_role": "Service de la scolarité",
    "university": "Faculté des Sciences",
    "ga": dict(DEFAULT_GA, seed=42, runs=5),
}

CONSTRAINT_INFO = {
    "H1": ("Conflit étudiants", "Un groupe ne passe jamais deux examens sur le même créneau.", "strict"),
    "H2": ("Conflit de salle", "Une salle n'accueille qu'un seul examen par créneau.", "strict"),
    "H3": ("Capacité des salles", "L'effectif d'un examen ne dépasse pas la capacité de sa salle.", "strict"),
    "H4": ("Durée des créneaux", "La durée d'un examen tient dans la durée du créneau attribué.", "strict"),
    "S1": ("Examens consécutifs", "Un groupe n'enchaîne pas deux examens sur des créneaux adjacents d'une même journée.", "souple"),
    "S2": ("Équilibre journalier", "Le nombre d'examens par jour reste proche de la moyenne.", "souple"),
    "S3": ("Examens difficiles", f"Au plus {MAX_DIFFICULT_PER_DAY} examen difficile par jour et par groupe.", "souple"),
    "S4": ("Attente entre examens", f"L'écart entre deux examens d'un groupe ne dépasse pas {MAX_GAP} créneaux.", "souple"),
}

_lock = threading.Lock()
JOB = {"state": "idle"}   # état de la génération en cours


# ---------------------------------------------------------------------------
# Persistance (fichiers JSON dans ./webapp_data/)
# ---------------------------------------------------------------------------

def _read_json(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def _write_json(path, obj):
    os.makedirs(STORE_DIR, exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=2, default=_np_default)
    os.replace(tmp, path)


def _np_default(o):
    if isinstance(o, np.integer):
        return int(o)
    if isinstance(o, np.floating):
        return float(o)
    if isinstance(o, np.ndarray):
        return o.tolist()
    if isinstance(o, np.bool_):
        return bool(o)
    raise TypeError(type(o))


def default_dataset():
    return {
        "subjects": data_mod.SUBJECTS.to_dict("records"),
        "groups": data_mod.GROUPS.to_dict("records"),
        "rooms": data_mod.ROOMS.to_dict("records"),
    }


def load_dataset():
    ds = _read_json(DATASET_FILE, None)
    return ds if ds else default_dataset()


def load_settings():
    s = _read_json(SETTINGS_FILE, {})
    out = json.loads(json.dumps(DEFAULT_SETTINGS))
    out.update({k: v for k, v in s.items() if k != "ga"})
    out["ga"].update(s.get("ga", {}))
    return out


def log_activity(kind, text):
    items = _read_json(ACTIVITY_FILE, [])
    items.insert(0, {"kind": kind, "text": text, "at": datetime.now().isoformat(timespec="seconds")})
    _write_json(ACTIVITY_FILE, items[:50])


def build_instance_from(ds) -> Instance:
    """Construit l'instance avec la classe Instance d'origine (data.py)."""
    subjects = pd.DataFrame(ds["subjects"], columns=["id", "nom", "groupe", "effectif", "duree", "difficulte"])
    groups = pd.DataFrame(ds["groups"], columns=["id", "nom", "effectif"])
    rooms = pd.DataFrame(ds["rooms"], columns=["id", "nom", "capacite"])
    for col in ("effectif", "duree", "difficulte"):
        subjects[col] = subjects[col].astype(int)
    groups["effectif"] = groups["effectif"].astype(int)
    rooms["capacite"] = rooms["capacite"].astype(int)
    inst = Instance(subjects, groups, rooms, DAYS, SLOTS)
    inst.check_feasibility()
    return inst


def validate_dataset(ds):
    """Contrôles de cohérence avant enregistrement (messages compréhensibles)."""
    errors = []
    gids = [g["id"] for g in ds["groups"]]
    for kind, items in (("matière", ds["subjects"]), ("groupe", ds["groups"]), ("salle", ds["rooms"])):
        ids = [x["id"] for x in items]
        dup = {i for i in ids if ids.count(i) > 1}
        if dup:
            errors.append(f"Identifiant de {kind} en double : {', '.join(sorted(dup))}.")
    if not ds["subjects"]:
        errors.append("Il faut au moins une matière.")
    if not ds["rooms"]:
        errors.append("Il faut au moins une salle.")
    for s in ds["subjects"]:
        if s["groupe"] not in gids:
            errors.append(f"La matière {s['id']} est rattachée à un groupe inexistant ({s['groupe']}).")
    if errors:
        return errors
    try:
        build_instance_from(ds)
    except ValueError as e:
        msg = str(e)
        sid = msg.split()[1] if "Examen" in msg else ""
        errors.append(f"La matière {sid} ne peut être placée nulle part : aucune salle assez grande "
                      f"ou aucun créneau assez long (max {max(s[3] for s in SLOTS)} min).")
    return errors


# ---------------------------------------------------------------------------
# Mise en forme des résultats pour l'interface
# ---------------------------------------------------------------------------

def schedule_rows(ind, inst):
    viol = exam_violations(ind, inst)
    rows = []
    for i in range(inst.n_exams):
        t, r = int(ind[i, 0]), int(ind[i, 1])
        d, p = divmod(t, inst.n_slots_per_day)
        sid, start, end, length = inst.slots[p]
        s = inst.subjects.iloc[i]
        rows.append({
            "t": t, "day": d, "dayName": inst.days[d], "slot": p, "slotId": sid,
            "start": start, "end": end, "slotLen": int(length),
            "code": s["id"], "subject": s["nom"],
            "groupId": inst.groups["id"].iloc[inst.exam_group[i]],
            "group": inst.groups["nom"].iloc[inst.exam_group[i]],
            "size": int(s["effectif"]), "duration": int(s["duree"]), "difficulty": int(s["difficulte"]),
            "roomId": inst.rooms["id"].iloc[r], "room": inst.rooms["nom"].iloc[r],
            "capacity": int(inst.room_cap[r]), "violations": viol[i],
        })
    rows.sort(key=lambda x: (x["t"], x["code"]))
    return rows


def checks_rows(ind, inst):
    hard = verify_hard_constraints(ind, inst)
    soft = count_soft_checks(ind, inst)
    rep = full_report(ind, inst)
    keys = ["h_student", "h_room", "h_capacity", "h_duration",
            "s_consecutive", "s_balance", "s_difficult", "s_gap"]
    out = []
    for k, row in zip(keys, list(hard.to_dict("records")) + list(soft.to_dict("records"))):
        code = row["contrainte"].split()[0]
        name, desc, typ = CONSTRAINT_INFO[code]
        out.append({"code": code, "name": name, "description": desc, "type": typ,
                    "label": row["contrainte"], "checks": int(row["verifications"]),
                    "ok": int(row["respectees"]), "penalty": float(rep[k]),
                    "status": row["statut"]})
    return out


def run_job(params):
    """Exécute la même expérience que main.py, dans un thread séparé."""
    ds = load_dataset()
    inst = build_instance_from(ds)
    ga_params = {k: params[k] for k in DEFAULT_GA}
    seed, n_runs = int(params["seed"]), int(params["runs"])
    total_gens = ga_params["n_generations"] + 1

    # Suivi de progression NON intrusif : full_report est appelé une fois par
    # génération dans genetic_algorithm ; on compte simplement ces appels.
    original_full_report = genetic_mod.full_report
    counter = {"n": 0}

    def counting_full_report(ind, inst_):
        counter["n"] += 1
        JOB["generation"] = counter["n"] - 1
        JOB["progress_run"] = min(counter["n"] / total_gens, 1.0)
        return original_full_report(ind, inst_)

    genetic_mod.full_report = counting_full_report
    try:
        JOB.update(stage="Algorithme génétique", stage_index=0)
        ga = genetic_algorithm(inst, seed=seed, verbose=False, **ga_params)
        initial, best = ga["initial_best"], ga["best"]
        rep_init, rep_best = full_report(initial, inst), full_report(best, inst)

        JOB.update(stage="Méthodes de référence", stage_index=1, progress_run=0)
        rng = np.random.default_rng(seed)
        rand1 = random_individual(inst, rng)
        rs = random_search(inst, ga["evaluations"], seed=seed)
        try:
            gr = greedy_schedule(inst)
        except RuntimeError as e:
            gr = None
            greedy_error = str(e)
        JOB["progress_run"] = 1

        methods = [("Planning aléatoire", "1 tirage", rand1, 0.0),
                   ("Recherche aléatoire", "même budget", rs["best"], rs["time"]),
                   ("Glouton", "plus gros effectif d'abord", gr["best"] if gr else None, gr["time"] if gr else 0),
                   ("Algorithme génétique", "méthode proposée", best, ga["time"])]
        summary = []
        for name, sub, ind, t in methods:
            if ind is None:
                summary.append({"method": name, "subtitle": sub, "error": greedy_error})
                continue
            r = full_report(ind, inst)
            summary.append({"method": name, "subtitle": sub, "cost": r["cost"], "hard": r["hard"],
                            "conflicts": r["conflicts"], "soft": r["soft"], "time": round(t, 3)})

        runs, histories = [], []
        for s in range(n_runs):
            JOB.update(stage=f"Robustesse : exécution {s + 1}/{n_runs}", stage_index=2,
                       progress_run=0, run=s + 1)
            counter["n"] = 0
            g = genetic_algorithm(inst, seed=s, verbose=False, **ga_params)
            r = random_search(inst, g["evaluations"], seed=1000 + s)
            rg, rr = full_report(g["best"], inst), full_report(r["best"], inst)
            histories.append(g["history"]["best"].tolist())
            runs.append({"seed": s, "ga_cost": rg["cost"], "ga_hard": rg["hard"],
                         "generations": g["generations"], "evaluations": g["evaluations"],
                         "ga_time": g["time"], "rs_cost": rr["cost"], "rs_hard": rr["hard"],
                         "rs_time": r["time"]})
    finally:
        genetic_mod.full_report = original_full_report

    hist = {k: v.tolist() for k, v in ga["history"].items()}
    result = {
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "params": dict(ga_params, seed=seed, runs=n_runs),
        "weights": {"hard": W_HARD, "conflict": W_CONFLICT, "soft": W_SOFT},
        "dataset_size": {"subjects": inst.n_exams, "groups": inst.n_groups, "rooms": inst.n_rooms,
                         "timeslots": inst.n_timeslots},
        "days": DAYS, "slots": [{"id": s[0], "start": s[1], "end": s[2], "len": s[3]} for s in SLOTS],
        "groups": ds["groups"], "rooms": ds["rooms"],
        "ga": {"generations": ga["generations"], "evaluations": ga["evaluations"], "time": ga["time"],
               "first_gen_hard0": int(np.argmax(ga["history"]["best_hard"] == 0))
               if (ga["history"]["best_hard"] == 0).any() else None},
        "history": hist,
        "dataset": ds,
        "initial": {"report": rep_init, "schedule": schedule_rows(initial, inst),
                    "checks": checks_rows(initial, inst)},
        "final": {"report": rep_best, "schedule": schedule_rows(best, inst),
                  "checks": checks_rows(best, inst)},
        "greedy": {"report": full_report(gr["best"], inst), "schedule": schedule_rows(gr["best"], inst),
                   "checks": checks_rows(gr["best"], inst)} if gr else None,
        "methods": summary,
        "robustness": {"runs": runs, "histories": histories},
        "penalty_names": PENALTY_NAMES,
    }
    return result


def job_thread(params):
    try:
        result = run_job(params)
        _write_json(RESULT_FILE, result)
        rep = result["final"]["report"]
        log_activity("success", f"Planning généré — coût F = {rep['cost']:.0f}, "
                                f"{rep['hard']} violation(s) stricte(s), en {result['ga']['time']:.1f} s")
        JOB.update(state="done", finished_at=time.time())
    except Exception as e:  # message lisible côté interface
        traceback.print_exc()
        JOB.update(state="error", error=str(e))
        log_activity("error", f"Échec de la génération : {e}")


# ---------------------------------------------------------------------------
# Serveur HTTP
# ---------------------------------------------------------------------------

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=WEB_DIR, **kw)

    def log_message(self, fmt, *args):  # console plus lisible
        if "/api/job" not in (args[0] if args else ""):
            sys.stderr.write("  %s\n" % (fmt % args))

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _json(self, obj, status=200):
        body = json.dumps(obj, ensure_ascii=False, default=_np_default).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _body(self):
        n = int(self.headers.get("Content-Length") or 0)
        return json.loads(self.rfile.read(n).decode("utf-8") or "{}")

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/api/state":
            return self._json({
                "dataset": load_dataset(), "settings": load_settings(),
                "result": _read_json(RESULT_FILE, None), "activity": _read_json(ACTIVITY_FILE, []),
                "job": dict(JOB), "days": DAYS,
                "slots": [{"id": s[0], "start": s[1], "end": s[2], "len": s[3]} for s in SLOTS],
                "constraints": {k: {"name": v[0], "description": v[1], "type": v[2]}
                                for k, v in CONSTRAINT_INFO.items()},
                "weights": {"hard": W_HARD, "conflict": W_CONFLICT, "soft": W_SOFT},
                "difficult_level": DIFFICULT_LEVEL,
            })
        if path == "/api/job":
            return self._json(dict(JOB))
        if path == "/api/export.csv":
            res = _read_json(RESULT_FILE, None)
            if not res:
                return self._json({"error": "Aucun planning généré."}, 404)
            buf = io.StringIO()
            w = csv.writer(buf, delimiter=";")
            w.writerow(["Jour", "Créneau", "Horaire", "Code", "Matière", "Groupe", "Effectif",
                        "Salle", "Capacité", "Durée (min)", "Difficulté"])
            for r in res["final"]["schedule"]:
                w.writerow([r["dayName"], r["slotId"], f"{r['start']}-{r['end']}", r["code"], r["subject"],
                            r["group"], r["size"], r["room"], r["capacity"], r["duration"],
                            "★" * r["difficulty"]])
            body = ("﻿" + buf.getvalue()).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/csv; charset=utf-8")
            self.send_header("Content-Disposition", 'attachment; filename="planning_examens.csv"')
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if path == "/":
            self.path = "/index.html"
        return super().do_GET()

    def do_POST(self):
        path = urlparse(self.path).path
        try:
            payload = self._body()
        except ValueError:
            return self._json({"error": "Requête invalide."}, 400)

        if path == "/api/dataset":
            ds = {k: payload.get(k, []) for k in ("subjects", "groups", "rooms")}
            errors = validate_dataset(ds)
            if errors:
                return self._json({"errors": errors}, 422)
            _write_json(DATASET_FILE, ds)
            if payload.get("message"):
                log_activity("data", payload["message"])
            return self._json({"ok": True, "dataset": ds})

        if path == "/api/dataset/reset":
            if os.path.exists(DATASET_FILE):
                os.remove(DATASET_FILE)
            log_activity("data", "Jeu de données réinitialisé (valeurs d'origine de data.py)")
            return self._json({"ok": True, "dataset": default_dataset()})

        if path == "/api/settings":
            s = load_settings()
            s.update({k: v for k, v in payload.items() if k in ("admin_name", "admin_role", "university")})
            if "ga" in payload:
                s["ga"].update(payload["ga"])
            _write_json(SETTINGS_FILE, s)
            return self._json({"ok": True, "settings": s})

        if path == "/api/activity/clear":
            _write_json(ACTIVITY_FILE, [])
            return self._json({"ok": True})

        if path == "/api/generate":
            with _lock:
                if JOB.get("state") == "running":
                    return self._json({"error": "Une génération est déjà en cours."}, 409)
                try:
                    params = dict(DEFAULT_GA, seed=42, runs=5)
                    for k in params:
                        if k in payload:
                            params[k] = float(payload[k]) if k in ("crossover_rate", "mutation_rate") else int(payload[k])
                except (TypeError, ValueError):
                    return self._json({"error": "Paramètres invalides."}, 400)
                errs = []
                if not 10 <= params["pop_size"] <= 2000: errs.append("La taille de population doit être entre 10 et 2000.")
                if not 1 <= params["n_generations"] <= 5000: errs.append("Le nombre de générations doit être entre 1 et 5000.")
                if not 0 <= params["crossover_rate"] <= 1: errs.append("Le taux de croisement doit être entre 0 et 1.")
                if not 0 <= params["mutation_rate"] <= 1: errs.append("Le taux de mutation doit être entre 0 et 1.")
                if not 2 <= params["tournament_k"] <= params["pop_size"]: errs.append("La taille du tournoi doit être entre 2 et la taille de population.")
                if not 0 <= params["elite_size"] < params["pop_size"]: errs.append("L'élitisme doit être inférieur à la taille de population.")
                if not 1 <= params["patience"]: errs.append("La patience doit être au moins 1.")
                if not 0 <= params["runs"] <= 30: errs.append("Le nombre d'exécutions de robustesse doit être entre 0 et 30.")
                if errs:
                    return self._json({"errors": errs}, 422)
                JOB.clear()
                JOB.update(state="running", started_at=time.time(), params=params, stage="Préparation",
                           stage_index=0, progress_run=0, generation=0, run=0)
                threading.Thread(target=job_thread, args=(params,), daemon=True).start()
            log_activity("run", f"Génération lancée (population {params['pop_size']}, "
                                f"{params['n_generations']} générations max, graine {params['seed']})")
            return self._json({"ok": True})

        return self._json({"error": "Route inconnue."}, 404)


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description="Interface web ExamSchedule AI")
    parser.add_argument("--port", type=int, default=8050)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    os.makedirs(STORE_DIR, exist_ok=True)
    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    url = f"http://127.0.0.1:{args.port}"
    print(f"\n  ExamSchedule AI est prêt : {url}\n  (Ctrl+C pour arrêter)\n")
    if not args.no_browser:
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n  Arrêt du serveur.")


if __name__ == "__main__":
    main()
