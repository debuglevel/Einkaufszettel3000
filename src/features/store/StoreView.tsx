/* Store view (SPEC §9): store chain preferences and selection.
 * Three availability states: verfügbar (verfügbar), unbekannt (?), nicht verfügbar (nicht-verfügbar).
 */

import { useCallback, useEffect, useState } from 'react'
import { useLocalList } from '../lists/useLocalList'
import type { ChainDef } from '../../domain/store'

export default function StoreView() {
  const controller = useLocalList()
  const [selectedChain, setSelectedChain] = useState<string | null>(null)
  const [chainPrefs, setChainPrefs] = useState<Record<string, boolean>>({})

  useEffect(() => {
    const loadPrefs = async () => {
      const prefs = await controller.getChainPreferences()
      setChainPrefs(prefs)
    }
    void loadPrefs()
  }, [controller])

  const chainList: ChainDef[] = [
    { id: 'REWE', name: 'REWE', type: 'supermarket', oft: chainPrefs['REWE'] ?? true },
    { id: 'ALDI', name: 'ALDI', type: 'supermarket', oft: chainPrefs['ALDI'] ?? true },
    { id: 'Lidl', name: 'Lidl', type: 'supermarket', oft: chainPrefs['Lidl'] ?? true },
    { id: 'Kaufland', name: 'Kaufland', type: 'supermarket', oft: chainPrefs['Kaufland'] ?? true },
    { id: 'dm', name: 'dm', type: 'drugstore', oft: chainPrefs['dm'] ?? true },
  ]

  const selectChain = useCallback(
    async (chainId: string | null) => {
      await controller.selectChain(chainId)
      setSelectedChain(chainId)
    },
    [controller],
  )

  return (
    <section className="flex flex-col gap-3 sm:gap-4">
      <h2 className="text-lg font-bold">Läden</h2>
      <dl className="card divide-y divide-line px-4">
        {chainList.map((chain) => (
          <div key={chain.id} className="flex items-baseline justify-between gap-4 py-2">
            <dt className="font-medium text-ink-muted">{chain.name}</dt>
            <dd className="text-right">{chain.oft ? 'oft' : 'selten'}</dd>
          </div>
        ))}
      </dl>
      <div className="grid grid-cols-2 gap-2">
        {chainList.map((chain) => {
          const selected = selectedChain === chain.id
          return (
            <button
              key={chain.id}
              type="button"
              className={`flex min-h-20 items-center justify-center rounded-2xl border-2 px-3 font-semibold transition-colors ${
                selected ? 'border-primary bg-primary-soft text-primary' : 'border-line bg-card hover:border-primary'
              }`}
              onClick={() => selectChain(chain.id)}
              aria-label={`Wählen Kette ${chain.name}`}
            >
              {chain.name}
              {chain.id === 'dm' ? ' (Drugstore)' : ''}
            </button>
          )
        })}
      </div>
    </section>
  )
}
