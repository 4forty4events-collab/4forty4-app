# Execution log, 29 December 2026

Starting point: branch `feature/experience-intelligence`, `343b996`, two commits ahead of the remote, purday.app on RC3 (`77ff78c8`).

- Backup of production taken outside the repository and restored in a throwaway database: 93 tables, 31,696 rows, 5 accounts. All three migrations applied, undone and applied again there; every row and right came back.
- Applied to production, one at a time, each checked: `20261229090000`, `20261229100000`, `20261229110000`. Counts, call settings and switches unchanged.
- Functions deployed: `chat-photo` (new; now also refuses an upload while the keys can't open the private bucket), `import-places` (asks for and stores no photo). Deployed code compared with the repository: identical.
- Preview: https://preview-experience.purday.pages.dev (`20b922d5`, commit `0523487`). purday.app checked before and after: same files.
