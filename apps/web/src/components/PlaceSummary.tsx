import { Group, Text, Tooltip } from '@mantine/core'
import { IconMapPin, IconTrain } from '@tabler/icons-react'
import { formatMinutes } from '../maps.ts'

/**
 * Lieu d'une piste et temps de trajet en transports en commun depuis l'adresse de
 * départ (une ligne discrète, pour les listes et le pipeline). Rien sans lieu.
 */
export function PlaceSummary({
  location,
  transitMinutes,
}: {
  location: string | null
  transitMinutes: number | null
}) {
  if (!location) return null
  return (
    <Group gap={8} wrap="nowrap" c="dimmed">
      <Text size="xs" lineClamp={1}>
        <IconMapPin size={12} style={{ verticalAlign: -2 }} /> {location}
      </Text>
      {transitMinutes !== null && (
        <Tooltip label="En transports en commun depuis ton adresse de départ, un matin de semaine">
          <Text size="xs" fw={600} style={{ whiteSpace: 'nowrap' }}>
            <IconTrain size={12} style={{ verticalAlign: -2 }} /> {formatMinutes(transitMinutes)}
          </Text>
        </Tooltip>
      )}
    </Group>
  )
}
