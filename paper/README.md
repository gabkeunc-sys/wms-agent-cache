# Manuscript (Cluster Computing, Springer Nature)

English manuscript of "Offline-Resilient Natural Language Querying for Warehouse Management Systems:
A Stale-While-Revalidate Query-Specification Cache for Cloud LLMs", translated from the Korean draft v0.1.

- `main.tex` – manuscript (Springer Nature LaTeX template, `sn-jnl` class, `sn-basic` reference style)
- `references.bib` – bibliography (draft; verify entries and add DOIs before submission)

## Build

Put `sn-jnl.cls` and `sn-basic.bst` from the Springer Nature LaTeX template
(https://www.springernature.com/gp/authors/campaigns/latex-author-support) in this folder, then:

    pdflatex main && bibtex main && pdflatex main && pdflatex main

## Open items

- Figures 1, 2 and 4 are placeholders.
- Affiliation and e-mail are `TBD`.
- All numbers come from `tools/experiment/results/` (commit e43a097).
