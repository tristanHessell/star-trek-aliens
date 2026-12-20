# Agent instructions

## Branches

- Start every new branch from the latest `main`: run `git fetch origin main` and branch from `origin/main`.
- Never base a new branch on another branch whose pull request hasn't merged yet. Pull requests here are squash-merged, so stacked branches conflict once the earlier one lands.
- If a change depends on work that isn't on `main` yet, ask before branching from anything else.
