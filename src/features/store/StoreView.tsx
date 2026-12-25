/* Store view (SPEC §9): store chain preferences and selection.
 * Three availability states: verfügbar (verfügbar), unbekannt (?), nicht verfügbar (nicht-verfügbar).
 */

import { useCallback, useEffect, useState } from 'react'
import { useLocalList } from '../lists/useLocalList'
import type { ChainDef } from '../../domain/store'
import styles from './store.module.css'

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
    <section className={styles.storeSection}>
      <h2 className={styles.storeTitle}>Stores</h2>
      <dl className={styles.storeList}>
        {chainList.map((chain) => (
          <div key={chain.id}>
            <dt>{chain.name}</dt>
            <dd>{chain.oft ? 'oft' : 'selten'}</dd>
          </div>
        ))}
      </dl>
      <div className={styles.storeGrid}>
        {chainList.map((chain) => {
          const selected = selectedChain === chain.id
          return (
            <button
              key={chain.id}
              type="button"
              className={selected ? styles.gridCellActive : styles.gridCell}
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