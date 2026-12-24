import { useCallback, useState } from 'react'
import styles from './localList.module.css'
import { useLocalList } from './useLocalList'
import { selectList, selectOpenItems } from '../../domain/selectors'
import { parseItemInput } from '../../lib/parseInput'

export default function LocalListView() {
  const { state, error, loading, addItem, checkItem, undoCheckItem, deleteItem } = useLocalList()
  const [newItemName, setNewItemName] = useState('')
  const [undoItemId, setUndoItemId] = useState<string | null>(null)

  if (loading) {
    return <p className={styles.loading}>Lädt…</p>
  }
  if (error !== null) {
    return <p className={styles.error}>{error}</p>
  }

  const list = state !== null ? selectList(state, 'default-list') : null
  const items = state !== null ? selectOpenItems(state, 'default-list') : []

  const handleAdd = useCallback(async () => {
    const name = newItemName.trim()
    if (name === '') {
      return
    }
    const parsed = parseItemInput(name)
    setNewItemName('')
    await addItem(parsed.name, parsed.qty ?? undefined)
  }, [newItemName, addItem])

  const handleCheck = useCallback(
    async (itemId: string) => {
      setUndoItemId(itemId)
      await checkItem(itemId)
    },
    [checkItem],
  )

  const handleUndo = useCallback(() => {
    if (undoItemId !== null) {
      setUndoItemId(null)
      void undoCheckItem(undoItemId)
    }
  }, [undoItemId, undoCheckItem])

  return (
    <div className={styles.root}>
      <header className={styles.header}>
        <h1 className={styles.title}>Einkaufszettel</h1>
      </header>
      <form
        className={styles.addForm}
        onSubmit={(event) => {
          event.preventDefault()
          void handleAdd()
        }}
      >
        <input
          className={styles.input}
          value={newItemName}
          onChange={(event) => setNewItemName(event.target.value)}
          placeholder="Artikel hinzufügen"
          aria-label="Artikel hinzufügen"
        />
        <button type="submit" className={styles.addButton}>
          Hinzufügen
        </button>
      </form>
      {list === null || items.length === 0 ? <p className={styles.empty}>Die Liste ist leer.</p> : null}
      <ul className={styles.tiles}>
        {items.map((item) => (
          <li
            key={item.itemId}
            className={styles.tile}
            aria-label={`${item.name}, ${item.qty.amount} ${item.qty.unit}`}
          >
            <button
              type="button"
              className={styles.checkButton}
              onClick={() => void handleCheck(item.itemId)}
              aria-label={item.done ? `Wieder aktivieren: ${item.name}` : `Abhaken: ${item.name}`}
            >
              ✔️
            </button>
            <span className={styles.itemName}>{item.name}</span>
            <span className={styles.qty}>
              {item.qty.amount} {item.qty.unit}
            </span>
            <button
              type="button"
              className={styles.deleteButton}
              onClick={() => void deleteItem(item.itemId)}
              aria-label={`Löschen: ${item.name}`}
            >
              Löschen
            </button>
          </li>
        ))}
      </ul>
      {undoItemId !== null ? (
        <div className={styles.snackbar}>
          Abgehakt. <button type="button" className={styles.undoButton} onClick={handleUndo}>Rückgängig</button>
        </div>
      ) : null}
      <p className={styles.hint}>Lokal gespeichert – funktioniert auch offline.</p>
    </div>
  )
}

