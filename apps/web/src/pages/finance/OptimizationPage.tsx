import {
  Alert,
  Anchor,
  Button,
  Card,
  Center,
  Checkbox,
  Group,
  List,
  Loader,
  NumberInput,
  SimpleGrid,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core'
import { useDebouncedValue, useLocalStorage } from '@mantine/hooks'
import { notifications } from '@mantine/notifications'
import { IconInfoCircle } from '@tabler/icons-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import {
  euros,
  useFinanceMutations,
  useFinanceParameters,
  useOptimization,
  useSimulation,
  useSimulationBase,
  type Goals,
  type Levers,
  type OptimizationStep,
  type Projection,
} from '../../finance.ts'
import { useYear } from './useYear.ts'

const num = (v: string | number) => (typeof v === 'number' ? v : Number(v) || 0)

const MISSING = {
  HOUSEHOLD: 'le foyer',
  TAX: 'le barème de l’impôt',
  CHARGES: 'les charges de la société',
  SOCIAL: 'le taux de cotisations',
}

function Amount({
  label,
  value,
  onChange,
  description,
  max,
}: {
  label: ReactNode
  value: number
  onChange: (v: number) => void
  description?: ReactNode
  max?: number
}) {
  return (
    <NumberInput
      label={label}
      description={description}
      value={value}
      onChange={(v) => onChange(Math.round(num(v)))}
      min={0}
      max={max}
      allowNegative={false}
      allowDecimal={false}
      thousandSeparator=" "
      suffix=" €"
    />
  )
}

function Count({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <NumberInput
      label={label}
      value={value}
      onChange={(v) => onChange(num(v))}
      min={0}
      max={20}
      allowDecimal={false}
    />
  )
}

/** Écart signé, en vert s'il est favorable au foyer. */
function Delta({ value, good }: { value: number; good: 'up' | 'down' | null }) {
  const d = Math.round(value)
  if (d === 0) return <Text span c="dimmed" size="sm">—</Text>
  const color = good === null ? undefined : (d > 0) === (good === 'up') ? 'teal' : 'red'
  return (
    <Text span size="sm" c={color} fw={500}>
      {d > 0 ? '+ ' : '− '}
      {euros(Math.abs(d))}
    </Text>
  )
}

type Line = {
  label: ReactNode
  hint?: ReactNode
  value: (p: Projection) => number | null
  /** Sens favorable au foyer ; null : neutre. */
  good: 'up' | 'down' | null
  strong?: boolean
  hide?: boolean
}

/** Explication d'une étape de la proposition. */
function stepText(s: OptimizationStep, allowanceYear: number): ReactNode {
  switch (s.key) {
    case 'PER':
      return (
        <>
          Verser <b>{euros(s.amount)}</b> de plus sur le PER, jusqu’au plafond disponible.
        </>
      )
    case 'PER_NO_CEILING':
      return 'PER : plafond disponible inconnu, à saisir dans le foyer (avis d’impôt).'
    case 'PER_FULL':
      return 'PER : les versements atteignent déjà le plafond.'
    case 'CAF':
      return (
        <>
          Laisser <b>{euros(s.retained)}</b> de bénéfice dans l’EURL pour repasser sous le plafond
          CAF : allocations {allowanceYear} au taux plein.
        </>
      )
    case 'CAF_OK':
      return 'CAF : les ressources sont déjà sous le plafond.'
    case 'CAF_UNKNOWN':
      return 'CAF : plafonds ou montant à taux plein à saisir dans les paramètres.'
    case 'CAF_IMPOSSIBLE':
      return 'CAF : même sans aucune rémunération, les ressources dépassent le plafond.'
    case 'RESERVE':
      return (
        <>
          Laisser <b>{euros(s.retained)}</b> de bénéfice dans l’EURL : après IS, une trésorerie de{' '}
          <b>{euros(s.treasury)}</b> pour {euros(s.target)} de rémunération à verser pendant
          l’intercontrat, cotisations comprises.
        </>
      )
    case 'RESERVE_IMPOSSIBLE':
      return `Réserve : la marge de l’année ne suffit pas pour ${euros(s.target)} de trésorerie.`
    case 'NOT_EURL':
      return 'Bénéfice laissé dans la société : sans objet en entreprise individuelle.'
  }
}

const DEFAULT_GOALS: Goals = { per: true, caf: true, reserveMonths: 0 }

/** Objectifs cochés, puis proposition calculée à partir du foyer. */
function GoalsCard({
  year,
  eurl,
  current,
  onTry,
}: {
  year: number
  eurl: boolean
  current: Projection
  onTry: (levers: Levers) => void
}) {
  const [goals, setGoals] = useLocalStorage<Goals>({
    key: 'finances-goals',
    defaultValue: DEFAULT_GOALS,
    getInitialValueInEffect: false,
  })
  const [asked, setAsked] = useState<Goals | null>(null)
  const opt = useOptimization(year, asked)
  const result = opt.data?.available ? opt.data : null
  const proposal = result && asked && JSON.stringify(result.proposal?.goals) === JSON.stringify(asked) ? result.proposal : null
  const set = (patch: Partial<Goals>) => setGoals({ ...goals, ...patch })
  const reserve = goals.reserveMonths > 0
  const none = !goals.per && !goals.caf && !reserve
  const deltas: { label: string; value: (p: Projection) => number; good: 'up' | 'down' }[] = [
    { label: `Impôt sur les revenus ${year}`, value: (p) => p.incomeTax, good: 'down' },
    ...(eurl ? [{ label: 'Impôt sur les sociétés', value: (p: Projection) => p.corporateTax, good: 'down' as const }] : []),
    { label: `Allocations ${year + 2} (par an)`, value: (p) => p.allowances ?? 0, good: 'up' },
    { label: 'Disponible cette année', value: (p) => p.available, good: 'up' },
    { label: 'Mis de côté (PER, trésorerie)', value: (p) => p.per + p.treasury, good: 'up' },
    { label: 'Bilan', value: (p) => p.wealth + (p.allowances ?? 0), good: 'up' },
  ]
  return (
    <Card withBorder>
      <Title order={4}>Objectifs</Title>
      <Stack gap="xs" mt="sm">
        <Checkbox
          label="Réduire l’impôt avec le PER (versements jusqu’au plafond)"
          checked={goals.per}
          onChange={(e) => set({ per: e.currentTarget.checked })}
        />
        <Checkbox
          label={`Garder les allocations familiales au taux plein (sous le plafond CAF ${year + 2})`}
          checked={goals.caf}
          disabled={!eurl}
          onChange={(e) => set({ caf: e.currentTarget.checked })}
        />
        <Group gap="sm" align="center">
          <Checkbox
            label="Constituer une réserve d’intercontrat de"
            checked={reserve}
            disabled={!eurl}
            onChange={(e) => set({ reserveMonths: e.currentTarget.checked ? 3 : 0 })}
          />
          <NumberInput
            w={70}
            size="xs"
            value={goals.reserveMonths || 3}
            disabled={!reserve || !eurl}
            onChange={(v) => set({ reserveMonths: Math.max(1, num(v)) })}
            min={1}
            max={24}
            allowDecimal={false}
          />
          <Text size="sm">mois</Text>
        </Group>
        <Group justify="flex-end">
          <Button onClick={() => setAsked({ ...goals })} disabled={none} loading={opt.isFetching}>
            Optimiser
          </Button>
        </Group>
      </Stack>
      {proposal && (
        <>
          <Title order={5} mt="md">
            Proposition
          </Title>
          <List size="sm" mt={4} spacing={4}>
            {proposal.steps.map((st, i) => (
              <List.Item key={i}>{stepText(st, year + 2)}</List.Item>
            ))}
          </List>
          <Table mt="xs" fz="sm">
            <Table.Tbody>
              {deltas.map((d) => (
                <Table.Tr key={d.label}>
                  <Table.Td>{d.label}</Table.Td>
                  <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>
                    {euros(d.value(proposal.projection))}
                  </Table.Td>
                  <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>
                    <Delta value={d.value(proposal.projection) - d.value(current)} good={d.good} />
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
          <Group justify="flex-end" mt="xs">
            <Button variant="light" onClick={() => onTry(proposal.levers)}>
              Reprendre dans le scénario
            </Button>
          </Group>
        </>
      )}
    </Card>
  )
}

export function OptimizationPage() {
  const [year] = useYear()
  const base = useSimulationBase(year)
  const params = useFinanceParameters()
  const { setHousehold } = useFinanceMutations()
  // Leviers modifiés pour une année ; sinon, ceux du foyer de l'année.
  const [edited, setEdited] = useState<{ year: number; levers: Levers } | null>(null)
  const levers = edited?.year === year ? edited.levers : null
  const [debounced] = useDebouncedValue(levers, 300)
  const sim = useSimulation(year, debounced)

  if (base.isPending)
    return (
      <Center h={200}>
        <Loader />
      </Center>
    )
  if (base.isError) return <Alert color="red">{base.error.message}</Alert>

  const b = base.data
  if (!b.available)
    return (
      <Stack>
        <Title order={2}>Optimisation {year}</Title>
        <Alert color="orange" icon={<IconInfoCircle />}>
          Saisis d’abord {b.missing.map((m) => MISSING[m]).join(', ')} de {year} dans les{' '}
          <Anchor component={Link} to="/finances/parametres">
            paramètres
          </Anchor>
          .
        </Alert>
      </Stack>
    )

  const s = debounced && sim.data?.available ? sim.data : null
  const l = levers ?? b.currentLevers
  const set = (patch: Partial<Levers>) => setEdited({ year, levers: { ...l, ...patch } })
  const cur = (s ?? b).current
  const sc = s?.scenario ?? b.current
  const household = params.data?.households.find((h) => h.year === year)

  // Bénéfice à laisser dans l'EURL pour ramener les ressources CAF au plafond (estimation :
  // 1 € laissé retire 1 / (1 + taux) de rémunération, dont 90 % compte pour la CAF).
  const excess = b.cafTier1 === null ? 0 : sc.cafResources - b.cafTier1
  const ratio = cur.remuneration > 0 ? (cur.margin - cur.retained) / cur.remuneration : 1.46
  const toCeiling = excess > 0 ? Math.ceil(((excess / 0.9) * ratio) / 100) * 100 : 0

  const apply = () => {
    if (!household) return
    setHousehold.mutate(
      {
        ...household,
        perSelf: l.perSelf,
        perPartner: l.perPartner,
        retainedProfit: b.eurl ? l.retainedProfit : 0,
        taxReductions: l.otherReductions + sc.breaks.reductions + sc.breaks.credits,
      },
      {
        onSuccess: () => {
          setEdited(null)
          notifications.show({ color: 'teal', message: `Foyer ${year} mis à jour avec le scénario` })
        },
      },
    )
  }

  const lines: Line[] = [
    { label: 'Rémunération nette', value: (p) => p.remuneration, good: null },
    { label: 'Cotisations sociales', value: (p) => p.contributions, good: 'down', hide: !b.eurl },
    { label: 'Bénéfice laissé dans l’EURL', value: (p) => p.retained, good: null, hide: !b.eurl },
    { label: 'Impôt sur les sociétés', value: (p) => p.corporateTax, good: 'down', hide: !b.eurl },
    { label: 'Revenu net imposable', value: (p) => p.taxable, good: null },
    {
      label: 'Réductions et crédits d’impôt',
      value: (p) => p.reductions + p.credits,
      good: 'up',
    },
    { label: `Impôt sur les revenus ${year}`, value: (p) => p.incomeTax, good: 'down', strong: true },
    {
      label: 'Ressources CAF',
      hint: b.cafTier1 !== null ? `Plafond ${euros(b.cafTier1)}` : undefined,
      value: (p) => p.cafResources,
      good: 'down',
    },
    {
      label: `Allocations ${b.allowanceYear} (par an)`,
      hint: 'Perçues deux ans plus tard',
      value: (p) => p.allowances,
      good: 'up',
    },
    { label: 'Versements PER', value: (p) => p.per, good: null },
    { label: 'Dons et services payés', value: (p) => p.spending, good: null },
    {
      label: 'Disponible cette année',
      hint: 'Revenus − impôt − PER − dons et services',
      value: (p) => p.available,
      good: 'up',
      strong: true,
    },
    {
      label: 'Mis de côté',
      hint: b.eurl ? 'PER + trésorerie de l’EURL après IS' : 'PER',
      value: (p) => p.per + p.treasury,
      good: 'up',
    },
    {
      label: 'Bilan',
      hint: `Disponible + mis de côté + allocations ${b.allowanceYear}`,
      value: (p) => p.wealth + (p.allowances ?? 0),
      good: 'up',
      strong: true,
    },
  ]

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={2}>Optimisation {year}</Title>
        {sim.isFetching && <Loader size="sm" />}
      </Group>
      <Text c="dimmed" size="sm">
        Simule les leviers qui réduisent l’impôt sur les revenus {year} (avis d’impôt {year + 1}) et
        leur effet sur les allocations familiales de {b.allowanceYear}. « Actuel » : le foyer {year}{' '}
        tel que saisi, pour {euros(b.revenue)} de chiffre d’affaires.
      </Text>
      <GoalsCard
        year={year}
        eurl={b.eurl}
        current={b.current}
        onTry={(p) =>
          // Garde les autres leviers du scénario (dons, enfants…).
          setEdited({
            year,
            levers: { ...l, perSelf: p.perSelf, perPartner: p.perPartner, retainedProfit: p.retainedProfit },
          })
        }
      />
      <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="lg">
        <Card withBorder>
          <Title order={4}>Leviers</Title>
          <Stack mt="sm" gap="lg">
            <div>
              <Text fw={600} size="sm">
                Plan d’épargne retraite (PER)
              </Text>
              <SimpleGrid cols={2} mt={4}>
                <Amount label="Toi (6NS)" value={l.perSelf} onChange={(perSelf) => set({ perSelf })} />
                <Amount
                  label="Conjoint (6NT)"
                  value={l.perPartner}
                  onChange={(perPartner) => set({ perPartner })}
                />
              </SimpleGrid>
              <Text size="xs" c="dimmed" mt={4}>
                Déduit du revenu imposable : l’économie vaut ta tranche marginale. Bloqué jusqu’à la
                retraite (sauf achat de la résidence principale), imposé à la sortie. Sans effet sur
                les ressources CAF.{' '}
                {b.perCeiling === null ? (
                  <>
                    Plafond inconnu : saisis-le dans le{' '}
                    <Anchor component={Link} to="/finances/parametres" size="xs">
                      foyer
                    </Anchor>{' '}
                    (avis d’impôt {year}).
                  </>
                ) : (
                  <>Plafond disponible du foyer : {euros(b.perCeiling)}.</>
                )}
              </Text>
              {sc.perOverCeiling > 0 && (
                <Alert color="orange" mt="xs" p="xs">
                  {euros(sc.perOverCeiling)} au-delà du plafond : non déductibles.
                </Alert>
              )}
            </div>

            {b.eurl && (
              <div>
                <Text fw={600} size="sm">
                  Bénéfice laissé dans l’EURL
                </Text>
                <Amount
                  label="Part de la marge non versée"
                  value={l.retainedProfit}
                  max={Math.max(0, Math.floor(cur.margin))}
                  onChange={(retainedProfit) => set({ retainedProfit })}
                  description={`Marge ${euros(cur.margin)}. IS ${euros(sc.corporateTax)}, trésorerie ${euros(sc.treasury)}.`}
                />
                {toCeiling > 0 && (
                  <Button
                    variant="light"
                    size="xs"
                    mt="xs"
                    onClick={() => set({ retainedProfit: Math.min(Math.floor(cur.margin), l.retainedProfit + toCeiling) })}
                  >
                    Repasser sous le plafond CAF (≈ {euros(toCeiling)} de plus)
                  </Button>
                )}
                <Text size="xs" c="dimmed" mt={4}>
                  Ni cotisations ni impôt sur le revenu, mais 15 % d’IS (25 % au-delà de 42 500 €),
                  et des ressources CAF en baisse. L’argent reste dans la société : le sortir plus tard
                  en dividendes coûte des cotisations (au-delà de 10 % du capital et du compte
                  courant) puis 31,4 % de prélèvements. Moins de rémunération, c’est aussi moins de
                  droits à la retraite.
                </Text>
              </div>
            )}

            <div>
              <Text fw={600} size="sm">
                Dons
              </Text>
              <SimpleGrid cols={2} mt={4}>
                <Amount
                  label="Associations (66 %)"
                  value={l.donations}
                  onChange={(donations) => set({ donations })}
                />
                <Amount
                  label="Aide aux personnes (75 %)"
                  value={l.donationsAid}
                  onChange={(donationsAid) => set({ donationsAid })}
                />
              </SimpleGrid>
              <Text size="xs" c="dimmed" mt={4}>
                Réduction d’impôt de 75 % jusqu’à 1 000 € pour l’aide aux personnes en difficulté
                (repas, logement, soins), puis 66 % dans la limite de 20 % du revenu imposable.
                Réduction : {euros(sc.breaks.donations)}.
              </Text>
            </div>

            <div>
              <Text fw={600} size="sm">
                Enfants scolarisés
              </Text>
              <SimpleGrid cols={3} mt={4}>
                <Count label="Collège (61 €)" value={l.college} onChange={(college) => set({ college })} />
                <Count
                  label="Lycée (153 €)"
                  value={l.highSchool}
                  onChange={(highSchool) => set({ highSchool })}
                />
                <Count
                  label="Supérieur (183 €)"
                  value={l.higherEducation}
                  onChange={(higherEducation) => set({ higherEducation })}
                />
              </SimpleGrid>
              <Text size="xs" c="dimmed" mt={4}>
                Réduction forfaitaire par enfant à charge scolarisé au 31 décembre :{' '}
                {euros(sc.breaks.schooling)}.
              </Text>
            </div>

            <div>
              <Text fw={600} size="sm">
                Services à la personne
              </Text>
              <Amount
                label="Emploi à domicile (dépenses de l’année)"
                value={l.homeHelp}
                onChange={(homeHelp) => set({ homeHelp })}
                description="Ménage, soutien scolaire, jardinage… : crédit de 50 % de 12 000 € + 1 500 € par enfant (15 000 € au plus), remboursé s’il dépasse l’impôt."
              />
              <SimpleGrid cols={2} mt="xs">
                <Amount
                  label="Garde d’enfants de moins de 6 ans"
                  value={l.childcare}
                  onChange={(childcare) => set({ childcare })}
                />
                <Count
                  label="Enfants gardés"
                  value={l.childcareKids}
                  onChange={(childcareKids) => set({ childcareKids })}
                />
              </SimpleGrid>
              <Text size="xs" c="dimmed" mt={4}>
                Crèche, assistante maternelle : crédit de 50 % de 3 500 € par enfant, après déduction
                des aides. Crédits : {euros(sc.breaks.credits)}.
              </Text>
            </div>

            <Amount
              label="Autres réductions déjà saisies dans le foyer"
              value={l.otherReductions}
              onChange={(otherReductions) => set({ otherReductions })}
              description="Montant « Réductions et crédits d’impôt » du foyer. S’il comprend déjà des dons ou la scolarité, ne les compte pas deux fois."
            />

            <Group justify="flex-end">
              <Button variant="default" onClick={() => setEdited(null)}>
                Revenir au foyer
              </Button>
              <Button onClick={apply} loading={setHousehold.isPending} disabled={!household}>
                Appliquer au foyer {year}
              </Button>
            </Group>
            <Text size="xs" c="dimmed" mt={-8} ta="right">
              Enregistre le PER, le bénéfice laissé dans l’EURL et le total des réductions et crédits.
            </Text>
          </Stack>
        </Card>

        <Stack>
          <Card withBorder>
            <Title order={4}>Résultat</Title>
            <Table mt="xs" fz="sm">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th />
                  <Table.Th ta="right">Actuel</Table.Th>
                  <Table.Th ta="right">Scénario</Table.Th>
                  <Table.Th ta="right">Écart</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {lines
                  .filter((x) => !x.hide)
                  .map((x, i) => {
                    const a = x.value(cur)
                    const v = x.value(sc)
                    const fw = x.strong ? 700 : undefined
                    return (
                      <Table.Tr key={i}>
                        <Table.Td>
                          <Text size="sm" fw={fw}>
                            {x.label}
                          </Text>
                          {x.hint && (
                            <Text size="xs" c="dimmed">
                              {x.hint}
                            </Text>
                          )}
                        </Table.Td>
                        <Table.Td ta="right" fw={fw} style={{ whiteSpace: 'nowrap' }}>
                          {a === null ? 'N/A' : euros(a)}
                        </Table.Td>
                        <Table.Td ta="right" fw={fw} style={{ whiteSpace: 'nowrap' }}>
                          {v === null ? 'N/A' : euros(v)}
                        </Table.Td>
                        <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>
                          {a === null || v === null ? '' : <Delta value={v - a} good={x.good} />}
                        </Table.Td>
                      </Table.Tr>
                    )
                  })}
              </Table.Tbody>
            </Table>
            {sc.allowances === null && (
              <Text size="xs" c="dimmed" mt="xs">
                Allocations : saisis le montant à taux plein des allocations familiales dans les
                paramètres.
              </Text>
            )}
          </Card>

          <Card withBorder>
            <Title order={4}>À savoir</Title>
            <List size="sm" mt="xs" spacing={6}>
              <List.Item>
                <b>Assurance vie : pas déductible.</b> Rien à l’entrée ; l’avantage est à la sortie,
                après 8 ans (abattement de 9 200 € par an sur les gains pour un couple). Un bon
                placement, pas une baisse d’impôt.
              </List.Item>
              <List.Item>
                <b>PER ou trésorerie ?</b> Le PER baisse l’impôt sur le revenu, pas les ressources
                CAF. Laisser du bénéfice dans l’EURL baisse les deux, mais l’argent reste dans la
                société.
              </List.Item>
              <List.Item>
                <b>« IS à 0 »</b> (tout verser en rémunération) donne le plus de revenu disponible
                tout de suite et le plus de droits à la retraite. Laisser du bénéfice n’a d’intérêt
                que pour garder une trésorerie (intercontrat, investissement) ou rester sous le
                plafond CAF.
              </List.Item>
              <List.Item>
                Les crédits (emploi à domicile, garde) sont remboursés même sans impôt ; les
                réductions (dons, scolarité) ne vont pas au-delà de l’impôt.
              </List.Item>
            </List>
          </Card>
        </Stack>
      </SimpleGrid>
    </Stack>
  )
}
