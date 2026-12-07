import { Modal } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { notifications } from '@mantine/notifications'
import { useNavigate } from 'react-router'
import { useCampaignSelection } from '../campaigns.ts'
import { opportunityName } from '../format.ts'
import { useCreateOpportunity, useUpdateOpportunity } from '../queries.ts'
import type { OpportunityDetail } from '../types.ts'
import { OpportunityForm, type OpportunityPrefill } from './OpportunityForm.tsx'

type Props = {
  opened: boolean
  onClose: () => void
  /** Piste à modifier ; absente = création. */
  opportunity?: OpportunityDetail
  /** Création : champs préremplis (ex. depuis un post repéré). */
  prefill?: OpportunityPrefill
  /** Création : appelé avec la piste créée, avant d'ouvrir sa fiche. */
  onCreated?: (created: OpportunityDetail) => void
}

export function OpportunityModal({ opened, onClose, opportunity, prefill, onCreated }: Props) {
  const mobile = useMediaQuery('(max-width: 48em)')
  const navigate = useNavigate()
  const create = useCreateOpportunity()
  const update = useUpdateOpportunity(opportunity?.id ?? 0)
  const { selected, current } = useCampaignSelection()
  // Nouvelle piste : campagne affichée si elle est en cours, sinon la campagne en cours.
  const defaultCampaign = selected && !selected.endDate ? selected : current

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={opportunity ? `Modifier « ${opportunityName(opportunity)} »` : 'Nouvelle piste'}
      size="xl"
      fullScreen={mobile}
      // Échap ferme la fiche (contact, entreprise) ouverte par-dessus, pas la saisie en cours.
      closeOnEscape={false}
    >
      <OpportunityForm
        // Réinitialise le formulaire à chaque ouverture.
        key={opened ? 'open' : 'closed'}
        opportunity={opportunity}
        defaultCampaignId={defaultCampaign?.id}
        prefill={prefill}
        submitting={create.isPending || update.isPending}
        onCancel={onClose}
        onSubmit={(input) => {
          if (opportunity) {
            update.mutate(input, {
              onSuccess: () => {
                notifications.show({ color: 'green', message: 'Piste enregistrée' })
                onClose()
              },
            })
          } else {
            create.mutate(input, {
              onSuccess: (created) => {
                notifications.show({ color: 'green', message: 'Piste créée' })
                onCreated?.(created)
                onClose()
                void navigate(`/pistes/${created.id}`)
              },
            })
          }
        }}
      />
    </Modal>
  )
}
