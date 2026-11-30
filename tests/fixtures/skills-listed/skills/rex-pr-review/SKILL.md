---
name: rex-pr-review
description: Review of one pull request by an agent that wrote none of it, with proven findings and a verdict.
when_to_use: Use when a person or agent asks to review a pull request or a branch.
user-invocable: true
metadata:
  kind: method
  category: review
  claims:
    activity: [review]
  placement: full
  intents:
    - review a pull request that another agent wrote
    - review a branch range before it merges
    - give proven findings with a verdict
---

# Pull request review

Read the diff. Prove each finding. Give PASS or FIX.
