# (No PR — feature request, not a bug)

Issue #6458 is a **feature request** ("allow changing an individual group member's
score"), not a defect. There is no code change to propose: per-member group scores
are impossible by construction (the `assessment_instances` user/team XOR gives a
group one shared instance + one score, fanned out to all members in the gradebook),
and adding them is a new feature requiring schema migration, gradebook/export/LTI
read-path changes, UI, and maintainer design decisions.

The contribution for this journey is therefore a **fork issue** documenting the
limitation with an empirical reproduction and root-cause analysis — see
`issue-body.md`. This file exists only to keep the journey directory complete;
`share-journey.sh` is run with `--stage issue` (no PR).
