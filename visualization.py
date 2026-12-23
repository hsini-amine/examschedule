"""
visualization.py — Affichage textuel et graphique des plannings et des résultats.
"""

import numpy as np
import pandas as pd
import matplotlib

matplotlib.use("Agg")  # rendu sans écran (fichiers PNG)
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, Rectangle
import seaborn as sns

from fitness import PENALTY_NAMES

# --- Charte graphique (palette validée daltonisme, encre sobre) -------------
INK, INK2, GRID, AXIS = "#191919", "#666666", "#e7e7e7", "#c2c2c2"
BLUE, ORANGE, AQUA, YELLOW = "#257de0", "#f47230", "#00b894", "#f2a600"
NEUTRAL = "#b5b5b5"
CRITICAL = "#dc3c3d"
GROUP_COLORS = [BLUE, ORANGE, AQUA, YELLOW, "#ee7fac"]
SEQ_BLUES = ["#ffffff", "#9dc8f7", "#338ced", "#1757ac", "#0e3d7e"]

plt.rcParams.update({
    "font.family": "DejaVu Sans", "font.size": 10,
    "text.color": INK, "axes.labelcolor": INK2, "axes.edgecolor": AXIS,
    "xtick.color": INK2, "ytick.color": INK2, "axes.titleweight": "bold",
    "axes.titlesize": 12, "axes.titlecolor": INK, "axes.spines.top": False,
    "axes.spines.right": False, "axes.grid": False, "grid.color": GRID,
    "figure.dpi": 100, "savefig.dpi": 200, "savefig.bbox": "tight",
})


def _tint(hex_color: str, amount: float = 0.80) -> tuple:
    """Version éclaircie d'une couleur (mélange avec du blanc)."""
    rgb = np.array(matplotlib.colors.to_rgb(hex_color))
    return tuple(rgb + (1 - rgb) * amount)


def short_group(inst, g: int) -> str:
    return inst.groups["nom"].iloc[g].split()[0]       # "L1", "L2", "M1", ...


def short_ts(inst, t: int) -> str:
    d, p = divmod(int(t), inst.n_slots_per_day)
    return f"{inst.days[d][:3]} {inst.slots[p][0]}"


# ---------------------------------------------------------------------------
# Affichage tabulaire
# ---------------------------------------------------------------------------

def display_schedule(ind: np.ndarray, inst, title: str = None, show: bool = True) -> pd.DataFrame:
    """
    Construit (et affiche) le planning sous forme de tableau Pandas trié
    chronologiquement : jour, créneau, horaire, matière, groupe, salle...
    """
    rows = []
    for i in range(inst.n_exams):
        t, r = int(ind[i, 0]), int(ind[i, 1])
        d, p = divmod(t, inst.n_slots_per_day)
        sid, start, end, length = inst.slots[p]
        s = inst.subjects.iloc[i]
        rows.append({
            "t": t, "Jour": inst.days[d], "Créneau": sid, "Horaire": f"{start}-{end}",
            "Code": s["id"], "Matière": s["nom"],
            "Groupe": inst.groups["nom"].iloc[inst.exam_group[i]],
            "Effectif": s["effectif"], "Salle": inst.rooms["nom"].iloc[r],
            "Capacité": inst.room_cap[r], "Durée (min)": s["duree"],
            "Créneau (min)": length, "Difficulté": "★" * int(s["difficulte"]),
        })
    df = pd.DataFrame(rows).sort_values(["t", "Code"]).drop(columns="t").reset_index(drop=True)
    if show:
        if title:
            print(f"\n=== {title} ===")
        with pd.option_context("display.width", 200, "display.max_columns", 20):
            print(df.to_string(index=False))
    return df


def schedule_pivot(ind: np.ndarray, inst) -> pd.DataFrame:
    """Vue « grille » : lignes = créneaux, colonnes = jours, cellule = examens."""
    grid = pd.DataFrame("", index=[s[0] for s in inst.slots], columns=inst.days)
    for i in np.argsort(ind[:, 0], kind="stable"):
        d, p = divmod(int(ind[i, 0]), inst.n_slots_per_day)
        cell = f"{inst.subjects.id[i]} ({inst.rooms['nom'].iloc[ind[i, 1]]})"
        grid.iloc[p, d] = (grid.iloc[p, d] + " | " if grid.iloc[p, d] else "") + cell
    return grid


# ---------------------------------------------------------------------------
# Grille graphique du planning
# ---------------------------------------------------------------------------

def exam_violations(ind: np.ndarray, inst) -> list:
    """Liste des contraintes strictes violées par chaque examen (pour l'annotation)."""
    ts, rooms = ind[:, 0], ind[:, 1]
    out = []
    for i in range(inst.n_exams):
        v = []
        same_t = ts == ts[i]
        if ((inst.exam_group == inst.exam_group[i]) & same_t).sum() > 1:
            v.append("H1")
        if ((rooms == rooms[i]) & same_t).sum() > 1:
            v.append("H2")
        if inst.exam_size[i] > inst.room_cap[rooms[i]]:
            v.append("H3")
        if inst.exam_dur[i] > inst.ts_len[ts[i]]:
            v.append("H4")
        out.append(v)
    return out


def plot_schedule_grid(ind: np.ndarray, inst, title: str, report: dict, path: str):
    """Emploi du temps sous forme de grille jours x créneaux."""
    D, P = inst.n_days, inst.n_slots_per_day
    viol = exam_violations(ind, inst)
    fig, ax = plt.subplots(figsize=(18, 9.2))
    ax.set_xlim(-0.55, D)
    ax.set_ylim(P, -0.32)
    ax.axis("off")

    # En-têtes
    for d in range(D):
        ax.text(d + 0.5, -0.16, inst.days[d], ha="center", va="center", fontsize=12,
                fontweight="bold")
    for p, (sid, start, end, length) in enumerate(inst.slots):
        ax.text(-0.29, p + 0.5, f"{sid}\n{start}–{end}\n({length} min)", ha="center",
                va="center", fontsize=10, color=INK2)
    for d in range(D):
        for p in range(P):
            ax.add_patch(Rectangle((d, p), 1, 1, fill=False, ec=AXIS, lw=0.8))

    # Examens
    max_per_cell = max(4, np.bincount(ind[:, 0], minlength=inst.n_timeslots).max())
    h = 0.94 / max_per_cell
    counter = np.zeros(inst.n_timeslots, dtype=int)
    for i in np.lexsort((inst.exam_group, ind[:, 0])):
        t = int(ind[i, 0])
        d, p = divmod(t, P)
        k = counter[t]
        counter[t] += 1
        g = inst.exam_group[i]
        x0, y0 = d + 0.03, p + 0.03 + k * h
        bad = len(viol[i]) > 0
        ax.add_patch(FancyBboxPatch((x0, y0 + 0.006), 0.94, h - 0.012,
                                    boxstyle="round,pad=0,rounding_size=0.02",
                                    fc=_tint(GROUP_COLORS[g]), ec=CRITICAL if bad else "none",
                                    lw=2.0 if bad else 0))
        ax.add_patch(Rectangle((x0, y0 + 0.006), 0.018, h - 0.012, fc=GROUP_COLORS[g], ec="none"))
        s = inst.subjects.iloc[i]
        badge = ("⚠ " + " ".join(viol[i])) if bad else ""
        maxlen = 29 - int(1.4 * len(badge))
        name = s["nom"] if len(s["nom"]) <= maxlen else s["nom"][:maxlen - 1] + "…"
        ax.text(x0 + 0.035, y0 + h * 0.36, f"{s['id']}  {name}", fontsize=8.6,
                va="center", fontweight="bold", color=INK)
        if bad:
            ax.text(x0 + 0.925, y0 + h * 0.36, badge, fontsize=8.4, ha="right",
                    va="center", color=CRITICAL, fontweight="bold")
        line2 = (f"{short_group(inst, g)} · {s['effectif']} ét. · {s['duree']} min · "
                 f"{inst.rooms['nom'].iloc[ind[i, 1]]} ({inst.room_cap[ind[i, 1]]})")
        ax.text(x0 + 0.035, y0 + h * 0.70, line2, fontsize=7.1, va="center", color=INK2)
        ax.text(x0 + 0.925, y0 + h * 0.70, "★" * int(s["difficulte"]), fontsize=7.4,
                ha="right", va="center", color=INK2)

    # Légende des groupes (une ligne), puis légende des symboles
    for g in range(inst.n_groups):
        ax.add_patch(Rectangle((0.02 + g * 1.25, P + 0.07), 0.06, 0.07, fc=GROUP_COLORS[g],
                               clip_on=False))
        ax.text(0.11 + g * 1.25, P + 0.105, inst.groups["nom"].iloc[g], fontsize=9,
                va="center", color=INK2, clip_on=False)
    ax.text(0.02, P + 0.22, "★ niveau de difficulté (★★★ = difficile)     "
            "⚠ H1..H4 = contrainte stricte violée par cet examen", fontsize=9,
            va="center", color=INK2, clip_on=False)

    sub = (f"Coût F = {report['cost']:.0f}   |   violations strictes H = {report['hard']}   |   "
           f"examens consécutifs C = {report['conflicts']}   |   pénalités souples S = {report['soft']:.0f}")
    fig.suptitle(title, x=0.12, ha="left", fontsize=15, fontweight="bold", y=0.985)
    fig.text(0.12, 0.935, sub, ha="left", fontsize=10.5, color=INK2)
    fig.savefig(path)
    plt.close(fig)


# ---------------------------------------------------------------------------
# Heatmaps de répartition
# ---------------------------------------------------------------------------

def _occupancy(ind, inst):
    G, R, T = inst.n_groups, inst.n_rooms, inst.n_timeslots
    gt = np.zeros((G, T), dtype=int)
    np.add.at(gt, (inst.exam_group, ind[:, 0]), 1)
    rt = np.zeros((R, T), dtype=int)
    np.add.at(rt, (ind[:, 1], ind[:, 0]), 1)
    return gt, rt


def plot_heatmaps(initial, final, inst, path: str):
    """Heatmaps groupes x créneaux et salles x créneaux, avant / après."""
    cols = [short_ts(inst, t) for t in range(inst.n_timeslots)]
    gnames = [inst.groups["nom"].iloc[g] for g in range(inst.n_groups)]
    rnames = [f"{n} ({c})" for n, c in zip(inst.rooms["nom"], inst.rooms["capacite"])]
    cmap = matplotlib.colors.ListedColormap(SEQ_BLUES)
    norm = matplotlib.colors.BoundaryNorm([-0.5, 0.5, 1.5, 2.5, 3.5, 4.5], cmap.N)

    fig, axes = plt.subplots(2, 2, figsize=(17, 7.6),
                             gridspec_kw={"height_ratios": [inst.n_groups, inst.n_rooms]})
    for c, (ind, label) in enumerate([(initial, "Planning initial (aléatoire)"),
                                      (final, "Planning optimisé (AG)")]):
        gt, rt = _occupancy(ind, inst)
        for r, (mat, names, what) in enumerate([(gt, gnames, "groupes"), (rt, rnames, "salles")]):
            ax = axes[r, c]
            sns.heatmap(pd.DataFrame(mat, index=names, columns=cols), ax=ax, cmap=cmap,
                        norm=norm, cbar=False, linewidths=1.5, linecolor="white",
                        annot=np.where(mat > 0, mat.astype(str), ""), fmt="",
                        annot_kws={"fontsize": 9, "fontweight": "bold"})
            for (y, x), v in np.ndenumerate(mat):
                if v >= 2:   # conflit : contour rouge
                    ax.add_patch(Rectangle((x + 0.04, y + 0.04), 0.92, 0.92, fill=False,
                                           ec=CRITICAL, lw=2))
            ax.set_title(f"{label} — {what} × créneaux", loc="left", fontsize=11)
            ax.tick_params(length=0, labelsize=8.5)
            ax.set_xticklabels(cols if r == 1 else [], rotation=90)
            for d in range(1, inst.n_days):
                ax.axvline(d * inst.n_slots_per_day, color=INK2, lw=1)
    fig.suptitle("Répartition des examens  (nombre d'examens par case ; contour rouge = conflit ≥ 2)",
                 x=0.01, ha="left", fontsize=14, fontweight="bold")
    fig.tight_layout()
    fig.savefig(path)
    plt.close(fig)


# ---------------------------------------------------------------------------
# Courbes de convergence
# ---------------------------------------------------------------------------

def plot_convergence(history: dict, multi_histories: list, path: str):
    """Évolution du coût (meilleur et moyen) au fil des générations."""
    fig, axes = plt.subplots(1, 2, figsize=(15, 5.2))

    ax = axes[0]
    gens = np.arange(len(history["best"]))
    ax.plot(gens, history["mean"], color=NEUTRAL, lw=2, label="Coût moyen de la population")
    ax.plot(gens, history["best"], color=BLUE, lw=2, label="Meilleur coût")
    hard0 = np.flatnonzero(history["best_hard"] == 0)
    if len(hard0):
        g0 = hard0[0]
        ax.axvline(g0, color=INK2, lw=1, ls="--")
        ax.text(g0 + 2, 2.5, f" gén. {g0} : plus aucune\n violation stricte (H = 0)",
                color=INK2, fontsize=9, va="center")
    ax.set_yscale("symlog", linthresh=10)
    ax.set_xlabel("Génération")
    ax.set_ylim(0, history["mean"].max() * 1.5)
    ax.set_ylabel("Coût F (échelle log, 0 inclus)")
    ax.set_title("Exécution de référence", loc="left")
    ax.grid(axis="y", lw=0.6)
    ax.legend(frameon=False, loc="upper right")
    ax.annotate(f"coût final = {history['best'][-1]:.0f}", xy=(gens[-1], history["best"][-1]),
                xytext=(-10, 18), textcoords="offset points", ha="right", color=INK, fontsize=9)

    ax = axes[1]
    for k, h in enumerate(multi_histories):
        ax.plot(h["best"], color=BLUE, lw=1.4, alpha=0.55, label="Meilleur coût (1 exécution)" if k == 0 else None)
    ax.set_yscale("symlog", linthresh=10)
    ax.set_xlabel("Génération")
    ax.set_ylim(0, max(h["best"].max() for h in multi_histories) * 1.5)
    n_opt = sum(h["best"][-1] == 0 for h in multi_histories)
    ax.text(0.98, 0.5, f"{n_opt}/{len(multi_histories)} exécutions atteignent F = 0\n(optimum prouvé)",
            transform=ax.transAxes, ha="right", color=INK, fontsize=9.5)
    ax.set_ylabel("Meilleur coût F (échelle log, 0 inclus)")
    ax.set_title(f"Robustesse : {len(multi_histories)} exécutions (graines différentes)", loc="left")
    ax.grid(axis="y", lw=0.6)
    ax.legend(frameon=False, loc="upper right")

    fig.suptitle("Convergence de l'algorithme génétique", x=0.01, ha="left", fontsize=14,
                 fontweight="bold")
    fig.tight_layout()
    fig.savefig(path)
    plt.close(fig)


# ---------------------------------------------------------------------------
# Comparaison des pénalités et des méthodes
# ---------------------------------------------------------------------------

def plot_penalties(rep_before: dict, rep_after: dict, path: str):
    """Barres horizontales : chaque type de pénalité avant / après optimisation."""
    keys = list(PENALTY_NAMES)
    labels = [PENALTY_NAMES[k] for k in keys]
    before = [rep_before[k] for k in keys]
    after = [rep_after[k] for k in keys]
    y = np.arange(len(keys))
    hgt = 0.38

    fig, ax = plt.subplots(figsize=(11, 6))
    b1 = ax.barh(y - hgt / 2 - 0.01, before, height=hgt, color=NEUTRAL, label="Avant (planning initial)")
    b2 = ax.barh(y + hgt / 2 + 0.01, after, height=hgt, color=BLUE, label="Après (AG)")
    for bars in (b1, b2):
        for bar in bars:
            w = bar.get_width()
            ax.text(w + 0.25, bar.get_y() + bar.get_height() / 2, f"{w:g}", va="center",
                    fontsize=9, color=INK)
    ax.set_yticks(y, labels)
    ax.invert_yaxis()
    ax.axhline(3.5, color=AXIS, lw=1, ls=":")
    ax.text(ax.get_xlim()[1], 3.45, "strictes ↑   souples ↓", ha="right", va="bottom",
            fontsize=8.5, color=INK2)
    ax.set_xlabel("Nombre de violations / unités de pénalité")
    ax.grid(axis="x", lw=0.6)
    ax.set_axisbelow(True)
    ax.legend(frameon=False, loc="upper right")
    ax.set_title(f"Pénalités avant / après optimisation   (coût F : {rep_before['cost']:.0f} → "
                 f"{rep_after['cost']:.0f})", loc="left", fontsize=13)
    fig.tight_layout()
    fig.savefig(path)
    plt.close(fig)


def plot_methods(summary: pd.DataFrame, runs: pd.DataFrame, path: str):
    """Comparaison des méthodes : coût final et dispersion sur plusieurs exécutions."""
    fig, axes = plt.subplots(1, 2, figsize=(15, 5.4), gridspec_kw={"width_ratios": [1.25, 1]})

    ax = axes[0]
    colors = [BLUE if "génétique" in m else NEUTRAL for m in summary["Méthode"]]
    bars = ax.bar(summary["Méthode"], summary["Coût F"], color=colors, width=0.6)
    for bar, (_, row) in zip(bars, summary.iterrows()):
        ax.text(bar.get_x() + bar.get_width() / 2, bar.get_height() + 120,
                f"F = {row['Coût F']:.0f}\nH = {row['Violations strictes']}",
                ha="center", va="bottom", fontsize=9, color=INK)
    ax.set_ylabel("Coût F (plus bas = meilleur)")
    ax.set_ylim(0, summary["Coût F"].max() * 1.22)
    ax.tick_params(axis="x", labelsize=9)
    ax.grid(axis="y", lw=0.6)
    ax.set_axisbelow(True)
    ax.set_title("Coût du meilleur planning (exécution de référence)", loc="left")

    ax = axes[1]
    order = ["Recherche aléatoire", "Algorithme génétique"]
    sns.stripplot(data=runs, x="Méthode", y="Coût F", order=order, ax=ax, size=8,
                  palette=[NEUTRAL, BLUE], hue="Méthode", hue_order=order, legend=False, jitter=0.18,
                  edgecolor="white", linewidth=1)
    for k, m in enumerate(order):
        med = runs.loc[runs["Méthode"] == m, "Coût F"].median()
        ax.hlines(med, k - 0.3, k + 0.3, color=INK, lw=2)
        ax.text(k + 0.33, med, f"médiane {med:.0f}", va="center", fontsize=9, color=INK)
    ax.set_yscale("symlog", linthresh=10)
    ax.set_ylim(-1.5, runs["Coût F"].max() * 2)
    ax.set_xlabel("")
    ax.set_ylabel("Coût F final (échelle log, 0 inclus)")
    ax.grid(axis="y", lw=0.6)
    ax.set_axisbelow(True)
    ax.set_title(f"{runs['Graine'].nunique()} exécutions, même budget d'évaluations", loc="left")

    fig.suptitle("Comparaison des méthodes", x=0.01, ha="left", fontsize=14, fontweight="bold")
    fig.tight_layout()
    fig.savefig(path)
    plt.close(fig)
