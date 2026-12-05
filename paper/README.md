# Manuscript (Cluster Computing, Springer Nature)

"Offline-Resilient Natural Language Querying for Warehouse Management Systems:
A Stale-While-Revalidate Query-Specification Cache for Cloud LLMs" — Gabkeun Choi (Independent Researcher).

| File | Content |
|---|---|
| `main.tex`, `references.bib` | Manuscript (Springer Nature `sn-jnl` class, `sn-basic` style) |
| `sn-jnl.cls`, `sn-basic.bst` | Springer Nature LaTeX template files |
| `figures/` | Fig. 1 (`fig1_flow.tex`, TikZ), Figs. 2–3 (`make_figs.py`, numbers from Tables 8–9) |
| `cover_letter.tex` | Cover letter |
| `submission/` | Built files: `main.pdf`, `cover_letter.pdf`, `source.zip` (upload to Editorial Manager) |

## Build

    pdflatex main && bibtex main && pdflatex main && pdflatex main
    cd figures && python3 make_figs.py && pdflatex fig1_flow

All numbers come from `tools/experiment/results/` (commit e43a097). Table 7 (results without
rule-layer errors) is computed from `results/rows_D30.json` and `tools/testsets/*.json` (`rule_wrong`).
