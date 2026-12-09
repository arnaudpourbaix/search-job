import { Group, Text, Tooltip } from '@mantine/core'
import { IconMapPin } from '@tabler/icons-react'
import { useTransitHint } from '../maps.ts'
import { TransitBadge } from './TransitBadge.tsx'

/**
 * Lieu d'une piste et temps de trajet en transports en commun depuis l'adresse de
 * départ (une ligne discrète, pour les listes et le pipeline). Trajet vers l'adresse de
 * l'entreprise si elle est saisie (`transitTo`), sinon vers le lieu. Rien sans lieu.
 */
export function PlaceSummary({
  location: announced,
  transitMinutes,
  transitTo = null,
}: {
  location: string | null
  transitMinutes: number | null
  transitTo?: string | null
}) {
  const hint = useTransitHint(transitTo)
  const location = announced ?? transitTo
  if (!location) return null
  return (
    <Group gap={8} wrap="nowrap" c="dimmed">
      <Text size="xs" lineClamp={1}>
        <IconMapPin size={12} style={{ verticalAlign: -2 }} /> {location}
      </Text>
      {transitMinutes !== null && (
        <Tooltip label={hint}>
          <div>
            <TransitBadge minutes={transitMinutes} size="xs" />
          </div>
        </Tooltip>
      )}
    </Group>
  )
}
