# Agent instructions

## Branches

- Start every new branch from the latest `main`: run `git fetch origin main` and branch from `origin/main`.
- Never base a new branch on another branch whose pull request hasn't merged yet. Pull requests here are squash-merged, so stacked branches conflict once the earlier one lands.
- If a change depends on work that isn't on `main` yet, ask before branching from anything else.

## Conflicts

- When a branch conflicts with `main` or falls behind it, rebase it: run `git fetch origin main` and `git rebase origin/main`, and resolve conflicts commit by commit. Don't merge `main` into the branch unless a rebase isn't practical, and say why if you do.
- Keep both sides' intent when resolving a conflict, then rerun the tests and the build before pushing.
- Push a rebased branch with `git push --force-with-lease`, never plain `--force`. First fetch the branch and check it has no commits you don't have. If it has someone else's commits, ask before rewriting it.
- Never rebase or force-push `main`.
