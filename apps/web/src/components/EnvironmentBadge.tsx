import { Badge, Box } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { api } from '../api.ts'

type Environment =
  { production: true } | { production: false; database: string; prodDatabase: boolean }

/** Titre de l'onglet tel que dans index.html. */
const BASE_TITLE = document.title

/**
 * Repère permanent hors production : liseré en haut de l'écran, pastille en bas
 * à gauche et préfixe dans le titre de l'onglet. Orange sur la base de dev,
 * rouge sur la base de production. Rien en production.
 */
export function EnvironmentBadge() {
  const { data, isError } = useQuery({
    queryKey: ['environment'],
    queryFn: () => api.get<Environment>('/environment'),
    staleTime: Infinity,
  })

  // Le serveur Vite (npm run dev) n'est jamais la production, même si l'API ne
  // répond pas encore ; un build ne s'affiche que si l'API le dit.
  const local = import.meta.env.DEV
  const env: Environment | undefined =
    data ??
    (local && isError ? { production: false, database: '?', prodDatabase: false } : undefined)
  const visible = env !== undefined && !env.production
  const prodDatabase = visible && env.prodDatabase
  const label = !visible
    ? ''
    : `${local ? 'LOCAL' : 'HORS PROD'} · base ${prodDatabase ? 'PROD' : env.database}`

  useEffect(() => {
    document.title = visible ? `[${prodDatabase ? 'PROD' : 'DEV'}] ${BASE_TITLE}` : BASE_TITLE
  }, [visible, prodDatabase])

  if (!visible) return null
  const color = prodDatabase ? 'red' : 'orange'

  return (
    <>
      <Box
        aria-hidden
        pos="fixed"
        top={0}
        left={0}
        right={0}
        h={4}
        bg={`${color}.6`}
        style={{ zIndex: 1000, pointerEvents: 'none' }}
      />
      <Badge
        color={color}
        variant="filled"
        size="lg"
        radius="sm"
        pos="fixed"
        bottom={12}
        left={12}
        title={prodDatabase ? 'Attention : modifications sur les vraies données' : undefined}
        style={{ zIndex: 1000, pointerEvents: 'none', boxShadow: 'var(--mantine-shadow-md)' }}
      >
        {label}
      </Badge>
    </>
  )
}
