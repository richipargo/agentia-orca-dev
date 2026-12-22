# Copado Work Tracker (Orca Plugin)

Track **Copado User Stories** matched to **Orca (`orca.dev`)** Git worktree branches (such as `feature/US-0635828` and `feature/US-0635828-jwt-auth`) using `@copado/agentia-cli`.

## Install

```sh
orca plugin install richipargo/agentia-orca-dev
```

## Prerequisites

1. **Install `@copado/agentia-cli`:**
   ```sh
   npm install -g @copado/agentia-cli@latest
   ```
2. **Authenticate your Copado CI/CD gateway:**
   ```sh
   agentia auth set --cicd <api-key> --region <region>
   agentia auth get
   ```
   The plugin runs `agentia` inside each local workspace's directory so repo-level `.copado/agentia` config and OS keychain credentials are respected automatically.

## Features

- **Current Worktree tab**
  - Matches branch names like `feature/US-0635828` or `feature/US-0635828-something` (configurable regex) or per-workspace manual links.
  - Displays title, status badge, release, team, assignee, acceptance criteria, HTML-to-Markdown **Functional Requirements** and **Technical Specifications**, populated custom fields (picklist option lists stripped), redacted raw JSON, and optional ahead/behind & test results.
  - One-click **Open in Salesforce** (when `copadoOrgUrl` is configured), **Rename Workspace**, **Work Status**, and terminal quick actions (`status`, `publish --dry-run`, `test`, `publish`, `submit`).
- **All Worktrees tab**
  - Joins all Orca worktrees with their matched Copado story status and Orca agent status in a sortable, filterable table. Double-click/Enter jumps straight to that worktree.
- **Backlog tab**
  - Lists stories from `agentia cicd work list --assigned-to-me --json`, marks stories that already have local worktrees, and lets you create a new Orca worktree with branch name `feature/US-06xxxx` (or `feature/US-06xxxx-<suffix>`).
- **Live Status Bar item**
  - Shows `US-0635828 · Released` (tone-mapped to story status) even while the sidebar panel is closed.

## Settings

Configured under **Orca → Settings → Plugins → Copado Work Tracker**:

| Setting | Default | Description |
| --- | --- | --- |
| `branchPattern` | `(?:^\|[/\-_])(US-\d+)(?:$\|[/\-_])` | Case-insensitive regex whose capture group 1 extracts the story ID. |
| `branchPrefix` | `feature/` | Prefix used when creating a new worktree branch from a backlog story. |
| `agentiaPath` | `agentia` | Executable name or full path (auto-checks Homebrew/NVM/Volta paths if not on GUI `PATH`). |
| `includeAheadBehind` | `true` | Pass `--user-stories-ahead-behind` to `agentia cicd work get`. |
| `includeTestResult` | `false` | Pass `--test-result` to `agentia cicd work get`. |
| `cacheTtlSeconds` | `120` | Cache lifetime before re-querying Copado on focus change. |
| `autoRefreshSeconds` | `0` | Optional background polling interval (`0` disables polling). |
| `copadoOrgUrl` | `""` | Base Salesforce Lightning URL (e.g. `https://myorg.lightning.force.com`). |
| `autoRenameWorkspace` | `false` | Automatically rename matched Orca workspaces to `<US-ID>: <Title>`. |
| `notifyOnStatusChange` | `false` | Send a desktop notification when a tracked story changes status. |

## Development & Verification

With Orca installed:

```sh
orca plugin validate .
orca plugin check .
orca plugin test .
orca plugin dev watch . --check
orca plugin shot . --scenario matched-story
```

Without Orca installed (local checks):

```sh
npm run typecheck
npm test
```

> Note: `orca plugin dev load .` / `orca plugin types .` manage the gitignored `.orca/` directory.
