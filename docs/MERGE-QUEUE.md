# Main merge queue

CI checks `github.sha` for both pull requests and GitHub's proposed merge groups.
The same required GitHub Actions `check` job waits for type/unit/build, Worker
integration and every browser shard. Groups have read-only contents access, do not need any
secrets, and cannot reach production. Only protected `main` can deploy, after
its check passes, through a push, the automerge bot's dispatch, or an explicit
manual deploy. Verify-only runs do not replace pending deploys. Native builds
follow only a confirmed web deployment.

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

Set repository variable `DECKOLAND_MERGE_MODE` to `queue-manual` before
activating the queue. The readiness PR alone does not add this control; land the
separate enqueue workflow before cutover, or temporarily disable the old
direct-merge workflow. The updated workflow verifies the live GitHub queue; it
will not fall back to a direct merge once the queue exists. An unrecognized
mode or a failed lookup stops without merging. Choose `direct` only after
rollback removed the queue; the default unset mode also uses the old route
only when GitHub reports no queue.

## Opt in to automatic enqueueing

GitHub's built-in workflow token does not normally trigger workflow runs from
its own actions; `merge_group` is not a documented exception.

### Native REST canary using the existing base workflow token

For the first test, set `DECKOLAND_QUEUE_NATIVE_CANARY_PRS` to the numbers of
two harmless PRs, one same-repository and one trusted fork. Then set
`DECKOLAND_MERGE_MODE=queue-native`. With no canary allowlist, this mode does
not enqueue anything. Use the literal `*` only after both automatic canaries
have passed and general intake is intended. Drafts, conflicts, changed heads,
untrusted forks, held PRs, and stacked PRs are not eligible.

The default-branch workflow requests only the native queue action for the
exact successful CI head, with no rule bypass. It does not run PR code or
download artifacts. An accepted async request is pending; an enqueued result
is not a merge. Observe a new `merge_group` CI with required `check` on the
queue ref, then confirm the PR was merged through that group and that actual
`main` received its own push CI. Invoke no manual queue command for these
canaries. If GitHub rejects the API call, or a queued PR fails to trigger
real merge-group CI, restore `queue-manual`. Do not dispatch a fake group
check or weaken the rules. An already queued canary may need separate
removal during rollback.

The workflow polls the existing API request for a bounded time. It does not
retry the write on HTTP errors, reschedule failed groups, or dispatch CI after
an enqueue. This prevents recurring retries from re-enqueueing the same
failed group. The REST contract documents base repository Contents write for
GitHub App installation tokens, so a separately authorized repository-only
App using the same native REST action is a fallback if the built-in token
cannot produce real merge-group events.

- [GitHub REST native queue admission](https://docs.github.com/en/rest/pulls/pulls?apiVersion=2026-03-10#merge-a-pull-request-asynchronously)

### Existing App GraphQL route

1. Register or authorize an App dedicated to `deckoparty/deckoland` and
   install it for **this repository only**. Start with repository **Pull
   requests: Read and write** (plus GitHub's automatic **Metadata: Read**).
   The public GraphQL documentation specifies the operation and head
   precondition but does not publish a definitive permission matrix for this
   mutation; validate with this scope before declaring it sufficient. Do not
   silently add Contents write, organization permissions, or bypass if denied.
   GitHub separately documents repository **Merge queues: Read and write**.
   Grant that narrowly if the authorization test requires it, and enable
   `DECKOLAND_QUEUE_APP_MERGE_QUEUES=true` as an environment variable so the
   installation token requests the scope explicitly.
2. Create the `merge-queue` environment with a deployment branch allowlist
   containing the literal `main` only. In it set `DECKOLAND_QUEUE_APP_CLIENT_ID`
   as a variable and `DECKOLAND_QUEUE_APP_PRIVATE_KEY` as a secret; neither
   belongs in the repository-wide scope. Set no org-wide PAT. The workflow
   mints a short-lived token specifically for Deckoland and revokes it on exit.
3. Keep the queue manual while verifying its CI and deployment with a
   maintainer. Then use a low-impact maintainer-approved PR to test App entry
   using repository variable `DECKOLAND_MERGE_MODE=queue-app`. Verify the
   exact head is enqueued, that real merge-group CI starts without credentials,
   and that only the resulting main SHA deploys. If app entry is rejected or
   group CI does not run, return to `queue-manual`; do not weaken protection.
   Fork authors and owners must both be opted in through the repository's
   `DECKOLAND_TRUSTED_FORK_LOGINS` allowlist. The author must also have an
   active GitHub association with the repository or organization. Do not add
   users without write access, and remove them when that access is revoked.
   The bot does not retry dirty or changed heads. Other forks require maintainer action.

- [Managing a merge queue](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue)
- [Which actions can trigger another workflow](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow)
- [GitHub rules API](https://docs.github.com/en/rest/repos/rules)
- [GraphQL enqueue operation and expectedHeadOid](https://docs.github.com/en/graphql/reference/pulls#enqueuepullrequestinput)

### Holding one PR for a maintainer decision

Before running automated queue admission, use DECKOLAND_AUTO_MERGE_HOLD_PRS with a comma-separated list of PR numbers, such as 12,34, or apply the manual-merge or do-not-merge label. The workflow checks these before making an automatic merge or queue request and rechecks the live labels before enqueuing. This does not remove a PR already in GitHub’s queue; remove that entry separately if it must stop.
