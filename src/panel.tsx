import {
  Callout,
  IconButton,
  Row,
  Stack,
  Tab,
  Tabs,
  Text,
  on,
  plugin,
  read,
  set,
  type PanelContext
} from 'orca'
import {
  actionFeedback,
  activeState,
  activeTab,
  loadActive,
  loadAllWorktrees,
  switchTab,
  worktreesLoaded,
  type PanelTabId
} from './state'
import { BacklogTabView } from './views/backlog-tab'
import { CurrentStoryView } from './views/current-story'
import { WorktreesTabView } from './views/worktrees-tab'

export function setup(ctx: PanelContext): void {
  ctx.subscriptions.push(
    plugin.on('copado.activeChanged', (payload) => {
      set(activeState, payload)
    }),
    plugin.on('copado.worktreesUpdated', () => {
      if (read(activeTab) === 'worktrees' || read(worktreesLoaded)) {
        void loadAllWorktrees(false)
      }
    }),
    on('workspace.changed', () => {
      void loadActive(false)
    })
  )
  void loadActive(false)
}

export default function Panel() {
  const tab = read(activeTab)
  const feedback = read(actionFeedback)
  const active = read(activeState)

  return (
    <Stack gap="sm">
      {feedback ? (
        <Callout tone={feedback.tone} title={feedback.message}>
          <Row justify="end">
            <IconButton
              icon="close"
              label="Dismiss message"
              size="xs"
              variant="ghost"
              onPress={() => set(actionFeedback, null)}
            />
          </Row>
        </Callout>
      ) : null}

      <Tabs
        label="Copado Work Tracker views"
        value={tab}
        onChange={(value) => switchTab(value as PanelTabId)}
      >
        <Tab value="current" label="Current" icon="branch">
          <CurrentStoryView data={active} />
        </Tab>
        <Tab value="worktrees" label="Worktrees" icon="layers">
          <WorktreesTabView />
        </Tab>
        <Tab value="backlog" label="Backlog" icon="package">
          <BacklogTabView />
        </Tab>
      </Tabs>

      <Text size="xs" muted>
        Powered by Copado Agentia CLI
      </Text>
    </Stack>
  )
}
