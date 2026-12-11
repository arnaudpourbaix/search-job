import { ActionIcon, Group, Text } from '@mantine/core'
import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react'

export function YearSelect({ year, onChange }: { year: number; onChange: (y: number) => void }) {
  return (
    <Group gap={4} wrap="nowrap">
      <ActionIcon variant="subtle" aria-label="Année précédente" onClick={() => onChange(year - 1)}>
        <IconChevronLeft size={18} />
      </ActionIcon>
      <Text fw={600} w={48} ta="center">
        {year}
      </Text>
      <ActionIcon variant="subtle" aria-label="Année suivante" onClick={() => onChange(year + 1)}>
        <IconChevronRight size={18} />
      </ActionIcon>
    </Group>
  )
}
