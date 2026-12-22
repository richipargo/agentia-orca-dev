export const SAMPLE_STORY_JSON = {
  result: {
    lastModifiedDate: '2026-12-09T09:36:24Z',
    lastModifiedBy: 'Fran Núñez Sánchez',
    lastModifiedById: '0050N000007Zoq1QAC',
    createdDate: '2026-11-25T16:10:15Z',
    createdBy: 'Ricardo Tapia Mancera',
    createdById: '0055p00000AtCcwAAF',
    acceptanceCriteria:
      'POST .../credentials/{cred}/jwt-authorization -> check dev org user inbox -> 6-digit code emailed; POST .../jwt-authorization/verify {"code"} -> 200 with jobId and credential validated',
    assignee: '0055p00000AtCcwAAF',
    excludedFromCbm: false,
    functionalRequirements:
      '<h2>Summary</h2>\n<p>Expose the classic backend two-step dev org JWT authorization in the CICD Gateway so a client can authorize an environment credential (<code>copado__Org__c</code>) with JWT Bearer, confirmed by a six-digit code emailed to the dev org user.</p>\n<h2>Endpoints</h2>\n<h3>1. Request code</h3>\n<p><code>POST /environments/{environmentIdOrName}/credentials/{credentialId}/jwt-authorization</code></p>\n<pre><code>{ &quot;username&quot;: &quot;dev.user@example.com&quot;, &quot;sandbox&quot;: false, &quot;eca&quot;: false }</code></pre>\n<ul><li><code>username</code> is required (blank is rejected with 422). <code>sandbox</code> and <code>eca</code> default to false.</li><li><code>credentialId</code> must be the Salesforce Id of the <code>copado__Org__c</code> record; names are not resolved.</li><li>Tests the JWT login against the dev org and emails a six-digit code to the dev org user. Nothing is saved.</li><li>Response: <code>204 No Content</code>.</li></ul>\n<h3>2. Verify code</h3>\n<p><code>POST /environments/{environmentIdOrName}/credentials/{credentialId}/jwt-authorization/verify</code></p>\n<pre><code>{ &quot;code&quot;: &quot;318204&quot; }</code></pre>\n<ul><li><code>code</code> must be exactly six digits; anything else is rejected with 422 before calling the backend.</li><li>On success the backend saves the OAuth session and updates the credential (username, signature, validated date).</li><li>Response: <code>204 No Content</code>.</li></ul>\n<h2>Errors</h2>\n<ul><li>ENV-032 (400): verification code invalid, expired, or already used.</li><li>ENV-033 (429): too many failed attempts for this dev org (backend lockout).</li><li>ENV-034 (503): authorization temporarily unavailable.</li><li>ENV-035 (502): any other failure; generic on purpose so the cause does not leak.</li><li>ENV-036 (501): off-package organizations are not supported.</li></ul>\n<h2>Out of scope</h2>\n<ul><li>Governance org authorization (<code>/auth/govOrg</code>) and bulk JWT sync.</li><li>Off-package (Agentia) credentials.</li></ul>',
    ownerId: '0055p00000AtCcwAAF',
    promoteAndDeploy: false,
    promoteChange: false,
    promotionTestLevel: 'NoTestRun',
    project: 'a0wP7000003UATFIA4',
    recordType: 'User Story',
    releaseId: 'a0zP700000IKe5OIAT',
    status: 'Released',
    team: 'a3n5p000000fKCoAAM',
    technicalSpecifications:
      '<h2>Implementation</h2>\n<p>Slice: <code>domains/corpus/v1/environments</code>.</p>\n<ul><li><strong>Router:</strong> two routes in <code>api/router.py</code> returning <code>204 No Content</code>; schemas <code>RequestCredentialJwtCodeRequest</code> and <code>VerifyCredentialJwtCodeRequest</code>.</li><li><strong>Use case:</strong> <code>ValidateEnvironmentCredentialUseCase.request_jwt_code</code> and <code>verify_jwt_code</code> pass the credential id from the request straight to the repository (no credential lookup) and raise ENV-036 for off-package orgs via <code>current_org_kind()</code>.</li><li><strong>Repository:</strong> <code>repositories/credential_jwt_authorization/</code> with <code>abstract.py</code>, <code>factory.py</code> and <code>classic_backend/</code>.</li><li><strong>Classic backend:</strong> <code>ClassicBackendService.request_dev_org_jwt_code</code> → <code>POST /json/v1/auth/devOrg</code>; <code>verify_dev_org_jwt_code</code> → <code>POST /json/v1/auth/devOrg/verify</code> (body field <code>otp</code>). Both use <code>log_payload=False</code>. <code>_call</code> now accepts an <code>error_handler</code>.</li><li><strong>Error mapping:</strong> backend 429 → ENV-033, 503 → ENV-034; on verify, 400 → ENV-032 and 500 → ENV-037 (code accepted and consumed, request a new code); anything else → ENV-035. A 2xx without <code>success: true</code> is ENV-035. Specific causes (no email, user not pre-authorized, Copado org not authorized, identity changed) are only in backend logs and are not distinguishable over HTTP.</li><li><strong>Job id:</strong> not returned to the caller; the repository logs the backend <code>jobId</code> (success and failure) for support correlation.</li><li>Caller scope (<code>orgId</code>, <code>userId</code>, <code>token2</code>) comes from the existing classic backend base headers.</li><li>Japanese translations added for ENV-032..ENV-037.</li></ul>\n<h2>Tests</h2>\n<ul><li><code>environments/tests/unit/test_credential_jwt_authorization.py</code>: use case pass-through, off-package rejection, status mapping, username and code validation, routes.</li><li><code>infrastructure/classic_backend/tests/unit/test_service_classic_backend.py</code>: endpoint, payload and no-logging for both backend calls.</li></ul>',
    theme: 'a495p000004trq8AAA',
    title: '[Gateway] Authorize dev org credentials with JWT and emailed code',
    id: 'a16P70000072TzZIAU',
    name: 'US-0635828',
    recordTypeId: '012b0000000kKQhAAM',
    owner: 'Ricardo Tapia Mancera',
    latestCommitDate: '2026-11-26T12:57:59Z',
    hasApexCode: false,
    minimumApexCodeCoverage: 75,
    pipelineActive: false,
    pipelineBlockCommits: false,
    points: 0,
    projectName: 'CICD Gateway',
    releaseBaseBranch: '67d3kd1bpu45o32nm8rdh99u34',
    releaseProject: 'a0wP7000001KAyjIAG',
    assigneeName: 'Ricardo Tapia Mancera',
    releaseName: 'CICD 3.0 Services 1.49 08-Dec-2026 🇪🇸🇮🇳🇺🇸',
    externalId: '',
    themeName: '[Engineering] New product/feature development',
    teamName: 'Copado Labs',
    customFields: [
      {
        apiName: 'Documentation__c',
        label: 'Documentation',
        type: 'textarea',
        updateable: true,
        value: null,
        displayValue: null
      },
      {
        apiName: 'Documentation_Completed__c',
        label: 'Documentation Status',
        type: 'picklist',
        updateable: true,
        options: [
          { value: 'Required', label: 'Required' },
          { value: 'Completed', label: 'Completed' }
        ],
        value: null,
        displayValue: null
      },
      {
        apiName: 'US_Power_of_One__c',
        label: 'US Power of One',
        type: 'double',
        value: 1,
        displayValue: 1,
        updateable: false
      },
      {
        apiName: 'Lead_Time_End_Date__c',
        label: 'Lead Time End Date',
        type: 'datetime',
        value: '2026-12-09T09:36:23.000+0000',
        displayValue: '2026-12-09T09:36:23.000+0000',
        updateable: true
      },
      {
        apiName: 'Lead_Time_Start_Date__c',
        label: 'Lead Time Start Date',
        type: 'datetime',
        value: '2026-11-25T16:10:14.000+0000',
        displayValue: '2026-11-25T16:10:14.000+0000',
        updateable: true
      },
      {
        apiName: 'Lead_Time__c',
        label: 'Lead Time',
        type: 'double',
        value: 13.73,
        displayValue: 13.73,
        updateable: false
      },
      {
        apiName: 'Time_to_Recover__c',
        label: 'Time to Recover',
        type: 'double',
        value: 13.73,
        displayValue: 13.73,
        updateable: false
      },
      {
        apiName: 'Type_of_resolution__c',
        label: 'Type of resolution',
        type: 'picklist',
        value: 'Draft',
        displayValue: 'Draft',
        updateable: true,
        options: [
          { value: 'Draft', label: 'Draft' },
          { value: 'Bug', label: 'Bug' }
        ]
      },
      {
        apiName: 'Reproduced_in_Test_Org__c',
        label: 'Reproduced in Test Org',
        type: 'boolean',
        value: false,
        displayValue: false,
        updateable: true
      },
      {
        apiName: 'cmcSf__Apex_Test_Level__c',
        label: 'Apex Test Level',
        type: 'picklist',
        value: 'No Test Run',
        displayValue: 'No Test Run',
        updateable: true,
        options: [
          { value: 'No Test Run', label: 'No Test Run' },
          { value: 'Run Local Tests', label: 'Run Local Tests' }
        ]
      },
      {
        apiName: 'Date_Released__c',
        label: 'Date Released',
        type: 'date',
        value: '2026-12-09',
        displayValue: '2026-12-09',
        updateable: false
      },
      {
        apiName: 'Release_Name__c',
        label: 'Release Name',
        type: 'string',
        value: 'CICD 3.0 Services 1.49 08-Dec-2026 🇪🇸🇮🇳🇺🇸',
        displayValue: 'CICD 3.0 Services 1.49 08-Dec-2026 🇪🇸🇮🇳🇺🇸',
        updateable: false
      },
      {
        apiName: 'Effort_Weight__c',
        label: 'Effort Weight',
        type: 'double',
        value: 1,
        displayValue: 1,
        updateable: false
      }
    ]
  },
  status: 0,
  transactionId: '01a29d18-deca-7416-8f2a-54344416f3a4'
}

export const SAMPLE_WORK_LIST_JSON = {
  result: [
    {
      id: 'a16P70000072TzZIAU',
      name: 'US-0635828',
      title: '[Gateway] Authorize dev org credentials with JWT and emailed code',
      status: 'Released',
      projectName: 'CICD Gateway',
      releaseName: 'CICD 3.0 Services 1.49 08-Dec-2026 🇪🇸🇮🇳🇺🇸',
      assigneeName: 'Ricardo Tapia Mancera',
      teamName: 'Copado Labs',
      baseBranch: 'main',
      recordType: 'User Story'
    },
    {
      id: 'a16P70000088888IAU',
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
  status: 0
}

export const SAMPLE_WORK_STATUS_JSON = {
  result: {
    status: 'Completed',
    executionId: 'exec-12345',
    message: 'Validation succeeded'
  },
  status: 0
}
