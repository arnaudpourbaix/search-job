import { modals } from '@mantine/modals'
import { ContactForm } from './components/ContactForm.tsx'
import { contactName } from './contacts.ts'
import type { Contact, ContactInput } from './types.ts'

/** Ouvre la fiche d'un contact (création ou modification) dans une fenêtre. */
export function openContactModal({
  contact,
  initial,
  onSaved,
}: {
  contact?: Contact
  initial?: Partial<ContactInput>
  onSaved?: (c: Contact) => void
}) {
  const id = modals.open({
    title: contact ? `Modifier le contact ${contactName(contact)}` : 'Nouveau contact',
    size: 'lg',
    // Échap ferme la fiche entreprise ouverte par-dessus, pas la saisie en cours.
    closeOnEscape: false,
    children: (
      <ContactForm
        contact={contact}
        initial={initial}
        onCancel={() => modals.close(id)}
        onSaved={(c) => {
          modals.close(id)
          onSaved?.(c)
        }}
      />
    ),
  })
}
