Build an Open-Source Agent Operations Platform

Act as a Senior Software Architect and Staff Full-Stack Engineer. Design and build a production-oriented, open-source, self-hosted Agent Operations Platform for managing, monitoring, coordinating and assigning tasks to distributed AI agents.

The platform must be runtime-agnostic. It must support different agent frameworks and custom agents through a unified SDK, adapters and a documented API.

This is NOT another generic project management dashboard. It is an operational control center for autonomous AI agents.

1. Core objectives

Build a centralized platform where users can:

- Register and manage multiple AI agents running on different machines.
- Monitor agent availability, health, activity and current tasks.
- See what agents are doing in real time.
- Create, assign and track tasks.
- Allow agents to receive tasks and report progress.
- Manage task dependencies, subtasks and priorities.
- Review execution history, errors and results.
- Monitor token consumption and execution costs when supported.
- Coordinate agents with human supervision and approval workflows.
- Maintain a complete, auditable activity timeline.

Initial integrations:

- Hermes Agent (Nous Research).
- Muse.
- Generic custom agents through the platform SDK.

Do not assume these integrations already expose compatible APIs. Investigate their actual capabilities and implement adapters accordingly.

2. Technology stack

Use strict TypeScript throughout.

Backend:

- Fastify.
- Node.js LTS.
- Zod for runtime validation.
- Drizzle ORM.
- PostgreSQL.
- Redis.
- BullMQ for asynchronous jobs.
- @fastify/websocket for realtime communication.
- Pino for structured logging.
- OpenTelemetry for observability.

Frontend:

- Vite.
- React.
- TypeScript.
- Tailwind CSS.
- TanStack Query.
- TanStack Router.
- Zustand.
- Accessible component architecture.

Infrastructure:

- Docker and Docker Compose.
- pnpm workspaces.
- Turborepo.
- Vitest.
- Playwright.
- GitHub Actions.

3. Architecture

Use a modular monolith initially, with clear domain boundaries and the ability to extract services later.

Suggested structure:

apps/
api/
web/
workers/

packages/
database/
contracts/
sdk/
agent-adapters/
event-schemas/
config/
ui/

Backend modules:

- agents
- tasks
- projects
- runs
- activity
- events
- integrations
- notifications
- users
- authentication
- permissions
- approvals
- billing-metrics

Each module must have clear domain, application, infrastructure and presentation responsibilities where appropriate.

Enforce dependency boundaries. Avoid circular dependencies and cross-module database access.

4. Agent Registry

Every agent must have:

- Unique ID.
- Name.
- Description.
- Runtime type.
- Host and environment metadata.
- Version.
- Declared capabilities.
- Connection status.
- Last heartbeat.
- Current execution.
- Registration date.
- Authentication credentials.

Implement:

- Secure agent registration.
- Credential rotation and revocation.
- Heartbeats.
- Online/offline detection.
- Graceful reconnection.
- Agent capability discovery.
- Agent health monitoring.

Do not expose agent machines directly to the public internet. Prefer outbound authenticated connections.

5. Task Management

Implement a first-class task management system.

Task features:

- Manual task creation.
- Assignment to users or agents.
- Priority levels.
- Status management.
- Due dates.
- Projects and tags.
- Subtasks.
- Dependencies.
- Comments.
- Attachments.
- Execution history.
- Human approval requirements.

Task statuses:

- Inbox
- Backlog
- Todo
- In Progress
- Blocked
- In Review
- Completed
- Cancelled

Important domain distinction:

A Task represents what needs to be done.

An AgentRun represents an actual execution attempt.

An Agent can execute multiple runs over time, but must not have conflicting active assignments unless explicitly supported.

Failed runs must not automatically mark their parent tasks as permanently failed.

6. Agent Execution and Dispatch

Implement a reliable dispatch architecture.

Workflow:

1. User creates a task.
2. Task is persisted in PostgreSQL.
3. User or system assigns an agent.
4. Transactional Outbox records the dispatch event.
5. BullMQ processes the dispatch.
6. Agent receives the task through its authenticated connection.
7. Agent acknowledges receipt.
8. Agent reports progress and activity.
9. Execution is persisted.
10. Task status and dashboard update in realtime.

Requirements:

- Idempotent operations.
- Retry policies with exponential backoff.
- Execution timeouts.
- Cancellation support.
- Concurrency limits.
- Dead-letter handling.
- Durable execution history.
- Recovery after worker restarts.
- No lost tasks during Redis outages.

PostgreSQL is the source of truth. Redis is infrastructure for queues, caching and temporary coordination.

7. Realtime Architecture

Use WebSockets for live updates.

Implement typed event contracts:

- agent.connected
- agent.disconnected
- agent.heartbeat
- agent.status_changed
- task.created
- task.assigned
- task.progress
- task.blocked
- task.completed
- run.started
- run.failed
- run.completed
- activity.created

Requirements:

- Event validation with Zod.
- Event versioning.
- Reconnection.
- Sequence numbers.
- Event replay where supported.
- Authorization by project and resource.
- Redis Pub/Sub or another appropriate distributed fan-out mechanism.
- Persistent events for important operations.

Do not broadcast full application state repeatedly. Send incremental updates.

8. Dashboard and UX

Build a polished, modern, responsive operational interface.

Visual direction:

- Minimalist.
- Professional.
- Dark mode first, light mode supported.
- Clear information hierarchy.
- High information density without visual clutter.
- Responsive desktop, tablet and mobile layouts.
- Accessible controls.

Main sections:

Overview

- Total agents.
- Online agents.
- Working agents.
- Idle agents.
- Offline agents.
- Active tasks.
- Failed executions.
- Recent activity.

Agents

- Agent cards and detailed profiles.
- Runtime information.
- Capabilities.
- Current task.
- Health and heartbeat.
- Execution history.
- Resource and usage metrics when available.

Tasks

- Kanban.
- List view.
- Calendar or due-date view.
- My Tasks.
- Agent Tasks.
- All Tasks.
- Task details and execution timeline.

Activity

- Unified chronological event stream.
- Filters by agent, project, task and event type.
- Search and historical inspection.

Runs

- Execution details.
- Start and completion timestamps.
- Progress.
- Errors.
- Output summaries.
- Token usage and costs when available.

Projects

- Group agents and tasks.
- Project-specific activity.
- Project permissions.

Settings

- Users.
- Roles.
- Integrations.
- Agent credentials.
- System configuration.

Avoid unnecessary charts and decorative widgets. Prioritize actionable information.

9. SDK and Integrations

Create a first-class TypeScript SDK.

Example developer experience:

const agent = new AgentClient({
  endpoint: process.env.CONTROL_PLANE_URL!,
  token: process.env.AGENT_TOKEN!,
});

await agent.connect();

await agent.reportStatus("working");

await agent.reportProgress({
  taskId: "task-id",
  progress: 45,
  message: "Analyzing documentation",
});

await agent.completeTask({
  taskId: "task-id",
  result: {
    summary: "Task completed successfully",
  },
});

This is an illustrative API. Design the actual SDK around secure, validated and versioned contracts.

Provide:

- TypeScript SDK.
- Generic HTTP/WebSocket integration.
- Adapter interface.
- Hermes adapter.
- Muse adapter.
- Integration documentation.
- Example custom agent.

Never hardcode business logic for a particular runtime into the core domain.

10. Security

Security is a first-class requirement.

Implement:

- Secure authentication.
- RBAC.
- Agent-specific credentials.
- Credential rotation and revocation.
- Hashed API tokens.
- Secure secrets management.
- Rate limiting.
- Input validation.
- Audit logs.
- WebSocket authentication.
- Strict resource authorization.
- Protection against replay attacks.
- Safe logging without secrets.
- Secure Docker defaults.

Agent commands and tool execution must never be exposed as unrestricted remote shell access.

Require explicit human approval for configurable sensitive operations.

11. Database and Engineering Standards

Use Drizzle ORM and PostgreSQL.

Create normalized schemas for:

- Users.
- Agents.
- Agent capabilities.
- Projects.
- Tasks.
- Task assignments.
- Task dependencies.
- Agent runs.
- Activity events.
- Heartbeats.
- Notifications.
- Outbox events.
- API credentials.
- Audit logs.

Use:

- UUID identifiers.
- Foreign keys.
- Appropriate indexes.
- Database constraints.
- Explicit transactions.
- Migration versioning.
- UTC timestamps.
- Optimistic concurrency where appropriate.
- Soft deletion only where justified.

Avoid premature abstractions and unnecessary JSON columns.

12. Testing and Quality

Use test-driven development where practical.

Requirements:

- Unit tests for domain logic.
- Integration tests for repositories and application services.
- API contract tests.
- WebSocket tests.
- Queue and retry tests.
- Agent SDK tests.
- End-to-end tests with Playwright.

Target high meaningful test coverage.

Do not use mocks as substitutes for critical integration tests.

CI must execute:

- Type checking.
- Linting.
- Unit tests.
- Integration tests.
- Build.
- Migration validation.

No unfinished critical functionality should be presented as production-ready.

13. Open Source

Prepare the repository for public adoption.

Include:

- AGPL-3.0 license.
- README.
- CONTRIBUTING.md.
- CODE_OF_CONDUCT.md.
- SECURITY.md.
- Architecture documentation.
- API documentation.
- SDK documentation.
- Docker Compose deployment.
- Environment variable examples.
- Database migration instructions.
- Development setup.
- GitHub issue templates.
- Pull request template.
- GitHub Actions workflows.

No proprietary dependencies required for the core platform.

Self-hosting must be supported without paid third-party services.

14. Development strategy

Do not attempt to implement everything in one giant operation.

Work incrementally.

Phase 1: Repository foundation, infrastructure, database and authentication.

Phase 2: Agent registry, credentials and heartbeats.

Phase 3: Task management and assignments.

Phase 4: Agent execution, dispatch and queues.

Phase 5: Realtime events and activity timeline.

Phase 6: Dashboard and user experience.

Phase 7: SDK and runtime adapters.

Phase 8: Security hardening, testing, documentation and deployment.

At the end of each phase:

- Run all relevant tests.
- Run type checking.
- Verify migrations.
- Update documentation.
- Report completed functionality.
- Identify known limitations.
- Do not proceed with broken foundations.

15. Architectural principles

Non-negotiable:

1. Modular architecture over monolithic files.
2. Strong typing and runtime validation.
3. Explicit domain boundaries.
4. PostgreSQL as the source of truth.
5. Redis for infrastructure, never as the only persistent storage.
6. Reliable asynchronous processing.
7. Runtime-agnostic agent integration.
8. Security by default.
9. No premature microservices.
10. No unnecessary dependencies.
11. No fake functionality or placeholder implementations presented as complete.
12. Maintainable, testable and documented code.

First task

Before implementing the application:

1. Analyze the requirements.
2. Propose the final architecture.
3. Define domain entities and relationships.
4. Design event contracts.
5. Define the SDK and adapter interfaces.
6. Create the repository structure.
7. Identify architectural risks and trade-offs.
8. Present the Phase 1 implementation plan.

Then begin implementation.

Product vision: A self-hosted, open-source control plane that allows humans to observe, manage and coordinate autonomous AI agents regardless of their runtime, framework or physical location.