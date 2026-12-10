import { Badge } from '@mantine/core'
import { IconTrain } from '@tabler/icons-react'
import { formatMinutes, transitColor } from '../maps.ts'

/**
 * Temps de trajet en pastille pleine : vert jusqu'à 15 min, jaune jusqu'à 30, rouge
 * au-delà (couleurs bien distinctes, texte contrasté).
 */
export function TransitBadge({
  minutes,
  size = 'sm',
}: {
  minutes: number
  size?: 'xs' | 'sm' | 'md'
}) {
  return (
    <Badge
      size={size}
      variant="filled"
      color={transitColor(minutes)}
      autoContrast
      radius="sm"
      leftSection={<IconTrain size={size === 'xs' ? 11 : size === 'md' ? 14 : 13} />}
      style={{ textTransform: 'none', flexShrink: 0 }}
    >
      {formatMinutes(minutes)}
    </Badge>
  )
}
