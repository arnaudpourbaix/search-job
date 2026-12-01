import { Button, Group, Select, Stack, Textarea, TextInput } from '@mantine/core'
import { useForm } from '@mantine/form'
import { IconCheck } from '@tabler/icons-react'
import { useCompanyMutations } from '../companies.ts'
import { useRefLists } from '../queries.ts'
import type { Company } from '../types.ts'

type Values = { name: string; address: string; intermediaryType: string | null; notes: string }

export function CompanyForm({
  company,
  initialName = '',
  onSaved,
  onCancel,
}: {
  /** Entreprise modifiée ; absente pour une création. */
  company?: Company
  /** Nom proposé pour une création (texte tapé dans la liste). */
  initialName?: string
  onSaved: (c: Company) => void
  onCancel: () => void
}) {
  const { create, update } = useCompanyMutations()
  const { data: lists } = useRefLists()
  const form = useForm<Values>({
    initialValues: {
      name: company?.name ?? initialName,
      address: company?.address ?? '',
      intermediaryType: company?.intermediaryType ?? null,
      notes: company?.notes ?? '',
    },
    validate: { name: (v) => (v.trim() ? null : 'Nom obligatoire') },
  })

  // Un type retiré de la liste (paramètres) reste affiché sur l'entreprise qui le porte.
  const types = lists?.INTERMEDIARY_TYPE ?? []
  const current = company?.intermediaryType
  const typeOptions = current && !types.includes(current) ? [...types, current] : types

  const submit = (v: Values) => {
    const body = {
      name: v.name.trim(),
      address: v.address.trim() || null,
      intermediaryType: v.intermediaryType,
      notes: v.notes.trim() || null,
    }
    if (company) update.mutate({ id: company.id, ...body }, { onSuccess: onSaved })
    else create.mutate(body, { onSuccess: onSaved })
  }

  return (
    <form
      onSubmit={(e) => {
        // Ouverte depuis un autre formulaire (piste, contact), elle ne doit pas le valider.
        e.stopPropagation()
        form.onSubmit(submit)(e)
      }}
      autoComplete="off"
    >
      <Stack gap="sm">
        <TextInput
          label="Nom"
          withAsterisk
          data-autofocus
          autoComplete="off"
          {...form.getInputProps('name')}
        />
        <TextInput
          label="Adresse"
          description="Préremplit le lieu des pistes chez cette entreprise"
          placeholder="12 rue de la Paix, 75002 Paris"
          {...form.getInputProps('address')}
        />
        <Select
          label="Type d'intermédiaire"
          description="Vide pour un client final · liste modifiable dans les paramètres"
          data={typeOptions}
          clearable
          {...form.getInputProps('intermediaryType')}
        />
        <Textarea
          label="Notes"
          placeholder="Secteur, taille, impressions…"
          autosize
          minRows={3}
          {...form.getInputProps('notes')}
        />
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={onCancel}>
            Annuler
          </Button>
          <Button
            type="submit"
            leftSection={<IconCheck size={16} />}
            loading={create.isPending || update.isPending}
          >
            {company ? 'Enregistrer' : 'Ajouter'}
          </Button>
        </Group>
      </Stack>
    </form>
  )
}
