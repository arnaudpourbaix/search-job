import { Anchor, Group, Text, Tooltip } from '@mantine/core'
import { IconMapPin, IconTrain } from '@tabler/icons-react'
import { formatMinutes, mapsSearchUrl, transitUrl, useHomeAddress, useHomeName } from '../maps.ts'

/**
 * Lieu ou adresse : ouvre Google Maps, avec un lien d'itinéraire en transports en
 * commun depuis l'adresse de départ des paramètres, et sa durée si elle est connue.
 */
export function PlaceLink({
  place,
  size = 'sm',
  transitMinutes = null,
}: {
  place: string
  size?: 'xs' | 'sm'
  /** Trajet calculé depuis l'adresse de départ, en minutes. */
  transitMinutes?: number | null
}) {
  const home = useHomeAddress()
  const homeName = useHomeName()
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
      <Tooltip
        label={
          home
            ? `En transports en commun depuis ${homeName}, un matin de semaine`
            : 'En transports en commun depuis ta position (adresse de départ réglable dans les paramètres)'
        }
        multiline
        maw={280}
        withArrow
      >
        <Anchor
          href={transitUrl(place, home)}
          target="_blank"
          rel="noreferrer"
          size={size}
          c="dimmed"
          style={{ whiteSpace: 'nowrap' }}
        >
          <IconTrain size={iconSize} style={{ verticalAlign: -2 }} />{' '}
          {transitMinutes === null ? (
            'Itinéraire'
          ) : (
            <>
              <Text span inherit fw={600} c="var(--mantine-color-text)">
                {formatMinutes(transitMinutes)}
              </Text>{' '}
              · Itinéraire
            </>
          )}
        </Anchor>
      </Tooltip>
    </Group>
  )
}
