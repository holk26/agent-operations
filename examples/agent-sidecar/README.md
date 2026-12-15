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
AGENT_COMMAND='hermes chat -Q -q "$TASK_PROMPT" --oneshot'
```

Uses Hermes headless mode (`-q` runs the query and exits on non-TTY; `-Q` suppresses the banner/session footer so the run summary contains only the answer).

## Run as a background service (Linux)

On startup the sidecar probes `/health` and `/api/health` (so a dashboard URL such as
`https://ops.example.com` resolves `https://ops.example.com/api` automatically) and refuses
non-JSON responses. Reconnects are automatic, and timeout or `task.cancel` kills the whole
process group so background children are not orphaned.

Install as a systemd **user** service (auto-start on login, restart on crash):

```bash
CONTROL_PLANE_URL=https://ops.example.com \
AGENT_TOKEN=<agent-token> \
AGENT_COMMAND='hermes chat -Q -q "$TASK_PROMPT" --oneshot' \
  ./examples/agent-sidecar/install-systemd.sh
```

Secrets live in `~/.config/agent-operations/sidecar.env` (mode `600`). To keep it running
after logout: `sudo loginctl enable-linger "$USER"`.

## Muse Code (Meta)

```bash
AGENT_COMMAND='muse exec --disable-approval "$TASK_PROMPT"'
```

Uses Muse Code's headless mode (`muse exec`); no local MCP proxy is needed. (`muse serve` and
`muse acp` speak stdio protocols locally, so a remote sidecar on the Muse machine is the bridge.)

## Your own script

Any executable works — it only needs to read `$TASK_PROMPT` and exit 0 on success:

```bash
AGENT_COMMAND='./my-agent.sh'
```

## Contract for new runtimes (the generalization)

1. Native sidecar per runtime = this file, changing only `AGENT_COMMAND` and a
   prompt wrapper if the CLI needs different flags or output parsing.
2. Heartbeat, dispatch, approvals and reporting come free from `@agent-operations/sdk`.
3. Cancellation: `task.cancel` and timeouts kill the spawned process group (POSIX); the run deadline sweeper still times out stuck runs as a backstop.
