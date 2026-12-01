# Coding Agent Task Template

Copy this template for each bounded assignment. Fill every section before dispatching work.

## Assignment

- Task ID and title:
- Milestone:
- Assigned agent and role:
- Integrator:
- Status: TODO / IN PROGRESS / IN REVIEW / BLOCKED / DONE
- Dependencies and their accepted versions:

## User outcome

Describe the observable behavior this task enables, including one concrete example.

## Read first

- `BUILD_PLAN.md` and relevant accepted decision records.
- Applicable repository instructions.
- Exact contract schemas and fixture files for this task.

## Ownership

- Allowed files/directories:
- Shared files requiring integrator coordination:
- Explicitly excluded work:
- Branch/worktree or exclusive path allocation:

Do not modify another worker's files, central manifests, shared contracts, or infrastructure unless assigned. Request shared changes with the proposed diff, reason, and affected consumers.

## Contract and data requirements

- Inputs and outputs:
- Cutoff, perspective, and visible-time behavior:
- Missing-data and error states:
- Evidence and source requirements:
- Access-control requirements:
- Relevant correction/retry/idempotency behavior:

## Acceptance criteria

List observable checks, not merely files to create.

1. Happy-path behavior:
2. Important edge case:
3. Failure/recovery behavior:
4. Integration behavior:

## Verification

- Exact commands or manual journeys:
- Required fixtures:
- Expected outputs:
- Performance measurement, if relevant:

Use meaningful tests of behavior. Do not claim success for checks that were not run. Do not access unapproved paid services or publish externally as an incidental implementation step.

## Handoff

- What changed and why:
- Files changed:
- Contracts/dependencies/migrations affected:
- Verification commands and actual results:
- Known limitations and untested behavior:
- Assumptions requiring a decision:
- Integration or rollback instructions:
- Recommended next task:

The worker proposes completion; the integrator accepts it after checking integration evidence.
