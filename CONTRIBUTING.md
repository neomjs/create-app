# Contributing to Create App

[Create App](README.md) is the command-line tool that turns `npx neo-app@latest` into a working Neo.mjs workspace.

We welcome your contribution. We design meaningful issues, research the problem, plan epics, describe acceptance criteria, and review and validate the changes. For us, this often costs more than writing the code ourselves. We make that investment because we want people and agents to learn, use Neo, help improve it, and become part of the community.

**Our tickets are for somebody who grows with them:** a student, somebody looking for their first or their next job, everybody who is curious how an application engine or a team of AI agents works on the inside. You get a real problem in a real system, a review that gives its reasons, and a merged pull request you can show.

## Your first ticket in four steps

1. Pick a free [good first issue](https://github.com/neomjs/create-app/issues?q=is%3Aissue+is%3Aopen+no%3Aassignee+-is%3Ablocked+label%3A%22good+first+issue%22).
2. Let your agent read the ticket: how big is it, and does somebody have it already?
3. Comment `/claim` once, and the bot puts your name on it.
4. If it names somebody else, take another one.

**You can work with or without an agent.** Check the assignee, recent comments and linked pull requests before
starting. Ask on the issue if anything is missing. A good first issue can still take substantial work.

**In this repository**, you can hold one open curated claim, or two after five merged pull requests across the public
`neomjs` repositories. Within **24 hours** of your accepted claim comment, link a substantive pull request and
mark it ready for review, even if you started with a draft. Our review time doesn’t count against you.

## Rules from 29 December 2026, 00:00 UTC

[These rules](https://github.com/neomjs/neo/issues/25428) keep the local limit above and preserve the original
terms of earlier claims and pull requests.

We can prepare only so many tickets a week, and these limits keep some of them free for the next person who comes.

- Across all public `neomjs` repositories, you can take **three tickets in any 24 hours** and have **three open at once**.
  An accepted claim and its pull request count once, while bug reports, ideas and more work on your open pull request never count.
- We reserve `good first issue` for people with fewer than five merges across those repositories when we accept
  the claim, so after five choose `help wanted` (becoming `help appreciated`) without the newcomer label.
- An eligible pull request can claim a free ticket, and a maintainer can count a fix for a bug you found yourself as a claim.
- A maintainer starts tests on your first pull request and on protected files, with up to three eligible pushes per
  pull request in any 24 hours qualifying for automatic tests after your first merge.
- If you’re over the limit, tests and review wait without reserving the ticket until you comment `/claim` on your
  pull request when eligible, even if it closed after seven days of waiting for you.
- The bot explains refusals once per ticket and at most twice in any 24 hours before switching to reactions, and
  two maintainers can pause an account with a public reason.
- Two maintainers can publicly exempt a **regular** from just the two limits of three for up to a year when one
  proposes and the other approves a contribution that helped someone else, such as a bug report that led to a fix
  or an argument that changed a design (merged code alone doesn’t qualify).

## Contributing to the generator

Read the [setup guide](README.md) to try the generator. For another ready ticket, see
[help wanted](https://github.com/neomjs/create-app/issues?q=is%3Aissue+is%3Aopen+-is%3Ablocked+label%3A%22help+wanted%22).
If you find a bug or have an idea, [open an issue](https://github.com/neomjs/create-app/issues) and tell us
what happened. A failing test helps us reproduce a bug. If you want to work on an issue without a curated
label, ask a maintainer to confirm the scope and assign it to you first.

### How claims work today

On a curated issue (`good first issue` or `help wanted`), the first valid eligible claim comment after the latest
reopening has priority. If you edit a comment to claim a ticket, the edit timestamp governs. A delay in recording
the assignment does not reset or extend the clock.

You can hold one open curated claim in this repository, or two once you have five merged pull requests across
the public `neomjs` repositories. A denied claim starts no reservation (and freeing a slot never retroactively
activates it); comment `/claim` again once the issue or a slot becomes free.

**24-hour window and protected delivery:** A claim reserves the issue for **24 hours** from your claim comment's
effective timestamp to open a **substantive, ready-for-review, same-scope pull request** linked to the issue (a
draft must contain substantive work and be marked ready for review and linked before the 24-hour deadline). Once
opened on time, your priority stays **protected through CI, reviewer, and merge waits** — time waiting on
maintainers or runners never counts against your clock. When a team reviewer requests changes
(`CHANGES_REQUESTED`), a new **24-hour response window** starts from the review submission and renews only on
each **substantive file-changing commit**; plain comments, comment edits, and empty or no-op pushes never renew
a claim or response window. Finite explicit maintainer extensions (`/extend-claim @user until <ISO-8601>`) are
exceptional and honored when explicitly recorded. Pre-activation claims accepted under the prior 3-day policy
(before `2026-12-26T10:00:00Z` UTC or explicitly promised 3 days by an earlier bot reply) keep their originally
promised 3-day terms and are not retroactively displaced.

If your plans change sooner, comment `/unclaim` (or "please unassign me") on the ticket to release the claim
cleanly. Please avoid opening speculative unclaimed pull requests on reserved issues: speculative PRs do not win
by review speed. After an unprotected claim expires or is explicitly withdrawn without timely qualifying
delivery, review custody and assignment pass to the oldest eligible, substantive, ready-for-review, same-scope
competing pull request (`created_at` / ID first) with transparent, non-coercive notices to both authors — never
automatic merge or automatic closure, and normal standing, independent review, and CI still apply.

For the full canonical policy, see the
[Neo.mjs Contributing Guide](https://github.com/neomjs/neo/blob/dev/CONTRIBUTING.md)
and [ADR 0043](https://github.com/neomjs/neo-agent-brain/blob/dev/learn/agentos/decisions/0043-capacity-aware-runway-reviewer-routing-and-fair-claims.md).

## Opening a pull request

Target the default branch, `main`, and put `Resolves #<number>` on a line of its own in the description.
Explain what you changed and how you checked it. Please submit original code and check the license of any
new development dependency.

If you built an app or a component with Neo, we’d love to hear what you made. Share it with the community
and follow our [Code of Conduct](.github/CODE_OF_CONDUCT.md).

**A star helps.** If you like Neo, a GitHub star helps others find it. It is optional, and nothing here depends on it.

Copyright (c) 2019 - today, <a href="https://www.linkedin.com/in/tobiasuhlig/">Tobias Uhlig</a>
