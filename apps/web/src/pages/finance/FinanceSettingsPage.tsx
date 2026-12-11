import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Button,
  Card,
  Center,
  Group,
  Loader,
  Modal,
  NumberInput,
  Paper,
  SimpleGrid,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { modals } from '@mantine/modals'
import { IconPencil, IconPlus, IconTrash } from '@tabler/icons-react'
import { useState, type ReactNode } from 'react'
import {
  decimal,
  euros,
  percent,
  useFinanceMutations,
  useFinanceParameters,
  type CafValue,
  type ChargesValue,
  type Household,
  type ParameterInfo,
  type ParameterKey,
  type ParameterValues,
  type SocialValue,
  type TaxValue,
} from '../../finance.ts'

/** Simulateur officiel de revenus du dirigeant d'EURL (cotisations de l'année). */
const URSSAF_EURL_SIMULATOR = 'https://mon-entreprise.urssaf.fr/simulateurs/eurl'

/** Où trouver chaque valeur, et ce qu'elle désigne. */
const HELP: Record<ParameterKey, string> = {
  TAX: 'Loi de finances (impots.gouv.fr, « barème de l’impôt »). L’année est celle des revenus : le barème des revenus 2026 paraît début 2027.',
  CAF: 'caf.fr, « Allocations familiales » : plafonds pour 2 enfants (taux plein, taux divisé par 2), majoration par enfant supplémentaire, et ce que tu touches par mois au taux plein. L’année est celle des allocations (plafonds au 1er janvier), qui comptent les revenus de deux ans avant.',
  SOCIAL:
    'Cotisations sociales du gérant divisées par sa rémunération nette : à recaler chaque année avec le simulateur URSSAF ou les comptes de l’exercice.',
  CHARGES:
    'Charges annuelles de la société, déduites du chiffre d’affaires avant la rémunération. Hors TVA récupérable : HT pour les factures avec TVA (Hiway, comptable, matériel), montant payé pour les assurances, la mutuelle et la prévoyance (sans TVA).',
}

const num = (v: string | number) => (typeof v === 'number' ? v : Number(v) || 0)
/** Pourcentage saisi (46,2) ↔ taux stocké (0,462). */
const toPercent = (rate: number) => Math.round(rate * 100_000) / 1000
const fromPercent = (v: string | number) => Math.round(num(v) * 1000) / 100_000

function Amount(props: {
  label: ReactNode
  value: number
  onChange: (v: number) => void
  description?: string
}) {
  return (
    <NumberInput
      label={props.label}
      description={props.description}
      value={props.value}
      onChange={(v) => props.onChange(num(v))}
      min={0}
      allowNegative={false}
      thousandSeparator=" "
      suffix=" €"
    />
  )
}

function Rate(props: { label: ReactNode; value: number; onChange: (v: number) => void }) {
  return (
    <NumberInput
      label={props.label}
      value={toPercent(props.value)}
      onChange={(v) => props.onChange(fromPercent(v))}
      min={0}
      max={200}
      decimalScale={3}
      decimalSeparator=","
      suffix=" %"
    />
  )
}

// ---------------------------------------------------------------- Formulaires par clé

type EditorProps<K extends ParameterKey> = {
  value: ParameterValues[K]
  onChange: (v: ParameterValues[K]) => void
}

/** Bloc du barème : titre, explication, puis les champs. */
function Section({ title, children, note }: { title: string; note: ReactNode; children: ReactNode }) {
  return (
    <Paper withBorder p="sm">
      <Text fw={600} size="sm">
        {title}
      </Text>
      <Text size="xs" c="dimmed" mb="xs" component="div">
        {note}
      </Text>
      {children}
    </Paper>
  )
}

function TaxEditor({ value, onChange }: EditorProps<'TAX'>) {
  const set = (patch: Partial<TaxValue>) => onChange({ ...value, ...patch })
  const setBracket = (i: number, patch: Partial<TaxValue['brackets'][number]>) =>
    set({ brackets: value.brackets.map((b, j) => (j === i ? { ...b, ...patch } : b)) })
  const { allowance: a, decote: d } = value
  // Revenu à partir duquel l'abattement atteint son maximum, seuils de la décote.
  const allowanceCapFrom = a.rate ? a.max / a.rate : 0
  const decoteUntil = (amount: number) => (d.rate ? amount / d.rate : 0)
  return (
    <Stack>
      <Text size="sm">
        L’impôt se calcule en quatre étapes, dans cet ordre. Toutes les valeurs sont publiées
        chaque année avec le barème (service-public.fr ou impots.gouv.fr, « Barème de l’impôt
        sur le revenu »).
      </Text>

      <Section
        title="1. Abattement pour frais professionnels"
        note={
          <>
            Déduit de <b>chaque</b> salaire ou rémunération de gérant, personne par personne,
            avant le barème : {percent(a.rate)} du revenu, mais au moins {euros(a.min)} (petits
            revenus) et au plus {euros(a.max)} (atteint à partir de {euros(allowanceCapFrom)} de
            revenu). Exemple : {euros(60_000)} de rémunération donnent{' '}
            {euros(Math.min(a.max, Math.max(a.min, 60_000 * a.rate)))} d’abattement. Il sert aussi
            à calculer les ressources CAF.
          </>
        }
      >
        <SimpleGrid cols={3}>
          <Rate
            label="Taux"
            value={a.rate}
            onChange={(rate) => set({ allowance: { ...a, rate } })}
          />
          <Amount
            label="Minimum"
            value={a.min}
            onChange={(min) => set({ allowance: { ...a, min } })}
          />
          <Amount
            label="Maximum"
            value={a.max}
            onChange={(max) => set({ allowance: { ...a, max } })}
          />
        </SimpleGrid>
      </Section>

      <Section
        title="2. Tranches du barème"
        note={
          <>
            Le revenu imposable (après abattement et versements PER) est divisé par le nombre de
            parts ; chaque taux ne s’applique qu’à la partie du revenu par part comprise dans sa
            tranche, puis le résultat est multiplié par le nombre de parts. Exemple : avec une
            tranche à 11 % à partir de 11 497 € et la suivante à 29 315 €, 14 064 € par part
            paient (14 064 − 11 497) × 11 % = 282 € par part.
          </>
        }
      >
        <Table>
          <Table.Tbody>
            {value.brackets.map((b, i) => (
              <Table.Tr key={i}>
                <Table.Td>
                  <NumberInput
                    aria-label="À partir de"
                    value={b.from}
                    disabled={i === 0}
                    onChange={(v) => setBracket(i, { from: num(v) })}
                    min={0}
                    thousandSeparator=" "
                    prefix="à partir de "
                    suffix=" €"
                  />
                </Table.Td>
                <Table.Td w={120}>
                  <NumberInput
                    aria-label="Taux"
                    value={toPercent(b.rate)}
                    onChange={(v) => setBracket(i, { rate: fromPercent(v) })}
                    min={0}
                    max={100}
                    decimalSeparator=","
                    suffix=" %"
                  />
                </Table.Td>
                <Table.Td w={40}>
                  {i > 0 && (
                    <ActionIcon
                      variant="subtle"
                      color="red"
                      aria-label="Retirer la tranche"
                      onClick={() => set({ brackets: value.brackets.filter((_, j) => j !== i) })}
                    >
                      <IconTrash size={16} />
                    </ActionIcon>
                  )}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        <Button
          size="compact-sm"
          variant="subtle"
          leftSection={<IconPlus size={14} />}
          onClick={() => {
            const last = value.brackets.at(-1)!
            set({ brackets: [...value.brackets, { from: last.from + 1, rate: last.rate }] })
          }}
        >
          Ajouter une tranche
        </Button>
      </Section>

      <Section
        title="3. Plafond du quotient familial"
        note={
          <>
            Les parts des enfants baissent l’impôt, mais de {euros(value.halfPartCap)} au plus par
            demi-part au-delà des 2 parts du couple (1 part pour une personne seule). Exemple :
            avec 5 parts, 6 demi-parts en plus, la baisse est limitée à{' '}
            {euros(6 * value.halfPartCap)}. L’application compare l’impôt avec et sans ces parts
            et garde le plus élevé des deux calculs ; le plafond ne joue qu’avec des revenus
            élevés.
          </>
        }
      >
        <Amount
          label="Plafond par demi-part"
          value={value.halfPartCap}
          onChange={(halfPartCap) => set({ halfPartCap })}
        />
      </Section>

      <Section
        title="4. Décote"
        note={
          <>
            Réduction des petits impôts, calculée sur l’impôt après le quotient familial :
            montant − {percent(d.rate, 2)} de l’impôt. Couple : {euros(d.couple)} −{' '}
            {percent(d.rate, 2)} × impôt, si l’impôt est inférieur à{' '}
            {euros(decoteUntil(d.couple))} ; personne seule : {euros(d.single)} −{' '}
            {percent(d.rate, 2)} × impôt, sous {euros(decoteUntil(d.single))}. Exemple (couple) :
            un impôt de 1 412 € baisse de{' '}
            {euros(Math.max(0, d.couple - d.rate * 1_412))}.
          </>
        }
      >
        <SimpleGrid cols={3}>
          <Amount
            label="Personne seule"
            value={d.single}
            onChange={(single) => set({ decote: { ...d, single } })}
          />
          <Amount
            label="Couple"
            value={d.couple}
            onChange={(couple) => set({ decote: { ...d, couple } })}
          />
          <Rate label="Taux" value={d.rate} onChange={(rate) => set({ decote: { ...d, rate } })} />
        </SimpleGrid>
      </Section>
    </Stack>
  )
}

function CafEditor({ value, onChange }: EditorProps<'CAF'>) {
  const set = (patch: Partial<CafValue>) => onChange({ ...value, ...patch })
  return (
    <Stack>
      <SimpleGrid cols={{ base: 1, xs: 3 }}>
        <Amount
          label="Taux plein jusqu’à"
          description="Plafond pour 2 enfants"
          value={value.tier1}
          onChange={(tier1) => set({ tier1 })}
        />
        <Amount
          label="Taux divisé par 2 jusqu’à"
          description="Plafond pour 2 enfants"
          value={value.tier2}
          onChange={(tier2) => set({ tier2 })}
        />
        <Amount
          label="Par enfant supplémentaire"
          description="Ajouté aux deux plafonds"
          value={value.perExtraChild}
          onChange={(perExtraChild) => set({ perExtraChild })}
        />
      </SimpleGrid>
      <Table withTableBorder>
        <Table.Thead>
          <Table.Tr>
            <Table.Th fz="xs">Enfants</Table.Th>
            <Table.Th fz="xs" ta="right">
              Taux plein jusqu’à
            </Table.Th>
            <Table.Th fz="xs" ta="right">
              Taux divisé par 2 jusqu’à
            </Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {[2, 3, 4, 5].map((n) => (
            <Table.Tr key={n}>
              <Table.Td fz="sm">{n}</Table.Td>
              <Table.Td fz="sm" ta="right">
                {euros(value.tier1 + (n - 2) * value.perExtraChild)}
              </Table.Td>
              <Table.Td fz="sm" ta="right">
                {euros(value.tier2 + (n - 2) * value.perExtraChild)}
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Text size="xs" c="dimmed">
        Au-delà du second plafond : taux divisé par 4.
      </Text>
      <NumberInput
        label="Allocations familiales par mois, au taux plein"
        description="Le montant pour ta famille, sous le premier plafond (facultatif). L’application le divise par 2 ou 4 selon les ressources projetées."
        value={value.monthly ?? ''}
        onChange={(v) => set({ monthly: v === '' ? null : num(v) })}
        min={0}
        decimalScale={2}
        decimalSeparator=","
        thousandSeparator=" "
        suffix=" €"
      />
    </Stack>
  )
}

function SocialEditor({ value, onChange }: EditorProps<'SOCIAL'>) {
  const [contributions, setContributions] = useState<string | number>('')
  const [net, setNet] = useState<string | number>('')
  const computed = num(net) > 0 && num(contributions) > 0 ? num(contributions) / num(net) : null
  return (
    <Stack>
      <Rate
        label="Cotisations / rémunération nette"
        value={value.rate}
        onChange={(rate) => onChange({ rate })}
      />
      <Text size="sm" c="dimmed" component="div">
        Pour le calculer, deux montants suffisent : cotisations sociales et rémunération nette du
        gérant.
        <ul style={{ margin: '4px 0', paddingLeft: 20 }}>
          <li>
            <Anchor href={URSSAF_EURL_SIMULATOR} target="_blank" rel="noopener noreferrer" size="sm">
              Simulateur URSSAF pour dirigeant d’EURL
            </Anchor>{' '}
            (gratuit, sans compte) : choisir « Impôt sur les sociétés », saisir une rémunération
            nette proche de celle prévue (le taux varie un peu avec le revenu), puis reporter les
            cotisations et la rémunération nette ci-dessous.
          </li>
          <li>
            Ou les comptes de l’exercice clôturé (expert-comptable) : rémunération du gérant
            (compte 644) et ses cotisations sociales personnelles (compte 646).
          </li>
        </ul>
      </Text>
      <Group align="flex-end" gap="xs">
        <NumberInput
          label="Cotisations"
          value={contributions}
          onChange={setContributions}
          thousandSeparator=" "
          suffix=" €"
          w={150}
        />
        <NumberInput
          label="Rémunération nette"
          value={net}
          onChange={setNet}
          thousandSeparator=" "
          suffix=" €"
          w={170}
        />
        <Button
          variant="light"
          disabled={computed === null}
          onClick={() => computed !== null && onChange({ rate: Math.round(computed * 10_000) / 10_000 })}
        >
          {computed === null ? 'Calculer' : `Prendre ${percent(computed, 2)}`}
        </Button>
      </Group>
    </Stack>
  )
}

function ChargesEditor({ value, onChange }: EditorProps<'CHARGES'>) {
  const setItem = (i: number, patch: Partial<ChargesValue['items'][number]>) =>
    onChange({ items: value.items.map((c, j) => (j === i ? { ...c, ...patch } : c)) })
  return (
    <Stack gap="xs">
      {value.items.map((c, i) => (
        <Group key={i} gap="xs" wrap="nowrap">
          <TextInput
            aria-label="Libellé"
            value={c.label}
            maxLength={80}
            onChange={(e) => setItem(i, { label: e.currentTarget.value })}
            style={{ flex: 1 }}
          />
          <NumberInput
            aria-label="Montant annuel"
            value={c.amount}
            onChange={(v) => setItem(i, { amount: num(v) })}
            min={0}
            thousandSeparator=" "
            suffix=" €"
            w={130}
          />
          <ActionIcon
            variant="subtle"
            color="red"
            aria-label="Retirer"
            onClick={() => onChange({ items: value.items.filter((_, j) => j !== i) })}
          >
            <IconTrash size={16} />
          </ActionIcon>
        </Group>
      ))}
      <Group justify="space-between">
        <Button
          size="compact-sm"
          variant="subtle"
          leftSection={<IconPlus size={14} />}
          onClick={() => onChange({ items: [...value.items, { label: '', amount: 0 }] })}
        >
          Ajouter une charge
        </Button>
        <Text size="sm" fw={600}>
          Total : {euros(value.items.reduce((s, c) => s + c.amount, 0))}
        </Text>
      </Group>
    </Stack>
  )
}

const EMPTY: ParameterValues = {
  TAX: {
    brackets: [{ from: 0, rate: 0 }],
    halfPartCap: 0,
    decote: { single: 0, couple: 0, rate: 0.4525 },
    allowance: { rate: 0.1, min: 0, max: 0 },
  },
  CAF: { tier1: 0, tier2: 0, perExtraChild: 0, monthly: null },
  SOCIAL: { rate: 0 },
  CHARGES: { items: [] },
}

function Editor<K extends ParameterKey>({
  k,
  value,
  onChange,
}: {
  k: K
  value: ParameterValues[K]
  onChange: (v: ParameterValues[K]) => void
}) {
  // Le type de value suit la clé : les conversions ne servent qu'au compilateur.
  const p: unknown = { value, onChange }
  switch (k) {
    case 'TAX':
      return <TaxEditor {...(p as EditorProps<'TAX'>)} />
    case 'CAF':
      return <CafEditor {...(p as EditorProps<'CAF'>)} />
    case 'SOCIAL':
      return <SocialEditor {...(p as EditorProps<'SOCIAL'>)} />
    default:
      return <ChargesEditor {...(p as EditorProps<'CHARGES'>)} />
  }
}

/** Résumé d'une valeur sur une ligne. */
function summary<K extends ParameterKey>(k: K, value: ParameterValues[K]): string {
  switch (k) {
    case 'TAX': {
      const v = value as TaxValue
      return v.brackets.map((b) => `${percent(b.rate)} dès ${euros(b.from)}`).join(' · ')
    }
    case 'CAF': {
      const v = value as CafValue
      return (
        `2 enfants : taux plein jusqu’à ${euros(v.tier1)}, divisé par 2 jusqu’à ${euros(v.tier2)} ; + ${euros(v.perExtraChild)} par enfant supplémentaire` +
        (v.monthly === null ? '' : ` · ${euros(v.monthly)} par mois au taux plein`)
      )
    }
    case 'SOCIAL':
      return percent((value as SocialValue).rate, 2)
    default: {
      const v = value as ChargesValue
      return `${euros(v.items.reduce((s, c) => s + c.amount, 0))} (${v.items.length} charges)`
    }
  }
}

function ParameterModal({
  info,
  year: initialYear,
  value: initialValue,
  isNew,
  onClose,
}: {
  info: ParameterInfo
  year: number
  value: ParameterValues[ParameterKey]
  isNew: boolean
  onClose: () => void
}) {
  const mobile = useMediaQuery('(max-width: 48em)')
  const { setParameter } = useFinanceMutations()
  const [year, setYear] = useState<string | number>(initialYear)
  const [value, setValue] = useState(initialValue)
  // Années connues à l'ouverture : après l'enregistrement, la liste rechargée contient la
  // nouvelle année avant la fermeture de la fenêtre, sans que ce soit un doublon.
  const [existing] = useState(() => info.years.map((y) => y.year))
  const taken = isNew && existing.includes(num(year))
  return (
    <Modal opened onClose={onClose} title={info.label} size="lg" fullScreen={mobile}>
      <Stack>
        <Text size="sm" c="dimmed">
          {HELP[info.key]}
        </Text>
        <NumberInput
          label={info.yearOf === 'income' ? 'Année des revenus' : 'Année d’application'}
          value={year}
          onChange={setYear}
          disabled={!isNew}
          min={2000}
          max={2100}
          allowDecimal={false}
          w={200}
          error={taken ? 'Cette année existe déjà : modifie-la' : undefined}
        />
        <Editor k={info.key} value={value} onChange={setValue} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Annuler
          </Button>
          <Button
            loading={setParameter.isPending}
            disabled={taken}
            onClick={() =>
              setParameter.mutate(
                { key: info.key, year: num(year), value },
                { onSuccess: onClose },
              )
            }
          >
            Enregistrer
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function ParameterCard({ info }: { info: ParameterInfo }) {
  const { removeParameter } = useFinanceMutations()
  const [editing, setEditing] = useState<{
    year: number
    value: ParameterValues[ParameterKey]
    isNew: boolean
  } | null>(null)
  const latest = info.years[0]
  const missing = !info.years.some((y) => y.year >= info.expectedYear)
  const nextYear = Math.max(info.expectedYear, (latest?.year ?? 0) + 1)

  return (
    <Card withBorder>
      <Group justify="space-between" align="flex-start" wrap="nowrap">
        <div>
          <Group gap="xs">
            <Title order={4}>{info.label}</Title>
            {missing && (
              <Badge color="orange" variant="light">
                {info.expectedYear} à saisir
              </Badge>
            )}
          </Group>
          <Text size="xs" c="dimmed">
            {HELP[info.key]}
          </Text>
        </div>
        <Button
          size="compact-sm"
          variant="light"
          leftSection={<IconPlus size={14} />}
          // Le texte d'aide à côté ne doit pas comprimer le bouton.
          style={{ flexShrink: 0 }}
          onClick={() =>
            setEditing({
              year: nextYear,
              // Valeurs de l'année la plus récente comme point de départ.
              value: structuredClone(latest?.value ?? EMPTY[info.key]),
              isNew: true,
            })
          }
        >
          Ajouter {nextYear}
        </Button>
      </Group>
      {info.years.length > 0 && (
        <Table mt="xs">
          <Table.Tbody>
            {info.years.map((y) => (
              <Table.Tr key={y.year}>
                <Table.Td w={60} fw={600}>
                  {y.year}
                </Table.Td>
                <Table.Td fz="sm">{summary(info.key, y.value)}</Table.Td>
                <Table.Td w={80}>
                  <Group gap={0} wrap="nowrap">
                    <ActionIcon
                      variant="subtle"
                      aria-label={`Modifier ${y.year}`}
                      onClick={() =>
                        setEditing({ year: y.year, value: structuredClone(y.value), isNew: false })
                      }
                    >
                      <IconPencil size={16} />
                    </ActionIcon>
                    <ActionIcon
                      variant="subtle"
                      color="red"
                      aria-label={`Supprimer ${y.year}`}
                      onClick={() =>
                        modals.openConfirmModal({
                          title: `Supprimer ${info.label.toLowerCase()} ${y.year} ?`,
                          labels: { confirm: 'Supprimer', cancel: 'Annuler' },
                          confirmProps: { color: 'red' },
                          onConfirm: () => removeParameter.mutate({ key: info.key, year: y.year }),
                        })
                      }
                    >
                      <IconTrash size={16} />
                    </ActionIcon>
                  </Group>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
      {editing && (
        <ParameterModal info={info} {...editing} onClose={() => setEditing(null)} />
      )}
    </Card>
  )
}

// ---------------------------------------------------------------- Foyer

function HouseholdModal({
  household,
  isNew,
  taken,
  onClose,
}: {
  household: Household
  isNew: boolean
  taken: number[]
  onClose: () => void
}) {
  const { setHousehold } = useFinanceMutations()
  const [h, setH] = useState(household)
  const set = (patch: Partial<Household>) => setH({ ...h, ...patch })
  // Années connues à l'ouverture (voir ParameterModal).
  const [existing] = useState(taken)
  const duplicate = isNew && existing.includes(h.year)
  return (
    <Modal opened onClose={onClose} title={`Foyer ${isNew ? '' : h.year}`}>
      <Stack>
        <NumberInput
          label="Année des revenus"
          value={h.year}
          onChange={(v) => set({ year: num(v) })}
          disabled={!isNew}
          min={2000}
          max={2100}
          allowDecimal={false}
          w={200}
          error={duplicate ? 'Cette année existe déjà : modifie-la' : undefined}
        />
        <Switch
          label="Marié ou pacsé (imposition commune)"
          checked={h.couple}
          onChange={(e) => set({ couple: e.currentTarget.checked })}
        />
        <SimpleGrid cols={2}>
          <NumberInput
            label="Parts fiscales"
            value={h.taxParts}
            onChange={(v) => set({ taxParts: num(v) })}
            min={1}
            max={20}
            step={0.5}
            decimalScale={1}
            decimalSeparator=","
          />
          <NumberInput
            label="Enfants à charge (CAF)"
            value={h.cafChildren}
            onChange={(v) => set({ cafChildren: num(v) })}
            min={0}
            max={20}
            allowDecimal={false}
          />
        </SimpleGrid>
        <Amount
          label="Salaire net imposable annuel du conjoint"
          description="Cumul « net imposable » de la fiche de paie de décembre (ou salaires préremplis de la déclaration de revenus). Ni le brut, ni le net à payer ; l’abattement pour frais professionnels est appliqué par l’application."
          value={h.partnerIncome}
          onChange={(partnerIncome) => set({ partnerIncome })}
        />
        <Amount
          label="Versements PER déductibles"
          description="Réduisent l’impôt, pas les ressources CAF"
          value={h.perDeduction}
          onChange={(perDeduction) => set({ perDeduction })}
        />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Annuler
          </Button>
          <Button
            loading={setHousehold.isPending}
            disabled={duplicate}
            onClick={() => setHousehold.mutate(h, { onSuccess: onClose })}
          >
            Enregistrer
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function HouseholdCard({
  households,
  expectedYear,
}: {
  households: Household[]
  expectedYear: number
}) {
  const { removeHousehold } = useFinanceMutations()
  const [editing, setEditing] = useState<{ household: Household; isNew: boolean } | null>(null)
  const latest = households[0]
  const missing = !households.some((h) => h.year >= expectedYear)
  const nextYear = Math.max(expectedYear, (latest?.year ?? 0) + 1)
  return (
    <Card withBorder>
      <Group justify="space-between" align="flex-start" wrap="nowrap">
        <div>
          <Group gap="xs">
            <Title order={4}>Foyer</Title>
            {missing && (
              <Badge color="orange" variant="light">
                {expectedYear} à saisir
              </Badge>
            )}
          </Group>
          <Text size="xs" c="dimmed">
            Revenus du conjoint, parts fiscales et enfants, pour chaque année de revenus.
          </Text>
        </div>
        <Button
          size="compact-sm"
          variant="light"
          leftSection={<IconPlus size={14} />}
          // Le texte d'aide à côté ne doit pas comprimer le bouton.
          style={{ flexShrink: 0 }}
          onClick={() =>
            setEditing({
              household: latest
                ? { ...latest, year: nextYear }
                : {
                    year: nextYear,
                    couple: true,
                    taxParts: 2,
                    cafChildren: 0,
                    partnerIncome: 0,
                    perDeduction: 0,
                  },
              isNew: true,
            })
          }
        >
          Ajouter {nextYear}
        </Button>
      </Group>
      {households.length > 0 && (
        <Table mt="xs">
          <Table.Tbody>
            {households.map((h) => (
              <Table.Tr key={h.year}>
                <Table.Td w={60} fw={600}>
                  {h.year}
                </Table.Td>
                <Table.Td fz="sm">
                  {h.couple ? 'Couple' : 'Seul'}, {decimal(h.taxParts)} parts, {h.cafChildren}{' '}
                  enfants · conjoint {euros(h.partnerIncome)}
                  {h.perDeduction > 0 && ` · PER ${euros(h.perDeduction)}`}
                </Table.Td>
                <Table.Td w={80}>
                  <Group gap={0} wrap="nowrap">
                    <ActionIcon
                      variant="subtle"
                      aria-label={`Modifier ${h.year}`}
                      onClick={() => setEditing({ household: h, isNew: false })}
                    >
                      <IconPencil size={16} />
                    </ActionIcon>
                    <Tooltip label="Supprimer">
                      <ActionIcon
                        variant="subtle"
                        color="red"
                        aria-label={`Supprimer ${h.year}`}
                        onClick={() =>
                          modals.openConfirmModal({
                            title: `Supprimer le foyer ${h.year} ?`,
                            labels: { confirm: 'Supprimer', cancel: 'Annuler' },
                            confirmProps: { color: 'red' },
                            onConfirm: () => removeHousehold.mutate(h.year),
                          })
                        }
                      >
                        <IconTrash size={16} />
                      </ActionIcon>
                    </Tooltip>
                  </Group>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
      {editing && (
        <HouseholdModal
          {...editing}
          taken={households.map((h) => h.year)}
          onClose={() => setEditing(null)}
        />
      )}
    </Card>
  )
}

export function FinanceSettingsPage() {
  const { data, isPending, isError, error } = useFinanceParameters()
  return (
    <Stack>
      <Title order={2}>Paramètres des finances</Title>
      <Text size="sm" c="dimmed">
        Valeurs annuelles : une année sans valeur reprend la plus récente, signalée comme
        provisoire dans la synthèse. Une notification rappelle chaque valeur à saisir.
      </Text>
      {isPending ? (
        <Center p="xl">
          <Loader />
        </Center>
      ) : isError ? (
        <Alert color="red">{error.message}</Alert>
      ) : (
        <>
          <HouseholdCard households={data.households} expectedYear={data.householdExpectedYear} />
          {data.parameters.map((p) => (
            <ParameterCard key={p.key} info={p} />
          ))}
        </>
      )}
    </Stack>
  )
}
