import {
  ActionIcon,
  Button,
  Group,
  Modal,
  Select,
  Text,
  Tooltip,
  type ComboboxItem,
  type ComboboxParsedItem,
  type OptionsFilter,
} from '@mantine/core'
import { IconPencil, IconPlus } from '@tabler/icons-react'
import { useState, type MouseEvent, type ReactNode } from 'react'
import { normalizeSearch } from '../contacts.ts'
import { useCompanies } from '../queries.ts'
import type { Company } from '../types.ts'
import { CompanyForm } from './CompanyForm.tsx'

type Option = ComboboxItem & { details: string | null }

const toOption = (c: Company): Option => ({
  value: String(c.id),
  label: c.name,
  details: c.intermediaryType,
})

/** Intermédiaires connus (type renseigné, ou déjà intermédiaire d'une piste) d'abord. */
function intermediaryOptions(companies: Company[]) {
  const isIntermediary = (c: Company) =>
    c.intermediaryType !== null || c.opportunities.some((o) => o.role === 'INTERMEDIARY')
  return [
    { group: 'Intermédiaires', items: companies.filter(isIntermediary).map(toOption) },
    {
      group: 'Autres entreprises',
      items: companies.filter((c) => !isIntermediary(c)).map(toOption),
    },
  ].filter((g) => g.items.length)
}

/** Recherche sur le nom, sans accents. */
const filter: OptionsFilter = ({ options, search }) => {
  const q = normalizeSearch(search)
  const match = (o: ComboboxParsedItem) => 'label' in o && normalizeSearch(o.label).includes(q)
  return options
    .map((o) => ('group' in o ? { ...o, items: o.items.filter(match) } : o))
    .filter((o) => ('group' in o ? o.items.length > 0 : match(o)))
}

const renderOption = ({ option }: { option: ComboboxItem }) => {
  const { details } = option as Option
  return (
    <div>
      <Text size="sm">{option.label}</Text>
      {details && (
        <Text size="xs" c="dimmed">
          {details}
        </Text>
      )}
    </div>
  )
}

/** Garde le focus (et le texte tapé) dans le champ pendant le clic sur un bouton. */
const keepFocus = (e: MouseEvent) => e.preventDefault()

/**
 * Choix d'une entreprise existante, avec sa fiche de création (ou de modification) dans
 * une fenêtre par-dessus le formulaire en cours.
 */
export function CompanySelect({
  value,
  onChange,
  intermediary = false,
  label,
  description,
  placeholder,
  error,
  autoFocus,
}: {
  value: number | null
  onChange: (company: Company | null) => void
  /** Choix d'un intermédiaire : ceux déjà connus sont proposés en premier. */
  intermediary?: boolean
  label: string
  description?: string
  placeholder?: string
  error?: ReactNode
  autoFocus?: boolean
}) {
  const { data: companies = [] } = useCompanies()
  const [search, setSearch] = useState('')
  /** Fiche ouverte : création (avec le nom tapé) ou modification de l'entreprise choisie. */
  const [editing, setEditing] = useState<{ company?: Company; name?: string } | null>(null)

  const selected = companies.find((c) => c.id === value)
  const close = () => setEditing(null)
  // Le texte affiché n'est un nouveau nom que s'il n'est pas celui de l'entreprise choisie.
  const typed = search.trim() === selected?.name ? '' : search.trim()
  const openCreate = () => setEditing({ name: typed })

  return (
    <>
      <Group gap={4} wrap="nowrap" align="flex-end">
        <Select
          style={{ flex: 1, minWidth: 0 }}
          label={label}
          description={description}
          placeholder={placeholder}
          error={error}
          data-autofocus={autoFocus || undefined}
          data={intermediary ? intermediaryOptions(companies) : companies.map(toOption)}
          value={value === null ? null : String(value)}
          onChange={(v) => onChange(companies.find((c) => String(c.id) === v) ?? null)}
          searchable
          searchValue={search}
          onSearchChange={setSearch}
          filter={filter}
          renderOption={renderOption}
          nothingFoundMessage={
            typed ? (
              <Button
                size="compact-sm"
                variant="subtle"
                leftSection={<IconPlus size={14} />}
                onMouseDown={keepFocus}
                onClick={openCreate}
              >
                Ajouter « {typed} »
              </Button>
            ) : (
              'Aucune entreprise'
            )
          }
          clearable
        />
        {selected && (
          <Tooltip label={`Modifier ${selected.name}`}>
            <ActionIcon
              variant="default"
              size="input-sm"
              aria-label={`Modifier ${selected.name}`}
              onClick={() => setEditing({ company: selected })}
            >
              <IconPencil size={16} />
            </ActionIcon>
          </Tooltip>
        )}
        <Tooltip label={intermediary ? 'Ajouter un intermédiaire' : 'Ajouter une entreprise'}>
          <ActionIcon
            variant="default"
            size="input-sm"
            aria-label={intermediary ? 'Ajouter un intermédiaire' : 'Ajouter une entreprise'}
            onMouseDown={keepFocus}
            onClick={openCreate}
          >
            <IconPlus size={16} />
          </ActionIcon>
        </Tooltip>
      </Group>
      {/* Fenêtre propre au champ : celles de @mantine/modals se remplacent l'une l'autre,
          ce qui viderait le formulaire de contact en cours. */}
      <Modal
        opened={editing !== null}
        onClose={close}
        title={
          editing?.company
            ? `Modifier ${editing.company.name}`
            : intermediary
              ? 'Nouvel intermédiaire'
              : 'Nouvelle entreprise'
        }
        zIndex={210}
      >
        <CompanyForm
          company={editing?.company}
          initialName={editing?.name}
          onCancel={close}
          onSaved={(c) => {
            close()
            onChange(c)
          }}
        />
      </Modal>
    </>
  )
}
