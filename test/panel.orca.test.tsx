import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from '../src/panel'
import type { ActiveStoryResponse } from '../src/protocol'

const MOCK_ACTIVE: ActiveStoryResponse = {
  workspace: {
    workspaceId: 'wt-1',
    name: 'US-0635828',
    branch: 'feature/US-0635828-jwt-auth',
    path: '/repo/cicd-gateway',
    hostId: 'local',
    isLocal: true
  },
  match: { storyId: 'US-0635828', source: 'branch' },
  story: {
    id: 'a16P70000072TzZIAU',
    name: 'US-0635828',
    title: '[Gateway] Authorize dev org credentials with JWT and emailed code',
    status: 'Released',
    recordType: 'User Story',
    externalId: null,
    project: 'a0wP7000003UATFIA4',
    projectName: 'CICD Gateway',
    team: null,
    teamName: 'Copado Labs',
    theme: null,
    themeName: null,
    releaseId: null,
    releaseName: 'CICD 3.0 Services 1.49',
    releaseBaseBranch: null,
    releaseProject: null,
    baseBranch: 'main',
    sourceEnvironment: null,
    pipelineId: null,
    epic: null,
    feature: null,
    assignee: null,
    assigneeName: 'Ricardo Tapia Mancera',
    owner: 'Ricardo Tapia Mancera',
    ownerId: null,
    createdBy: null,
    createdDate: null,
    lastModifiedBy: null,
    lastModifiedDate: null,
    latestCommitDate: null,
    points: 0,
    promotionTestLevel: 'NoTestRun',
    promoteChange: false,
    promoteAndDeploy: false,
    hasApexCode: false,
    minimumApexCodeCoverage: 75,
    pipelineActive: false,
    pipelineBlockCommits: false,
    excludedFromCbm: false,
    acceptanceCriteria: '6-digit code emailed and verified',
    functionalRequirementsMarkdown: '## Summary\n\nJWT dev org auth.',
    technicalSpecificationsMarkdown: null,
    customFields: [{ apiName: 'Lead_Time__c', label: 'Lead Time', type: 'double', value: '13.73' }],
    highlights: { Lead_Time__c: '13.73' },
    aheadBehind: null,
    testResult: null,
    rawPreview: '{"name":"US-0635828"}',
    fetchedAt: Date.now()
  },
  error: null,
  copadoOrgUrl: 'https://copado.lightning.force.com',
  branchPrefix: 'feature/',
  canRename: true,
  canRunTerminal: true,
  updatedAt: Date.now()
}

test('renders matched Copado story with zero errors or refusals', async () => {
  const host = mockHost({
    requests: {
      'copado.getActive': MOCK_ACTIVE
    }
  })
  const view = await mount(panel, { host })
  assert.ok(view.find({ text: /US-0635828/ }))
  assert.ok(view.find({ text: /Released/ }))
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})
