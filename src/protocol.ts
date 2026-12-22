export type CopadoErrorCode =
  | 'CLI_NOT_FOUND'
  | 'AUTH_REQUIRED'
  | 'STORY_NOT_FOUND'
  | 'TIMEOUT'
  | 'INVALID_JSON'
  | 'INVALID_BRANCH_PATTERN'
  | 'REMOTE_WORKSPACE'
  | 'CLI_ERROR'

export type CopadoError = {
  code: CopadoErrorCode
  message: string
  hint?: string
  command?: string
}

export type CopadoRef = {
  id?: string
  name?: string
  title?: string
}

export type CopadoCustomFieldValue = {
  apiName: string
  label: string
  type: string
  value: string
}

export type CopadoAheadBehind = {
  ahead: number | null
  behind: number | null
  summary: string
}

export type CopadoTestResult = {
  status: string | null
  passed: number | null
  failed: number | null
  total: number | null
  summary: string
}

export type CopadoWorkItem = {
  id: string
  name: string
  title: string
  status: string
  recordType: string | null
  externalId: string | null
  project: string | null
  projectName: string | null
  team: string | null
  teamName: string | null
  theme: string | null
  themeName: string | null
  releaseId: string | null
  releaseName: string | null
  releaseBaseBranch: string | null
  releaseProject: string | null
  baseBranch: string | null
  sourceEnvironment: string | null
  pipelineId: string | null
  epic: CopadoRef | null
  feature: CopadoRef | null
  assignee: string | null
  assigneeName: string | null
  owner: string | null
  ownerId: string | null
  createdBy: string | null
  createdDate: string | null
  lastModifiedBy: string | null
  lastModifiedDate: string | null
  latestCommitDate: string | null
  points: number | null
  promotionTestLevel: string | null
  promoteChange: boolean | null
  promoteAndDeploy: boolean | null
  hasApexCode: boolean | null
  minimumApexCodeCoverage: number | null
  pipelineActive: boolean | null
  pipelineBlockCommits: boolean | null
  excludedFromCbm: boolean | null
  acceptanceCriteria: string | null
  functionalRequirementsMarkdown: string | null
  technicalSpecificationsMarkdown: string | null
  customFields: CopadoCustomFieldValue[]
  highlights: Record<string, string>
  aheadBehind: CopadoAheadBehind | null
  testResult: CopadoTestResult | null
  rawPreview: string
  fetchedAt: number
}

export type CopadoWorkSummary = {
  id: string
  name: string
  title: string
  status: string
  projectName: string | null
  releaseName: string | null
  assigneeName: string | null
  teamName: string | null
  baseBranch: string | null
  recordType: string | null
}

export type CopadoWorkStatus = {
  summary: string
  state: string | null
  executionId: string | null
  rawPreview: string
  fetchedAt: number
}

export type ActiveWorkspaceInfo = {
  workspaceId: string | null
  name: string
  branch: string | null
  path: string | null
  hostId: string | null
  isLocal: boolean
}

export type BranchMatch = {
  storyId: string | null
  source: 'override' | 'branch' | 'none'
  regexError?: string
}

export type WorktreeStoryRow = {
  workspaceId: string
  workspaceName: string
  projectName: string | null
  branch: string | null
  hostId: string | null
  isLocal: boolean
  storyId: string | null
  matchSource: 'override' | 'branch' | 'none'
  storyTitle: string | null
  storyStatus: string | null
  releaseName: string | null
  agentState: string | null
  fetchedAt: number | null
  error: CopadoError | null
}

export type ProjectOption = {
  id: string
  name: string
  hostId: string | null
  path: string
}

export type CliActionKind = 'status' | 'publish-dry-run' | 'publish' | 'test' | 'submit'

export type ActiveStoryResponse = {
  workspace: ActiveWorkspaceInfo | null
  match: BranchMatch
  story: CopadoWorkItem | null
  error: CopadoError | null
  copadoOrgUrl: string
  branchPrefix: string
  canRename: boolean
  canRunTerminal: boolean
  updatedAt: number
}

export type AllWorktreesResponse = {
  rows: WorktreeStoryRow[]
  updatedAt: number
  truncated: boolean
}

export type BacklogResponse = {
  items: CopadoWorkSummary[]
  projects: ProjectOption[]
  linkedWorkspacesByStory: Record<string, { workspaceId: string; workspaceName: string }>
  branchPrefix: string
  error: CopadoError | null
  updatedAt: number
}

declare module 'orca' {
  interface PluginRequests {
    'copado.getActive': {
      input: { forceRefresh?: boolean }
      output: ActiveStoryResponse
    }
    'copado.getAllWorktrees': {
      input: { forceRefresh?: boolean }
      output: AllWorktreesResponse
    }
    'copado.getBacklog': {
      input: {
        forceRefresh?: boolean
        assignedToMe?: boolean
        status?: string
        projectName?: string
      }
      output: BacklogResponse
    }
    'copado.linkWorkspace': {
      input: { workspaceId: string; storyId: string }
      output: ActiveStoryResponse
    }
    'copado.unlinkWorkspace': {
      input: { workspaceId: string }
      output: ActiveStoryResponse
    }
    'copado.openWorkspace': {
      input: { workspaceId: string }
      output: { opened: boolean }
    }
    'copado.renameWorkspace': {
      input: { workspaceId: string; storyId?: string }
      output: { name: string }
    }
    'copado.createWorktree': {
      input: {
        projectId: string
        hostId?: string | null
        storyName: string
        title?: string
        baseBranch?: string | null
        branchSlug?: string
      }
      output: { workspaceId: string; branch: string }
    }
    'copado.runCliAction': {
      input: { workspaceId: string; action: CliActionKind }
      output: { terminalId: string; command: string }
    }
    'copado.fetchWorkStatus': {
      input: { workspaceId: string }
      output: { workStatus: CopadoWorkStatus | null; error: CopadoError | null }
    }
  }

  interface PluginPanelEvents {
    'copado.activeChanged': ActiveStoryResponse
    'copado.worktreesUpdated': { updatedAt: number; count: number }
  }
}
