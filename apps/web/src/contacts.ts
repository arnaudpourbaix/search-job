import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './api.ts'
import { formatPhone } from './format.ts'
import type { Contact, ContactInput, ContactRef, Ref } from './types.ts'

/** Carnet complet (quelques centaines de contacts au plus : filtrage côté client). */
export const useContacts = () =>
  useQuery({
    queryKey: ['contacts'],
    queryFn: () => api.get<Contact[]>('/contacts'),
    select: sortByName,
  })

/** Ordre du nom affiché : un contact sans nom n'est pas relégué en fin de liste. */
const sortByName = (contacts: Contact[]) =>
  [...contacts].sort((a, b) => contactName(a).localeCompare(contactName(b), 'fr'))

type Named = Pick<ContactRef, 'name' | 'title' | 'email' | 'phone'> & { company?: Ref | null }

/**
 * Nom affiché d'un contact. Sans nom, comme dans un répertoire téléphonique : son entreprise,
 * sinon sa fonction, sinon ses coordonnées (email ou téléphone, l'un des deux est alors toujours
 * renseigné).
 */
export const contactName = (c: Named): string =>
  c.name ??
  c.company?.name ??
  c.title ??
  c.email ??
  (c.phone ? formatPhone(c.phone) : 'Contact sans nom')

/** « Recruteur · Cabinet X », sans répéter ce qui sert déjà de nom. */
export const contactDetails = (c: Pick<ContactRef, 'name' | 'title' | 'company'>) =>
  (c.name ? [c.title, c.company?.name] : [c.company && c.title]).filter(Boolean).join(' · ')

/** Texte de recherche d'un contact (nom, fonction, société, coordonnées). */
export const contactSearchText = (c: ContactRef) =>
  // Le numéro aussi sans espaces : « 0189 » trouve « 01 89 53 69 77 ».
  [
    c.name ?? contactName(c),
    c.title,
    c.company?.name,
    c.email,
    c.phone,
    c.phone?.replace(/\D/g, ''),
  ]
    .filter(Boolean)
    .join(' ')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

export const normalizeSearch = (q: string) =>
  q
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()

export function useContactMutations() {
  const qc = useQueryClient()
  // Un contact modifié s'affiche sur les fiches et les listes de pistes.
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['contacts'] })
    void qc.invalidateQueries({ queryKey: ['opportunity'] })
    void qc.invalidateQueries({ queryKey: ['opportunities'] })
    void qc.invalidateQueries({ queryKey: ['companies'] })
  }
  return {
    create: useMutation({
      mutationFn: (body: ContactInput) => api.post<Contact>('/contacts', body),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({ id, ...body }: Partial<ContactInput> & { id: number }) =>
        api.patch<Contact>(`/contacts/${id}`, body),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: number) => api.delete(`/contacts/${id}`),
      onSuccess: refresh,
    }),
  }
}
