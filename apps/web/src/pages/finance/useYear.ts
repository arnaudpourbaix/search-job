import { useLocalStorage } from '@mantine/hooks'
import { today } from '../../format.ts'

/**
 * Année des finances, choisie dans le menu de gauche et gardée dans le navigateur
 * pour les sessions suivantes ; par défaut l'année en cours. Toutes les pages qui
 * l'utilisent restent synchronisées.
 */
export function useYear(): [number, (year: number) => void] {
  const [year, setYear] = useLocalStorage<number>({
    key: 'finances-year',
    defaultValue: Number(today().slice(0, 4)),
    getInitialValueInEffect: false,
  })
  const valid = Number.isInteger(year) && year >= 2000 && year <= 2100
  return [valid ? year : Number(today().slice(0, 4)), setYear]
}
