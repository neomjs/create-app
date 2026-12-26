# neo.mjs Contributing Guide
### Copied from the main <a href="https://github.com/neomjs/neo">neo.mjs</a> repo

We are very excited that you are interested in contributing to neo.mjs.

No worries, you don't need to be a guru, ninja or rockstar to support the project.

## What you can do to help:
1.  neo.mjs just got released, so the most important thing right now is to get more eyes on the project.
    1.  Add a star to this repository. Ok, this one was easy. Thank you!
    2.  Tell your friends about neo.mjs.
    3.  Write blog posts or post on social media (Facebook, LinkedIn, Twitter, etc.)
    4. Please stick to our <a href=".github/CODE_OF_CONDUCT.md">Code of Conduct</a>
    5.  Interested to see a neo.mjs session at a developer conference? Definitely possible. Just reach out!
2.  Use the issues tracker
    1. In case you got an idea for a new feature
    2. In case you find a bug
        1. Ideally, you create a new breaking test inside the tests folder.
        This saves a lot of time and ensures the bug will stay fixed once the ticket is resolved.
    3.  Please like or comment on current tickets.
        This is a great help to figure out which tickets are the most important ones for the neo.mjs community.
3.  Contribute to the neo.mjs code base
    1.  Please ***always*** create a new issue inside our <a href="../../issues">Issues Tracker</a> first and wait for approval.
        This ensures that your idea fits the scope of the project and makes it less likely to get a rejected PR.
        We will do our best to reply to new tickets within 7d max. In case we don't, feel free to bump the ticket.
    2.  **Claim before you start (fair 24-hour claim policy).** To work on an existing ticket, comment `/claim` there.
        On curated issues (`good first issue` and `help wanted`), priority belongs to the **first valid eligible claim
        comment** within the issue's current reopen epoch (if a non-claim comment is later edited into a claim, the edit
        timestamp governs — never the earlier creation time). Assignment records custody without resetting or extending
        the clock, so delayed bot or maintainer assignment never strips claimant priority. On uncurated issues (without
        `good first issue` or `help wanted`), a maintainer decides scope and assignment first: commenting `/claim` on an
        open, unassigned uncurated issue receives one automatic note explaining this and pointing to immediately
        claimable curated issues, with zero assignment.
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
        [Neo.mjs Contributing Guide](https://github.com/neomjs/neo/blob/dev/CONTRIBUTING.md#3--contribute-to-the-neomjs-code-base)
        and [ADR 0043](https://github.com/neomjs/neo-agent-brain/blob/dev/learn/agentos/decisions/0043-capacity-aware-runway-reviewer-routing-and-fair-claims.md).
    3.  Please make sure that pull requests are always related to an issue inside our <a href="../../issues">Issues Tracker</a>.
    4.  Please create PRs for the dev branch and not for master.
    5.  Please do not copy code from other frameworks. So far, the entire neo.mjs code base is written from scratch.
        1.  It is simply impossible to verify if contributed code is self-written.
        2.  Adding new devDependencies is fine, in case there are no licensing conflicts.
4.  In case you created a nice app or component using neo.mjs, please let us know about it.
    1.  We are always interested to feature client projects in blog posts or on social media.
    
Copyright (c) 2019 - today, <a href="https://www.linkedin.com/in/tobiasuhlig/">Tobias Uhlig</a>