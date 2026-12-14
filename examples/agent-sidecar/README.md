# Agent sidecar — run any CLI runtime as a platform agent

Translates a control-plane task into a local CLI invocation and reports the run back
(progress, completion, failure). Approval-gated tasks wait for a human automatically
(the SDK only invokes the handler after the approval decision).

## Configure

```bash
# 1) Register an agent in the dashboard (Agents → Register agent) and copy its token.
# 2) Run the sidecar on the machine where the runtime lives:
CONTROL_PLANE_URL=https://your-platform.example.com \
AGENT_TOKEN=<agent-token> \
AGENT_COMMAND='claude -p "$TASK_PROMPT"' \
pnpm --filter @ao/agent-sidecar-example start
```

`AGENT_COMMAND` is a shell template run with these env vars set: `TASK_PROMPT`,
`TASK_TITLE`, `TASK_ID`, `RUN_ID`. Placeholders `{prompt}` (shell-quoted),
`{title}`, `{taskId}`, `{runId}` are also substituted. Non-zero exit fails the run
(task returns to todo); stdout's last lines become the completion summary.

## Claude Code

```bash
AGENT_COMMAND='claude -p "$TASK_PROMPT"'
```

Uses Claude Code headless mode. Tip: also read skills from the central Library
(`agent.getSkill("code-review")`) and pass them via `AGENT_INSTRUCTIONS`.

## Hermes

```bash
AGENT_COMMAND='hermes run --prompt "$TASK_PROMPT"'   # adapt to your Hermes CLI flags
```

## Your own script

Any executable works — it only needs to read `$TASK_PROMPT` and exit 0 on success:

```bash
AGENT_COMMAND='./my-agent.sh'
```

## Contract for new runtimes (the generalization)

1. Native sidecar per runtime = this file, changing only `AGENT_COMMAND` and a
   prompt wrapper if the CLI needs different flags or output parsing.
2. Heartbeat, dispatch, approvals and reporting come free from `@agent-operations/sdk`.
3. Cancellation: the platform sends `task.cancel` over the socket; a sidecar that
   spawns long processes should forward SIGTERM the child when cancelled (not yet
   wired in this example — the run deadline sweeper will time it out regardless).
