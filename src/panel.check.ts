import { defineCheck } from 'orca/testing'
import type { ActiveStoryResponse, AllWorktreesResponse, BacklogResponse, CopadoWorkItem } from './protocol'

const SAMPLE_STORY: CopadoWorkItem = {
  id: 'a16P70000072TzZIAU',
  name: 'US-0635828',
  title: '[Gateway] Authorize dev org credentials with JWT and emailed code',
  status: 'Released',
  recordType: 'User Story',
  externalId: null,
  project: 'a0wP7000003UATFIA4',
  projectName: 'CICD Gateway',
  team: 'a3n5p000000fKCoAAM',
  teamName: 'Copado Labs',
  theme: 'a495p000004trq8AAA',
  themeName: '[Engineering] New product/feature development',
  releaseId: 'a0zP700000IKe5OIAT',
  releaseName: 'CICD 3.0 Services 1.49 08-Dec-2026',
  releaseBaseBranch: '67d3kd1bpu45o32nm8rdh99u34',
  releaseProject: 'a0wP7000001KAyjIAG',
  baseBranch: null,
  sourceEnvironment: null,
  pipelineId: null,
  epic: null,
  feature: null,
  assignee: '0055p00000AtCcwAAF',
  assigneeName: 'Ricardo Tapia Mancera',
  owner: 'Ricardo Tapia Mancera',
  ownerId: '0055p00000AtCcwAAF',
  createdBy: 'Ricardo Tapia Mancera',
  createdDate: '2026-11-25T16:10:15Z',
  lastModifiedBy: 'Fran Núñez Sánchez',
  lastModifiedDate: '2026-12-09T09:36:24Z',
  latestCommitDate: '2026-11-26T12:57:59Z',
  points: 0,
  promotionTestLevel: 'NoTestRun',
  promoteChange: false,
  promoteAndDeploy: false,
  hasApexCode: false,
  minimumApexCodeCoverage: 75,
  pipelineActive: false,
  pipelineBlockCommits: false,
  excludedFromCbm: false,
  acceptanceCriteria:
    'POST .../credentials/{cred}/jwt-authorization -> check dev org user inbox -> 6-digit code emailed; POST .../jwt-authorization/verify {"code"} -> 200 with jobId and credential validated',
  functionalRequirementsMarkdown:
    '## Summary\n\nExpose the classic backend two-step dev org JWT authorization in the CICD Gateway.\n\n## Endpoints\n\n- `POST /environments/{environmentIdOrName}/credentials/{credentialId}/jwt-authorization`\n- `POST /environments/{environmentIdOrName}/credentials/{credentialId}/jwt-authorization/verify`',
  technicalSpecificationsMarkdown:
    '## Implementation\n\nSlice: `domains/corpus/v1/environments`.',
  customFields: [
    { apiName: 'Lead_Time__c', label: 'Lead Time', type: 'double', value: '13.73' },
    { apiName: 'Date_Released__c', label: 'Date Released', type: 'date', value: '2026-12-09' },
    { apiName: 'Type_of_resolution__c', label: 'Type of resolution', type: 'picklist', value: 'Draft' }
  ],
  highlights: {
    Lead_Time__c: '13.73',
    Date_Released__c: '2026-12-09',
    Type_of_resolution__c: 'Draft'
  },
  aheadBehind: { ahead: 0, behind: 1, summary: '0 ahead / 1 behind' },
  testResult: null,
  rawPreview: JSON.stringify({ id: 'a16P70000072TzZIAU', name: 'US-0635828', status: 'Released' }, null, 2),
  fetchedAt: Date.now()
}

const MATCHED_ACTIVE: ActiveStoryResponse = {
  workspace: {
    workspaceId: 'wt-1',
    name: 'US-0635828',
    branch: 'feature/US-0635828-jwt-auth',
    path: '/repo/cicd-gateway',
    hostId: 'local',
    isLocal: true
  },
  match: { storyId: 'US-0635828', source: 'branch' },
  story: SAMPLE_STORY,
  error: null,
  copadoOrgUrl: 'https://copado.lightning.force.com',
  branchPrefix: 'feature/',
  canRename: true,
  canRunTerminal: true,
  updatedAt: Date.now()
}

const UNMATCHED_ACTIVE: ActiveStoryResponse = {
  workspace: {
    workspaceId: 'wt-2',
    name: 'main',
    branch: 'main',
    path: '/repo/cicd-gateway',
    hostId: 'local',
    isLocal: true
  },
  match: { storyId: null, source: 'none' },
  story: null,
  error: null,
  copadoOrgUrl: '',
  branchPrefix: 'feature/',
  canRename: false,
  canRunTerminal: true,
  updatedAt: Date.now()
}

const WORKTREES: AllWorktreesResponse = {
  rows: [
    {
      workspaceId: 'wt-1',
      workspaceName: 'US-0635828: JWT Auth',
      projectName: 'cicd-gateway',
      branch: 'feature/US-0635828-jwt-auth',
      hostId: 'local',
      isLocal: true,
      storyId: 'US-0635828',
      matchSource: 'branch',
      storyTitle: SAMPLE_STORY.title,
      storyStatus: 'Released',
      releaseName: SAMPLE_STORY.releaseName,
      agentState: 'working',
      fetchedAt: Date.now(),
      error: null
    },
    {
      workspaceId: 'wt-2',
      workspaceName: 'main',
      projectName: 'cicd-gateway',
      branch: 'main',
      hostId: 'local',
      isLocal: true,
      storyId: null,
      matchSource: 'none',
      storyTitle: null,
      storyStatus: null,
      releaseName: null,
      agentState: 'inactive',
      fetchedAt: null,
      error: null
    }
  ],
  updatedAt: Date.now(),
  truncated: false
}

const BACKLOG: BacklogResponse = {
  items: [
    {
      id: 'a16P70000072TzZIAU',
      name: 'US-0635828',
      title: SAMPLE_STORY.title,
      status: 'Released',
      projectName: 'CICD Gateway',
      releaseName: SAMPLE_STORY.releaseName,
      assigneeName: 'Ricardo Tapia Mancera',
      teamName: 'Copado Labs',
      baseBranch: 'main',
      recordType: 'User Story'
    },
    {
      id: 'a16P70000099999IAU',
      name: 'US-0636100',
      title: 'Add webhook retries for gateway callbacks',
      status: 'In Progress',
      projectName: 'CICD Gateway',
      releaseName: null,
      assigneeName: 'Ricardo Tapia Mancera',
      teamName: 'Copado Labs',
      baseBranch: 'main',
      recordType: 'User Story'
    }
  ],
  projects: [{ id: 'proj-1', name: 'cicd-gateway', hostId: 'local', path: '/repo/cicd-gateway' }],
  linkedWorkspacesByStory: {
    'US-0635828': { workspaceId: 'wt-1', workspaceName: 'US-0635828: JWT Auth' }
  },
  branchPrefix: 'feature/',
  error: null,
  updatedAt: Date.now()
}

export default defineCheck({
  'matched-story': {
    requests: {
      'copado.getActive': MATCHED_ACTIVE,
      'copado.getAllWorktrees': WORKTREES,
      'copado.getBacklog': BACKLOG
    }
  },
  'unmatched-branch': {
    requests: {
      'copado.getActive': UNMATCHED_ACTIVE,
      'copado.getAllWorktrees': WORKTREES,
      'copado.getBacklog': BACKLOG
    }
  },
  'all-worktrees': {
    requests: {
      'copado.getActive': MATCHED_ACTIVE,
      'copado.getAllWorktrees': WORKTREES,
      'copado.getBacklog': BACKLOG
    }
  },
  backlog: {
    requests: {
      'copado.getActive': MATCHED_ACTIVE,
      'copado.getAllWorktrees': WORKTREES,
      'copado.getBacklog': BACKLOG
    }
  },
  'auth-error': {
    requests: {
      'copado.getActive': {
        ...UNMATCHED_ACTIVE,
        match: { storyId: 'US-0635828', source: 'branch' },
        error: {
          code: 'AUTH_REQUIRED',
          message: 'Copado Agentia CLI authentication is required or expired.',
          hint: 'Run the command below in a terminal to store your Copado CI/CD API key in the OS keychain.',
          command: 'agentia auth set --cicd <api-key> --region <region>'
        }
      }
    }
  },
  'cli-missing': {
    requests: {
      'copado.getActive': {
        ...UNMATCHED_ACTIVE,
        match: { storyId: 'US-0635828', source: 'branch' },
        error: {
          code: 'CLI_NOT_FOUND',
          message: 'Could not find the Agentia CLI executable.',
          hint: 'Install @copado/agentia-cli globally or configure the "Agentia CLI path" setting.',
          command: 'npm install -g @copado/agentia-cli@latest'
        }
      }
    }
  }
})
