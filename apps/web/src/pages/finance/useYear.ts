import { useSearchParams } from 'react-router'
import { today } from '../../format.ts'

/** Année affichée, gardée dans l'adresse (?annee=2027) ; par défaut l'année en cours. */
export function useYear(): [number, (year: number) => void] {
  const [params, setParams] = useSearchParams()
  const current = Number(today().slice(0, 4))
  const raw = Number(params.get('annee'))
  const year = Number.isInteger(raw) && raw >= 2000 && raw <= 2100 ? raw : current
  const setYear = (y: number) =>
    setParams(
      (p) => {
        if (y === current) p.delete('annee')
        else p.set('annee', String(y))
        return p
      },
      { replace: true },
    )
  return [year, setYear]
}
