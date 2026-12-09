import { Anchor, Group, Tooltip } from '@mantine/core'
import { IconMapPin, IconTrain } from '@tabler/icons-react'
import { mapsSearchUrl, transitUrl, useHomeAddress, useTransitHint } from '../maps.ts'
import { TransitBadge } from './TransitBadge.tsx'

/**
 * Lieu ou adresse : ouvre Google Maps, avec un lien d'itinéraire en transports en
 * commun depuis l'adresse de départ des paramètres, et sa durée si elle est connue.
 */
export function PlaceLink({
  place,
  size = 'sm',
  transitMinutes = null,
  transitTo = null,
}: {
  place: string
  size?: 'xs' | 'sm'
  /** Trajet calculé depuis l'adresse de départ, en minutes. */
  transitMinutes?: number | null
  /** Destination du trajet quand ce n'est pas `place` (adresse de l'entreprise). */
  transitTo?: string | null
}) {
  const home = useHomeAddress()
  const hint = useTransitHint(transitTo)
  const iconSize = size === 'xs' ? 12 : 14
  return (
    <Group gap="xs" wrap="wrap" component="span" style={{ display: 'inline-flex' }}>
      <Anchor
        href={mapsSearchUrl(place)}
        target="_blank"
        rel="noreferrer"
        size={size}
        title="Voir sur Google Maps"
      >
        <IconMapPin size={iconSize} style={{ verticalAlign: -2 }} /> {place}
      </Anchor>
      {transitMinutes !== null && (
        <Tooltip label={hint} multiline maw={280} withArrow>
          <div>
            <TransitBadge minutes={transitMinutes} size={size} />
          </div>
        </Tooltip>
      )}
      <Tooltip
        label={
          home
            ? hint
            : 'En transports en commun depuis ta position (adresse de départ réglable dans les paramètres)'
        }
        multiline
        maw={280}
        withArrow
      >
        <Anchor
          href={transitUrl(transitTo ?? place, home)}
          target="_blank"
          rel="noreferrer"
          size={size}
          c="dimmed"
          style={{ whiteSpace: 'nowrap' }}
        >
          <IconTrain size={iconSize} style={{ verticalAlign: -2 }} /> Itinéraire
        </Anchor>
      </Tooltip>
    </Group>
  )
}
