"""Figures 2 and 3 of the manuscript. Numbers are those of Tables 7 and 8
(tools/experiment/results/results.json, commit e43a097). Run: python3 make_figs.py"""
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

plt.rcParams.update({"font.family": "serif", "font.size": 9, "axes.spines.top": False,
                     "axes.spines.right": False, "axes.edgecolor": "#666666",
                     "xtick.color": "#444444", "ytick.color": "#444444",
                     "axes.grid": True, "grid.color": "#e6e6e6", "grid.linewidth": 0.6,
                     "pdf.fonttype": 42})
C = {"P2": "#257de0", "B2": "#f47230", "P1": "#00b894", "P1d": "#f2a600"}
M = {"P2": "o", "B2": "s", "P1": "^", "P1d": "D"}
TEXT = "#222222"

# ---- Figure 2: accuracy and answer precision by outage day (Table 7) ----
days = [7, 14, 30]
acc = {"P1": [42.8, 44.0, 44.2], "P2": [44.0, 44.2, 44.3], "P1d": [50.8, 51.8, 52.0], "B2": [2.0, 4.2, 6.5]}
prec = {"P1": [92.8, 92.0, 92.0], "P2": [92.0, 92.0, 92.0], "P1d": [50.8, 51.8, 52.0], "B2": [19.4, 23.4, 27.3]}
const = {"UB": 77.3, "P2L": 61.2, "B3": 58.2, "B1": 46.8}
fig, axes = plt.subplots(1, 2, figsize=(7.0, 2.8), sharey=True)
for ax, data, title in [(axes[0], acc, "(a) Accuracy"), (axes[1], prec, "(b) Answer precision")]:
    for v, name in zip(const.values(), const.keys()):
        if title.startswith("(a)") or name == "UB":
            ax.axhline(v, color="#9a9a9a", lw=0.9, ls=(0, (3, 2)), zorder=1)
            off = {"P2L": 1.8, "B3": -1.8}.get(name, 0)
            ax.text(30.6, v + off, name, va="center", fontsize=7, color="#555555")
    for k in ["P2", "P1", "P1d", "B2"]:
        ys = data[k]
        ax.plot(days, ys, color=C[k], lw=2 if k != "P1" else 1.4, ls="-" if k != "P1" else (0, (2, 1.5)), marker=M[k], ms=5, zorder=3, label=k + (" (overlaps P2)" if k == "P1" else ""),
                markeredgecolor="white", markeredgewidth=0.8)
    ax.set_xticks(days); ax.set_xlim(5, 33); ax.set_ylim(0, 100)
    ax.set_xlabel("Outage day"); ax.set_title(title, fontsize=9, color=TEXT, loc="left")
axes[0].set_ylabel("%")
axes[1].legend(ncol=4, frameon=False, fontsize=7.5, loc="lower center", bbox_to_anchor=(-0.05, -0.40))
fig.text(0.5, -0.07, "Dashed: conditions that do not depend on the outage day (B1, B3, P2L, UB).",
         ha="center", fontsize=7, color="#555555")
fig.savefig("fig2_days.pdf", bbox_inches="tight"); fig.savefig("fig2_days.png", dpi=200, bbox_inches="tight")

# ---- Figure 3: answer rate vs answer precision over tau_hit (Table 8) ----
tau = [0.80, 0.84, 0.88, 0.92, 0.96]
rate = {"P2": [63.7, 58.2, 52.3, 49.0, 47.7], "B2": [58.5, 46.3, 37.2, 26.3, 10.3]}
pr = {"P2": [80.6, 86.0, 91.4, 91.8, 92.7], "B2": [24.5, 26.3, 26.9, 28.5, 30.6]}
fig, ax = plt.subplots(figsize=(3.6, 2.9))
for k in ["P2", "B2"]:
    ax.plot(rate[k], pr[k], color=C[k], lw=2, marker=M[k], ms=5, markeredgecolor="white",
            markeredgewidth=0.8, label="P2 spec. cache" if k == "P2" else "B2 answer cache")
    for i in (0, 4):
        ax.annotate(f"τ={tau[i]:.2f}", (rate[k][i], pr[k][i]), textcoords="offset points",
                    xytext=(4, 6 if k == "P2" else -11), fontsize=7, color="#444444")
ax.set_xlim(0, 75); ax.set_ylim(0, 100)
ax.set_xlabel("Answer rate (%)"); ax.set_ylabel("Answer precision (%)")
ax.legend(frameon=False, fontsize=7.5, loc="center right")
fig.savefig("fig3_tau.pdf", bbox_inches="tight"); fig.savefig("fig3_tau.png", dpi=200, bbox_inches="tight")
