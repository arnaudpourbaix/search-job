import { Group, Text, Tooltip } from '@mantine/core'
import { IconMapPin, IconTrain } from '@tabler/icons-react'
import { formatMinutes, transitColor, useTransitHint } from '../maps.ts'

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
          <Text
            size="xs"
            fw={600}
            c={transitColor(transitMinutes)}
            style={{ whiteSpace: 'nowrap' }}
          >
            <IconTrain size={12} style={{ verticalAlign: -2 }} /> {formatMinutes(transitMinutes)}
          </Text>
        </Tooltip>
      )}
    </Group>
  )
}
