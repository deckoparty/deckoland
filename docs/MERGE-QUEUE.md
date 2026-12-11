# Main merge queue

CI checks `github.sha` for both pull requests and GitHub's proposed merge groups.
The same required GitHub Actions `check` job waits for type/unit/integration/build
and both browser shards. Groups have read-only contents access, do not need any
secrets, and cannot reach production. Deploy runs on the actual `main` ref
after its CI passes; native builds follow only a confirmed deployment.

## Enable in two stages

1. Land the CI trigger on `main` **before** editing settings. In the exact
   `main` branch protection enable **Require merge queue** with squash, **Only
   merge non-failing pull requests**, build concurrency 2, merge limits 1–1 and
   a 40-minute status timeout. Keep the required `check` bound to GitHub Actions,
   keep strict freshness and current review/admin protection, and grant no
   bypass. Keep production's branch allowlist on `main`.
2. Test with two harmless passing PRs. With an authorized maintainer's account,
   queue the exact head (e.g. `gh pr merge 123 --match-head-commit <sha>` without
   `--admin`). Observe a distinct `merge_group` CI run for the synthesized
   commit and then ordinary CI/deploy on merged `main`. Verify the second PR
   still lands after the first advances `main`. A conflict, changed head or
   failed group must not merge. Manually control queue entry until those checks
   are verified.

The existing CI-completion bot is for direct merges and will not enqueue
queued branches. Disable it at queue cutover; it may be reenabled if the queue
is rolled back. Do not run it with extra permissions to bypass queue rules.

## Automate enqueueing separately

GitHub's built-in workflow token does not normally trigger workflow runs from
its own actions; `merge_group` is not a documented exception. Before automating
enqueueing, approve a dedicated GitHub App installation scoped to
`deckoparty/deckoland` only. Use only the write permissions GitHub requires to
enqueue and the read permissions needed to verify checks and contributors; no
bypass, no organization-wide token, no checkout or PR artifacts in the
privileged enqueue job. Keep the current checks that both the submitter and
fork owner have write/maintain/admin permission for automatic entry. Other
forks still require maintainer action. Require the exact CI-checked PR head
when enqueueing, and test that the App produces real group CI without new
secrets in that group. Never retry a stale PR merge or directly merge a
group from a workflow.

- [Managing a merge queue](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue)
- [Which actions can trigger another workflow](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow)
