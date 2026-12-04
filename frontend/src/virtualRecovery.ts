import { fixedLocations, type FolderId, type SessionFolder } from './explorerLocations.ts'
import { touchFolderPath, type DeletedFolder, type FolderState, type SessionFile, type SessionItem } from './recycleFolders.ts'

function isFile(item: SessionItem): item is SessionFile {
  return 'type' in item
}

function availableName(item: SessionItem, names: Set<string>, mode: 'round' | 'crash') {
  if (!names.has(item.name.toLowerCase())) return item.name
  const dot = isFile(item) ? item.name.lastIndexOf('.') : -1
  const base = dot > 0 ? item.name.slice(0, dot) : item.name
  const extension = dot > 0 ? item.name.slice(dot) : ''
  for (let number = 1; ; number++) {
    const suffix = mode === 'crash' ? `(${number})` : number === 1 ? ' (restored)' : ` (restored ${number})`
    const candidate = base + suffix + extension
    if (!names.has(candidate.toLowerCase())) return candidate
  }
}

function removeRecoveredItems(entry: DeletedFolder, recovered: Set<string>): DeletedFolder[] {
  if ('shortcut' in entry.root) return [entry]
  const folders = isFile(entry.root) ? entry.descendants : [entry.root, ...entry.descendants]
  const files = isFile(entry.root) ? [entry.root, ...entry.files] : entry.files
  const all = [...folders, ...files]
  if (!all.some(({ id }) => recovered.has(id))) return [entry]

  // Keep any still-deleted parts of the tree recoverable through the Recycle Bin.
  const remaining = all.filter(({ id }) => !recovered.has(id))
  const byId = new Map([...entry.ancestors, ...folders].map((folder) => [folder.id, folder]))
  const children = new Map<FolderId, SessionItem[]>()
  const remainingFolders = new Set(remaining.filter((item) => !isFile(item)).map((item) => item.id))
  for (const item of remaining) {
    const siblings = children.get(item.parent) ?? []
    siblings.push(item)
    children.set(item.parent, siblings)
  }

  return remaining.filter(({ parent }) => !remainingFolders.has(parent)).map((root) => {
    const descendants: SessionFolder[] = []
    const files: DeletedFolder['files'] = []
    const queue = [root]
    for (const item of queue) {
      if (isFile(item)) continue
      for (const child of children.get(item.id) ?? []) {
        if (isFile(child)) files.push(child)
        else {
          descendants.push(child)
          queue.push(child)
        }
      }
    }
    const ancestors: SessionFolder[] = []
    for (let parent = byId.get(root.parent); parent; parent = byId.get(parent.parent)) {
      if (!Object.hasOwn(fixedLocations, parent.id)) ancestors.unshift(parent)
    }
    return { root, isFile: isFile(root), descendants, files, ancestors }
  })
}

export function repairVirtualFiles(state: FolderState, mode: 'round' | 'crash', now: number): FolderState {
  // Closing the portal undoes cat damage. A crash also rebuilds the original system layout.
  return mode === 'crash' ? restoreBuiltIns(state) : restoreShreddedItems(state, now)
}

function restoreBuiltIns(state: FolderState): FolderState {
  const { originals, shredded } = state.recovery
  const items = new Map(originals)
  const recovered = new Set([...originals.keys(), 'chelseaxp-system'])
  const namesByParent = new Map<FolderId | null, Set<string>>()

  function siblingNames(parent: FolderId | null) {
    let names = namesByParent.get(parent)
    if (!names) {
      names = new Set<string>()
      namesByParent.set(parent, names)
    }
    return names
  }

  for (const { name, parent } of [...Object.values(fixedLocations), ...items.values()]) {
    siblingNames(parent).add(name.toLowerCase())
  }

  const liveItems = [...state.folders, ...state.files]
  const liveIds = new Set(liveItems.map(({ id }) => id))
  const customShredded = [...shredded.values()].filter(({ id }) => !originals.has(id) && !liveIds.has(id))
  const customItems = [...liveItems.filter(({ id }) => !originals.has(id)), ...customShredded]
  const folderIds = new Set([...Object.keys(fixedLocations), ...[...items.values(), ...customItems]
    .filter((item) => !isFile(item)).map(({ id }) => id)])
  const conflicts: SessionItem[] = []

  // Reserve all available custom names before generating numbered names for collisions.
  for (const item of customItems) {
    const placed = folderIds.has(item.parent) ? item : { ...item, parent: 'desktop' as const }
    const names = siblingNames(placed.parent)
    if (names.has(placed.name.toLowerCase())) conflicts.push(placed)
    else {
      items.set(placed.id, placed)
      names.add(placed.name.toLowerCase())
    }
  }
  for (const item of conflicts) {
    const names = siblingNames(item.parent)
    const name = availableName(item, names, 'crash')
    items.set(item.id, isFile(item) ? { ...item, name } : { ...item, name, renamed: true })
    names.add(name.toLowerCase())
  }
  for (const { id } of customShredded) recovered.add(id)

  const trash = state.trash.flatMap((entry) => removeRecoveredItems(entry, recovered)).map((entry) => {
    // Restoring a custom item can start at its deepest surviving ancestor, even if that folder moved during repair.
    const liveAncestor = entry.ancestors.findLastIndex(({ id }) => folderIds.has(id))
    return liveAncestor > 0 ? { ...entry, ancestors: entry.ancestors.slice(liveAncestor) } : entry
  })
  const restored = [...items.values()]
  return {
    ...state,
    folders: restored.filter((item): item is SessionFolder => !isFile(item)),
    files: restored.filter(isFile),
    trash,
    recovery: { originals, shredded: new Map() },
  }
}

function restoreShreddedItems(state: FolderState, now: number): FolderState {
  const { originals, shredded } = state.recovery
  if (!shredded.size) return state
  const folders = new Map(state.folders.map((item) => [item.id, item]))
  const files = new Map(state.files.map((item) => [item.id, item]))
  const restoring = new Set<string>()
  const recovered = new Set<string>()
  const changed = new Set<FolderId>()

  function ensureFolder(id: FolderId): boolean {
    if (Object.hasOwn(fixedLocations, id) || folders.has(id)) return true
    const item = shredded.get(id)
    if (item && !isFile(item)) restore(item)
    return folders.has(id)
  }

  function restore(item: SessionItem) {
    if (restoring.has(item.id)) return
    recovered.add(item.id)
    if (isFile(item) ? files.has(item.id) : folders.has(item.id) || Object.hasOwn(fixedLocations, item.id)) return

    restoring.add(item.id)
    // Recover a shredded parent first so its contents follow it even if it needs a new name.
    const originalParent = originals.get(item.id)?.parent
    const parent = ensureFolder(item.parent) ? item.parent
      : originalParent && ensureFolder(originalParent) ? originalParent : 'desktop'
    const names = new Set([...Object.values(fixedLocations), ...folders.values(), ...files.values()]
      .filter((entry) => entry.parent === parent).map((entry) => entry.name.toLowerCase()))
    const name = availableName(item, names, 'round')
    if (isFile(item)) files.set(item.id, { ...item, name, parent })
    else folders.set(item.id, { ...item, name, parent, renamed: item.renamed || name !== item.name })
    changed.add(parent)
    restoring.delete(item.id)
  }

  for (const item of shredded.values()) restore(item)
  if (state.favorites.some(({ id }) => recovered.has(id))) changed.add('favorites')
  const repaired: FolderState = {
    ...state,
    folders: [...folders.values()],
    files: [...files.values()],
    trash: state.trash.flatMap((entry) => removeRecoveredItems(entry, recovered)),
    recovery: { originals, shredded: new Map() },
  }
  return [...changed].reduce((current, folder) => touchFolderPath(current, folder, now), repaired)
}
