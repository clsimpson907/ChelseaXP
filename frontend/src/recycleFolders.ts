import { fixedLocations, locations, premadeModifiedAt, type FolderId, type LocationId, type SessionFolder } from './explorerLocations.ts'
import { hasSystem32InSystemFolder, isCriticalSystemFolder, system32FolderId } from './systemFiles.ts'

export type SessionFile = {
  id: 'credits' | 'about' | 'linkedin' | 'forkbomb' | 'herding-cats' | `picture-${string}` | `system-${string}`
  name: string
  parent: FolderId
  icon: string
  type: string
  modifiedAt: number
  imageSrc?: string
  textContent?: string
  openable?: boolean
}
export type DeletedFolder = { root: SessionFolder | SessionFile | FavoriteShortcut; isFile: boolean; descendants: SessionFolder[]; files: SessionFile[]; ancestors: SessionFolder[] }
export const deleteConfirmationIcon = '/icons/delete-confirmation.png'

export type FavoriteTarget = { id: string; name: string; icon: string; folder?: FolderId }
type FavoriteShortcut = {
  id: string; name: string; icon: string; parent: 'favorites'; shortcut: true; target: FavoriteTarget
}

export function favoriteShortcutId(targetId: string) {
  return 'favorite-' + targetId
}

export type ExplorerFavorites = {
  items: (FavoriteTarget & { broken?: boolean })[]
  open: (target: ExplorerFavorites['items'][number], openFolder: (id: FolderId) => void) => void
  copy: (id: string) => void
  clipboardReady: boolean
  paste: (now: number) => void
}
export type SessionItem = SessionFolder | SessionFile
type RemovedItems = ReadonlyMap<string, SessionItem>
export type RecoveryLog = { originals: RemovedItems; shredded: RemovedItems }
export type FolderState = {
  favorites: FavoriteTarget[]
  folders: SessionFolder[]
  files: SessionFile[]
  trash: DeletedFolder[]
  locationDates: Partial<Record<LocationId, number>>
  recovery: RecoveryLog
}

export function createRecoveryLog(items: SessionItem[]): RecoveryLog {
  return { originals: new Map(items.map((item) => [item.id, item])), shredded: new Map() }
}

export function registerPremadeFiles(log: RecoveryLog, files: SessionFile[], inShreddedFolder = false): RecoveryLog {
  const originals = new Map(log.originals)
  for (const file of files) originals.set(file.id, file)
  const shredded = inShreddedFolder ? new Map([...log.shredded, ...files.map((file) => [file.id, file] as const)]) : log.shredded
  return { originals, shredded }
}

export function getFavoriteTarget(state: FolderState, id: string): FavoriteTarget | undefined {
  const file = state.files.find((item) => item.id === id)
  if (file) return { id, name: file.name, icon: file.icon }
  const folder = state.folders.find((item) => item.id === id)
  const fixed = Object.hasOwn(fixedLocations, id) ? fixedLocations[id as LocationId] : undefined
  if (folder) return { id, name: folder.name, icon: folder.icon, folder: folder.id }
  if (fixed && !['favorites', 'birby', 'chelseaxp-system'].includes(id)) {
    return { id, name: fixed.name, icon: fixed.icon, folder: id as LocationId }
  }
}

export function touchFolderPath(state: FolderState, id: FolderId, modifiedAt: number): FolderState {
  const byId = new Map(state.folders.map((folder) => [folder.id, folder]))
  const changed = new Set<FolderId>()
  const locationDates = { ...state.locationDates }
  let parent: FolderId | null | undefined = id
  while (parent) {
    changed.add(parent)
    if (Object.hasOwn(fixedLocations, parent)) {
      const location = parent as LocationId
      locationDates[location] = modifiedAt
      parent = fixedLocations[location]!.parent
    } else {
      parent = byId.get(parent)?.parent
    }
  }
  return {
    ...state,
    locationDates,
    folders: state.folders.map((folder) => changed.has(folder.id) ? { ...folder, modifiedAt } : folder),
  }
}

export function shreddableFolderIds(folders: SessionFolder[]) {
  const byId = new Map(folders.map((folder) => [folder.id, folder]))
  const eligible = new Set(byId.keys())
  // Keep system32 and its ancestors out of ordinary folder targeting.
  for (let folder = byId.get(system32FolderId); folder; folder = byId.get(folder.parent)) {
    eligible.delete(folder.id)
  }
  return eligible
}

function descendantFolders(folders: SessionFolder[], roots: FolderId[]) {
  const visited = new Set(roots)
  const descendants: SessionFolder[] = []
  const queue = [...roots]
  for (const parent of queue) {
    for (const child of folders) {
      if (child.parent !== parent || visited.has(child.id)) continue
      visited.add(child.id)
      descendants.push(child)
      queue.push(child.id)
    }
  }
  return descendants
}

export function shredVirtualItems(state: FolderState, ids: string[], now: number): FolderState {
  const targets = new Set(ids)
  const eligible = shreddableFolderIds(state.folders)
  if (targets.has(system32FolderId) && hasSystem32InSystemFolder(state.folders)) eligible.add(system32FolderId)
  const roots = state.folders.filter(({ id }) => targets.has(id) && eligible.has(id))
  const descendants = descendantFolders(state.folders, roots.map(({ id }) => id))
  const removedFolders = new Set([...roots, ...descendants].map(({ id }) => id))
  const destroyed = new Set<string>(removedFolders)
  const changed = new Set<FolderId>()
  const shredded = new Map(state.recovery.shredded)
  for (const folder of [...roots, ...descendants]) {
    shredded.set(folder.id, folder)
    if (!removedFolders.has(folder.parent)) changed.add(folder.parent)
  }
  const files = state.files.filter((file) => {
    const { id, parent } = file
    if (!targets.has(id) && !removedFolders.has(parent)) return true
    destroyed.add(id)
    if (!removedFolders.has(parent)) changed.add(parent)
    shredded.set(id, file)
    return false
  })
  if (!destroyed.size) return state

  const favorites = state.favorites.map((favorite) =>
    destroyed.has(favorite.id) ? getFavoriteTarget(state, favorite.id) ?? favorite : favorite,
  )
  if (favorites.some(({ id }) => destroyed.has(id))) changed.add('favorites')
  const folders = state.folders.filter(({ id }) => !removedFolders.has(id))
  const updated: FolderState = { ...state, folders, files, favorites, recovery: { ...state.recovery, shredded } }
  return [...changed].reduce((current, parent) => touchFolderPath(current, parent, now), updated)
}

export function recycleFolder(state: FolderState, id: string, now: number): FolderState {
  const byId = new Map(state.folders.map((folder) => [folder.id, folder]))
  const file = state.files.find((item) => item.id === id)
  const favorite = state.favorites.find((item) => favoriteShortcutId(item.id) === id)
  if (favorite) {
    const liveTarget = getFavoriteTarget(state, favorite.id)
    const target = liveTarget ?? favorite
    const root: FavoriteShortcut = {
      id, target, name: target.name, icon: liveTarget?.icon ?? deleteConfirmationIcon,
      parent: 'favorites', shortcut: true,
    }
    return touchFolderPath({
      ...state, favorites: state.favorites.filter((item) => item.id !== favorite.id),
      trash: [...state.trash.filter((item) => item.root.id !== id), { root, isFile: false, descendants: [], files: [], ancestors: [] }],
    }, 'favorites', now)
  }
  // The fixed system folder remains the recovery location for its deleted contents.
  const systemRoot = id === 'chelseaxp-system' ? {
    id, ...locations[id], modifiedAt: state.locationDates[id] ?? premadeModifiedAt,
  } as const : undefined
  const root = file ?? byId.get(id as FolderId) ?? systemRoot
  if (!root) return state

  const ancestors: SessionFolder[] = []
  for (let parent = byId.get(root.parent); parent; parent = byId.get(parent.parent)) {
    ancestors.unshift(parent)
  }

  const descendants = 'type' in root ? [] : descendantFolders(state.folders, [root.id])
  const removed = new Set<string>([id, ...descendants.map((folder) => folder.id)])

  const files = state.files.filter((file) => file.id !== id && !removed.has(file.parent))
  const favorites = state.favorites.map((favorite) => getFavoriteTarget(state, favorite.id) ?? favorite)
  const brokeFavorite = favorites.some(({ id: targetId }) => removed.has(targetId) ||
    state.files.some((file) => file.id === targetId && removed.has(file.parent)))
  const removedFiles = state.files.filter((item) => removed.has(item.parent))
  const shredded = new Map(state.recovery.shredded)
  for (const removedId of removed) shredded.delete(removedId)
  for (const { id: fileId } of removedFiles) shredded.delete(fileId)
  const recycled = touchFolderPath({
    ...state,
    folders: state.folders.filter((folder) => !removed.has(folder.id)),
    files,
    favorites,
    recovery: { ...state.recovery, shredded },
    trash: [...state.trash, { root, isFile: Boolean(file), descendants, ancestors, files: removedFiles }],
  }, root.parent, now)
  return brokeFavorite ? touchFolderPath(recycled, 'favorites', now) : recycled
}

export function restoreFolder(state: FolderState, id: string, now: number): FolderState {
  const entry = state.trash.find(({ root }) => root.id === id)
  if (!entry) return state
  if ('shortcut' in entry.root) {
    const target = entry.root.target
    const favorites = state.favorites.some((favorite) => favorite.id === target.id) ? state.favorites : [...state.favorites, target]
    return touchFolderPath({
      ...state, favorites, trash: state.trash.filter((item) => item !== entry),
    }, 'favorites', now)
  }

  const folders = [...state.folders]
  let parent = entry.ancestors[0]?.parent ?? entry.root.parent
  for (const ancestor of entry.ancestors) {
    const existing = folders.find((folder) => folder.id === ancestor.id) ??
      folders.find((folder) => folder.parent === parent && folder.name.toLowerCase() === ancestor.name.toLowerCase())
    if (existing) {
      parent = existing.id
      continue
    }

    folders.push({ ...ancestor, parent, modifiedAt: now })
    parent = ancestor.id
  }

  const missingDescendants = entry.descendants.filter(({ id: childId }) => !folders.some((folder) => folder.id === childId))
  const recreated = folders.find((folder) => folder.id === id)
  if (recreated) {
    return touchFolderPath({ ...state, folders: [...folders, ...missingDescendants], files: [...state.files, ...entry.files], trash: state.trash.filter((item) => item !== entry) }, recreated.id, now)
  }

  const siblings = [...Object.values(fixedLocations), ...folders, ...state.files].filter((folder) => folder.parent === parent)
  let name = entry.root.name
  for (let suffix = 2; siblings.some((folder) => folder.name.toLowerCase() === name.toLowerCase()); suffix += 1) {
    name = entry.root.name + ' (' + suffix + ')'
  }

  return touchFolderPath({
    ...state,
    folders: !entry.isFile ? [...folders, { ...(entry.root as SessionFolder), parent, name }, ...missingDescendants] : folders,
    files: entry.isFile ? [...state.files, { ...(entry.root as SessionFile), parent, name }] : [...state.files, ...entry.files],
    trash: state.trash.filter((item) => item !== entry),
  }, parent, now)
}

export function favoriteTargetId(state: FolderState, id: string) {
  return state.favorites.find((item) => favoriteShortcutId(item.id) === id)?.id ?? id
}

export function getDragActions(state: FolderState, id: string) {
  const moveDenied = isCriticalSystemFolder(id)
  const movable = !moveDenied && (state.folders.some((item) => item.id === id) || state.files.some((item) => item.id === id))
  const recyclable = movable || moveDenied || state.favorites.some((item) => favoriteShortcutId(item.id) === id)
  return { movable, moveDenied, recyclable, favoritable: Boolean(getFavoriteTarget(state, favoriteTargetId(state, id))) }
}

export function isItemMoveDestination(id: FolderId) {
  return !['computer', 'disk', 'network', 'recycle', 'favorites', 'published-complaints', 'birby', 'chelseaxp-system'].includes(id)
}

export function moveItem(state: FolderState, id: string, destination: FolderId, now: number): FolderState {
  if (isCriticalSystemFolder(id)) return state
  const item = [...state.folders, ...state.files].find((entry) => entry.id === id)
  if (!item || item.parent === destination ||
      !isItemMoveDestination(destination)) return state
  const target = Object.hasOwn(fixedLocations, destination) ? fixedLocations[destination as LocationId]
    : state.folders.find((folder) => folder.id === destination)
  if (!target) return state

  let parent: FolderId | null | undefined = destination
  while (parent) {
    if (parent === id) return state
    const location: (typeof fixedLocations)[LocationId] = Object.hasOwn(fixedLocations, parent) ? fixedLocations[parent as LocationId] : undefined
    parent = location ? location.parent : state.folders.find((folder) => folder.id === parent)?.parent
  }
  if ([...Object.values(fixedLocations), ...state.folders, ...state.files]
    .some((entry) => entry.parent === destination && entry.name.toLowerCase() === item.name.toLowerCase())) return state

  const moved = {
    ...state,
    folders: state.folders.map((folder) => folder.id === id ? { ...folder, parent: destination } : folder),
    files: state.files.map((file) => file.id === id ? { ...file, parent: destination } : file),
  }
  return touchFolderPath(touchFolderPath(moved, item.parent, now), destination, now)
}
