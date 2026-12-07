import { AppShell, Badge, Burger, Group, NavLink, Title } from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import {
  IconBriefcase,
  IconAddressBook,
  IconBuildingSkyscraper,
  IconFlag,
  IconLayoutDashboard,
  IconLayoutKanban,
  IconRadar,
  IconSettings,
} from '@tabler/icons-react'
import { NavLink as RouterNavLink, Outlet } from 'react-router'
import { useCaptureCounts } from '../captures.ts'
import { CampaignSelect } from '../components/CampaignSelect.tsx'
import { NotificationBell } from '../components/NotificationBell.tsx'
import { UserMenu } from '../components/UserMenu.tsx'

const links = [
  { to: '/', label: 'Tableau de bord', icon: IconLayoutDashboard },
  { to: '/pistes', label: 'Pistes', icon: IconBriefcase },
  { to: '/reperages', label: 'Repérages', icon: IconRadar },
  { to: '/pipeline', label: 'Pipeline', icon: IconLayoutKanban },
  { to: '/contacts', label: 'Contacts', icon: IconAddressBook },
  { to: '/entreprises', label: 'Entreprises', icon: IconBuildingSkyscraper },
  { to: '/campagnes', label: 'Campagnes', icon: IconFlag },
  { to: '/parametres', label: 'Paramètres', icon: IconSettings },
]

export function AppLayout() {
  const [opened, { toggle, close }] = useDisclosure()
  const { data: counts } = useCaptureCounts()

  return (
    <AppShell
      header={{ height: 56 }}
      navbar={{ width: 240, breakpoint: 'sm', collapsed: { mobile: !opened } }}
      padding="md"
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between" wrap="nowrap">
          <Group gap="sm" wrap="nowrap">
            <Burger opened={opened} onClick={toggle} hiddenFrom="sm" size="sm" aria-label="Menu" />
            <Title order={4} visibleFrom="xs" style={{ whiteSpace: 'nowrap' }}>
              Job Search
            </Title>
          </Group>
          <Group gap="xs" wrap="nowrap">
            <CampaignSelect />
            <NotificationBell />
            <UserMenu />
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="xs">
        {links.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            component={RouterNavLink}
            to={to}
            end={to === '/'}
            label={label}
            leftSection={<Icon size={18} />}
            rightSection={
              to === '/reperages' && counts?.inbox ? (
                <Badge size="sm" variant="light" circle={counts.inbox < 10}>
                  {counts.inbox}
                </Badge>
              ) : undefined
            }
            onClick={close}
          />
        ))}
      </AppShell.Navbar>

      <AppShell.Main>
        <Outlet />
      </AppShell.Main>
    </AppShell>
  )
}
