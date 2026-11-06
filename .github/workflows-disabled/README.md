# Archived GitHub Actions

The owner requested no GitHub Actions and no paid infrastructure. These seven
workflow files are preserved for reference outside `.github/workflows`, so
GitHub does not discover them as workflows on this revision. Do not move them
back or enable a runner without a new owner request.

Existing tests remain available locally. See
[local release checks](../../docs/LOCAL_RELEASE_CHECKS.md). Archived workflows
do not count as passing CI, and their old path filters are historical examples.

This source change does not disable Actions on other branches or remove past
runs. For an immediate repository-wide stop, the repository owner can select
Settings > Actions > General > Actions permissions > Disable actions, then Save.
The old default-branch schedule otherwise remains until that branch also removes
its workflow. No billing change, website deployment or Render change is needed
to disable Actions in repository settings.
