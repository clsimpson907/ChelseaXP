import type { RevealableFolder, VirtualFileSystem } from './virtualFileSystem'
import { favoriteShortcutId, shreddableFolderIds } from './recycleFolders'
import { useNavigation } from './useNavigation'
import { useSoundControls } from './siteSounds'
import { dropItem, type dragItem } from './explorerDrag'
import type { DeletedFolder, ExplorerFavorites, SessionFile } from './recycleFolders'
import ExplorerDialog from './ExplorerDialog'
import { getPublishedCopies, refreshPublishedCopies, subscribeToPublishedCopies } from './publishedComplaints'
import AddressPicker from './AddressPicker'
import NavigationHistory from './NavigationHistory'
import ToolbarDropdown from './ToolbarDropdown'
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react'
import InsertDiskDialog from './InsertDiskDialog'
import ExplorerItemDialog from './ExplorerItemDialog'
import SearchCompanion, { type SearchCriteria } from './SearchCompanion'
import ChromeOverflow from './ChromeOverflow'
import ExplorerMenuBar from './ExplorerMenuBar'
import TaskPane, { TaskSection } from './TaskPane'
import { canCreateFolder, pictureLocations, type FolderId, type SessionFolder } from './explorerLocations'
import { system32FolderId } from './systemFiles'

type Entry = { recyclable?: boolean; favoriteId?: string; modifiedAt?: number; id: string; name: string; icon: string; type: string; imageSrc?: string; textContent?: string; folder?: FolderId; file?: SessionFile['id']; open?: () => void }
function isDrive(entry: Entry) {
  return entry.id === 'disk' || entry.type === 'Removable Drive'
}

export type DesktopItem = Entry & { open: () => void; movable?: boolean }
const modifiedDateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'long' })
const modifiedTimeFormat = new Intl.DateTimeFormat('en-US', { timeStyle: 'short' })

const views = ['Thumbnails', 'Tiles', 'Icons', 'List', 'Details'] as const
type View = (typeof views)[number] | 'Filmstrip'

function Icon({ icon, size = 16 }: { icon: string; size?: number }) {
  return <img src={icon.startsWith('/') ? icon : '/icons/' + icon + '.png'} alt="" width={size} height={size} />
}

export default function DocumentExplorer({
  onCaptionChange, initialFolder, initialSearch, fileSystem, setContentsVisible, active, selection, setSelection, openHelp, openControlPanel, sessionFolders, sessionFiles, openFile, move, addFolder, renameFolder, deleteFolder, desktopItems, recycleBin, favorites, drag,
}: {
  onCaptionChange: (caption: string, icon: string) => void
  fileSystem: VirtualFileSystem
  setContentsVisible: (folder: RevealableFolder, visible: boolean) => void
  initialFolder: FolderId
  initialSearch?: boolean
  active: boolean
  selection: string | null
  setSelection: (id: string | null) => void
  openHelp: () => void
  openControlPanel: () => void
  sessionFolders: SessionFolder[]
  sessionFiles: SessionFile[]
  openFile: (id: SessionFile['id'], openedFrom?: FolderId) => void
  move: (id: string, parent: FolderId, now: number) => void
  desktopItems: DesktopItem[]
  drag: (id: string) => ReturnType<typeof dragItem>
  favorites: ExplorerFavorites
  addFolder: (parent: FolderId) => SessionFolder
  renameFolder: (id: FolderId, name: string) => string | undefined
  deleteFolder: (id: string, now: number) => void
  recycleBin: {
    trash: DeletedFolder[]
    restore: (id: string) => void
    restoreAll: () => void
    empty: () => void
    hidingComplaints: boolean
  }
}) {
  const { playSound } = useSoundControls()
  const history = useNavigation<FolderId[]>(() => {
    const path = [initialFolder]
    const getParent = (id: FolderId) => fileSystem.folders[id]?.parent
    let parent = getParent(initialFolder)
    while (parent) {
      path.push(parent)
      const id = parent
      parent = getParent(id)
    }
    return [path]
  })
  const [address, setAddress] = useState<FolderId | null>(null)
  const [emptyDrive, setEmptyDrive] = useState<{ drive: string; icon: string } | null>(null)
  const [accessDenied, setAccessDenied] = useState(false)
  const [itemDialog, setItemDialog] = useState<{ deleteName: string; isFolder: boolean; folder?: string } | { deniedName: string; operation: 'rename' | 'delete' } | null>(null)
  const [editing, setEditing] = useState<FolderId | null>(null)
  useEffect(() => {
    if (!editing) return
    renameInput.current?.focus()
    renameInput.current?.select()
  }, [editing])
  const [nameError, setNameError] = useState('')
  const [sidebar, setSidebar] = useState<'tasks' | 'folders' | 'search'>(initialSearch ? 'search' : 'tasks')
  const [search, setSearch] = useState<SearchCriteria | null>(null)
  const [viewPreferences, setViewPreferences] = useState<Partial<Record<FolderId | 'search-results', View>>>({})
  const [unavailablePhotos, setUnavailablePhotos] = useState(() => new Set<string>())
  const files = useRef<HTMLElement>(null)
  const lastPointer = useRef('')
  const renameInput = useRef<HTMLInputElement>(null)
  const { folders, folderIds, canBrowseFolder, canSeeContents } = fileSystem
  // An open location keeps its own visibility when an ancestor is hidden.
  const locationId = history.current.find((id) => folders[id]) ?? 'desktop'
  useEffect(() => { files.current?.scrollTo(0, 0) }, [locationId])
  const location = folders[locationId]
  const isDesktop = locationId === 'desktop'
  const isComputer = locationId === 'computer'
  const isMusic = locationId === 'music'
  const isPictureFolder = locationId === 'pictures' || pictureLocations.some((id) => id === locationId)
  const isProtectedDisk = locationId === 'disk'
  const isSystemRoot = locationId === 'chelseaxp-system'
  const revealableFolder = locationId === 'disk' || locationId === 'chelseaxp-system' ? locationId : null
  const visibility = fileSystem.contentsVisibility(locationId)
  const hiddenContents = visibility !== 'visible'
  const catsCanReachEntries = !hiddenContents && canBrowseFolder(locationId)
  const shreddableFolders = shreddableFolderIds(sessionFolders)
  const addressId = address && canBrowseFolder(address) ? address : locationId
  const deleteTarget = itemDialog && 'deleteName' in itemDialog ? itemDialog : null
  const denied = itemDialog && 'deniedName' in itemDialog ? itemDialog : null
  const { back, forward } = history.destinations(([id]) => canNavigateTo(id) ? folders[id].name : undefined)

  function canNavigateTo(id: FolderId) {
    return canBrowseFolder(id) || id === location.parent ||
      (!hiddenContents && folders[id]?.parent === locationId)
  }

  function ancestors(id: FolderId): FolderId[] {
    const parent = folders[id].parent
    return parent ? [id, ...ancestors(parent)] : [id]
  }
  const isSystemFolder = isSystemRoot || visibility === 'protected'
  const addressParts = ancestors(addressId).reverse().filter((id) =>
    id === addressId || (id !== 'desktop' && id !== 'computer' && addressId !== 'disk'))
  function getOtherPlaces(): FolderId[] {
    switch (locationId) {
      case 'documents': return ['desktop', 'computer', 'network']
      case 'desktop': return ['documents', 'network']
      case 'computer': return ['network', 'documents']
      case 'disk': return ['computer', 'documents', 'network']
      case 'recycle': return ['desktop', 'documents', 'computer', 'network']
      case 'network': return ['desktop', 'documents', 'computer']
    }

    const parent = location.parent
    const places: FolderId[] = []
    if (parent) places.push(parent)
    if (!parent || folders[parent].parent !== 'documents') places.push('documents')
    places.push('computer', 'network')
    return [...new Set(places)]
  }
  const otherPlaces = getOtherPlaces().filter(canNavigateTo)

  const published = useSyncExternalStore(subscribeToPublishedCopies, getPublishedCopies)
  useEffect(() => {
    if (locationId === 'recycle' || locationId === 'published-complaints') {
      void refreshPublishedCopies().catch(() => {})
    }
  }, [locationId])
  const [readingComplaint, setReadingComplaint] = useState<{ subject: string; message: string } | null>(null)
  const [confirmEmpty, setConfirmEmpty] = useState(false)
  const [restoring, setRestoring] = useState<string | null>(null)
  useEffect(() => {
    if (!restoring) return
    const timer = window.setTimeout(() => setRestoring(null), 1000)
    return () => window.clearTimeout(timer)
  }, [restoring])

  const isRecycleLocation = locationId === 'recycle' || locationId === 'published-complaints'
  const isFavorites = locationId === 'favorites'
  const canCreate = canCreateFolder(locationId, hiddenContents)

  function folderEntry(id: FolderId): Entry {
    const folder = folders[id]
    return { id, name: folder.name, icon: folder.icon, type: 'File Folder', folder: id, modifiedAt: folder.modifiedAt }
  }

  function folderPath(id: FolderId): string {
    if (id === 'disk') return 'C:\\'
    const folder = folders[id]
    return folder.parent ? folderPath(folder.parent) + ' › ' + folder.name : folder.name
  }

  const folderEntries: Entry[] = fileSystem.children(locationId, { alreadyOpen: true }).filter(({ folder }) => folder)
  const documentEntries: (Entry & { parent: FolderId | null })[] = fileSystem.fileEntries.map(({ file, ...entry }) => ({
    ...entry,
    file,
    open: file && entry.openable !== false
      ? () => openFile(file, entry.parent === locationId ? locationId : undefined)
      : undefined,
  }))
  const favoriteEntries: Entry[] = favorites.items.map((target) => ({
    id: favoriteShortcutId(target.id), recyclable: true, name: target.name, icon: target.icon, type: 'Shortcut',
    favoriteId: target.id, open: () => favorites.open(target, openLocation),
  }))
  const trashEntries: Entry[] = recycleBin.trash.map(({ root, isFile }) => ({
    id: root.id, name: root.name, icon: root.icon, type: 'shortcut' in root ? 'Deleted shortcut' : isFile ? 'Deleted file' : 'Deleted folder', modifiedAt: 'modifiedAt' in root ? root.modifiedAt : undefined,
  }))
  const complaintEntries: Entry[] = Object.entries(published).flatMap(([id, copy]) => copy ? [{
    id: 'complaint-' + id, name: copy.subject, icon: 'mail', type: 'Published complaint',
    open: () => setReadingComplaint(copy),
  }] : [])
  const removableDrives: Entry[] = [
    { id: 'floppy-drive', name: '3½ Floppy (A:)', icon: 'floppy-disk', drive: 'A:' },
    { id: 'cd-drive', name: 'CD Drive (D:)', icon: 'optical-drive', drive: 'D:' },
  ].map(({ drive, ...entry }) => ({ ...entry, type: 'Removable Drive', open: () => setEmptyDrive({ drive, icon: entry.icon }) }))
  const computerGroups = [
    { title: 'Files Stored on This Computer', entries: folderEntries.filter(({ id }) => id !== 'disk') },
    { title: 'Hard Disk Drives', entries: [{ ...folderEntry('disk'), type: 'Local Disk' }] },
    { title: 'Devices with Removable Storage', entries: removableDrives },
  ]
  const activeSearch = sidebar === 'search' ? search : null
  const searchWelcome = initialSearch && locationId === initialFolder && sidebar === 'search' && !activeSearch
  const showSearchResults = Boolean(activeSearch || searchWelcome)
  const filmstripAvailable = isPictureFolder && !showSearchResults
  const viewLocation = showSearchResults ? 'search-results' : locationId
  // Changing a view here belongs to this location in this Explorer window.
  const view = viewPreferences[viewLocation] ?? (filmstripAvailable ? 'Filmstrip' : 'Icons')
  const caption = showSearchResults ? 'Search Results' : location.name
  const captionIcon = showSearchResults ? 'search-results' : location.icon
  useEffect(() => onCaptionChange(caption, '/icons/' + captionIcon + '.png'), [caption, captionIcon, onCaptionChange])
  const entries = hiddenContents ? [] : activeSearch ? searchEntries(activeSearch)
    : isComputer ? computerGroups.flatMap((group) => group.entries)
    : (isDesktop ? desktopItems : isFavorites ? favoriteEntries : [...folderEntries,
      ...documentEntries.filter((file) => file.parent === locationId),
      ...(locationId === 'recycle' ? trashEntries : []),
      ...(locationId === 'published-complaints' && !recycleBin.hidingComplaints ? complaintEntries : [])
    ]).filter(({ id }) => id !== restoring && !(recycleBin.hidingComplaints && id === 'published-complaints'))
  if (isSystemFolder && !activeSearch) {
    entries.sort((a, b) => Number(Boolean(b.folder)) - Number(Boolean(a.folder)) || a.name.localeCompare(b.name))
  }

  function searchEntries({ name, scope, category, media }: SearchCriteria) {
    function isWithin(parent: FolderId | null): boolean {
      return !scope || (parent !== null && (parent === scope || isWithin(folders[parent].parent)))
    }

    const candidates = [
      ...folderIds.filter((id) => canBrowseFolder(id) && isWithin(folders[id].parent)).map(folderEntry),
      ...(scope === 'desktop' ? desktopItems.filter((item) => !item.movable && !item.folder) : []),
      ...documentEntries.filter(({ parent }) => parent && canSeeContents(parent) && isWithin(parent)),
    ]
    const query = name.trim().toLowerCase()
    return candidates.filter((entry) => {
      if (!entry.name.toLowerCase().includes(query)) return false
      if (category === 'all') return true
      if (category === 'documents') return !entry.folder && /\.(txt|pdf)$/i.test(entry.name)
      if (entry.folder) return false
      const types = [
        ['Pictures and photos', /\.(png|jpe?g|gif|webp)$/i],
        ['Music', /\.(mp3|wav|ogg)$/i],
        ['Video', /\.(mp4|webm|mov)$/i],
      ] as const
      return types.some(([label, extension]) => (!media.length || media.includes(label)) && extension.test(entry.name))
    })
  }

  function photoSource(entry: { imageSrc?: string } | undefined) {
    const src = entry?.imageSrc
    return src && !unavailablePhotos.has(src) ? src : undefined
  }

  function markPhotoUnavailable(src: string | undefined) {
    if (!src) return
    setUnavailablePhotos((current) => current.has(src) ? current : new Set(current).add(src))
  }

  function folderPhotos(folder: FolderId) {
    return fileSystem.children(folder).filter(photoSource).slice(0, 4)
  }

  const selected = entries.find((entry) => entry.id === selection)
  // Filmstrip previews the first picture on arrival and the first picture inside a selected folder.
  const previewItem = view === 'Filmstrip' ? selected ?? entries.find(photoSource) : undefined
  const preview = previewItem?.folder ? folderPhotos(previewItem.folder)[0] : previewItem
  const previewSource = photoSource(preview)
  const canOpenSelection = Boolean(selected?.folder || selected?.open)
  const modifiedAt = selected
    ? (selected.folder === 'disk' ? undefined : selected.modifiedAt)
    : (isProtectedDisk ? undefined : location.modifiedAt)
  const editable = sessionFolders.find((folder) => folder.id === (selected?.folder ?? selected?.id))
  const canRestore = Boolean(selected && isRecycleLocation && !activeSearch &&
    (selected.id === 'published-complaints' || selected.type === 'Published complaint' || selected.type.startsWith('Deleted ')))
  function restoreSelection() {
    if (!selected || !canRestore) return
    if (selected.type.startsWith('Deleted ')) recycleBin.restore(selected.id)
    else setRestoring(selected.id)
    setSelection(null)
  }

  const restoreLabel = selected ? 'Restore this item' : 'Restore all items'
  const canRunRestore = !recycleBin.hidingComplaints && (selected ? canRestore : isRecycleLocation)
  function runRestore() {
    if (!canRunRestore) return
    if (selected) restoreSelection()
    else recycleBin.restoreAll()
  }

  const canManageSelection = !isRecycleLocation && selected && selected.id !== 'recycle' && selected.id !== 'published-complaints' && !isDrive(selected)
  const copyId = !isRecycleLocation && selected
    ? selected.favoriteId ?? selected.folder ?? (selected.recyclable || sessionFiles.some((file) => file.id === selected.id) ? selected.id : undefined)
    : undefined
  const canCopy = Boolean(copyId && !['favorites', 'birby', 'chelseaxp-system'].includes(copyId))
  const canPaste = isFavorites && !activeSearch && favorites.clipboardReady

  function copySelection() {
    if (canCopy && copyId) favorites.copy(copyId)
  }

  const itemKind = selected?.type === 'Shortcut' ? 'shortcut' : selected?.folder ? 'folder' : 'file'

  function deleteSelection() {
    if (!selected || !canManageSelection || itemDialog || emptyDrive) return
    setItemDialog({ deleteName: selected.name, isFolder: itemKind === 'folder', folder: (selected.folder === 'chelseaxp-system' ? selected.folder : editable?.id) ?? sessionFiles.find((file) => file.id === selected.id)?.id ?? (selected.recyclable ? selected.id : undefined) })
  }

  function renameSelection() {
    if (!selected || !canManageSelection) return
    if (editable) setEditing(editable.id)
    else setItemDialog({ deniedName: selected.name, operation: 'rename' })
  }

  function resetFolderState() {
    setAddress(null)
    setSelection(null)
    setEditing(null)
    setNameError('')
    setSearch(null)
  }

  function setProtectedContentsVisible(visible: boolean) {
    if (!revealableFolder) return
    setContentsVisible(revealableFolder, visible)
    resetFolderState()
  }

  function openLocation(id: FolderId) {
    if (!canNavigateTo(id)) return
    if (id === 'birby') {
      setAccessDenied(true)
      return
    }
    resetFolderState()
    if (id === locationId) return
    history.push(ancestors(id))
    playSound('explore')
  }

  function travel(index: number) {
    const destination = history.entries[index]?.find(canNavigateTo)
    resetFolderState()
    history.select(index)
    if (destination && destination !== locationId) playSound('explore')
  }

  function folderTree(parent: FolderId | null, depth = 0): { id: FolderId; depth: number }[] {
    return folderIds.filter((id) => folders[id].parent === parent)
      .flatMap((id) => [{ id, depth }, ...(canSeeContents(id) ? folderTree(id, depth + 1) : [])])
  }

  function openEntry(entry: Entry) {
    if (entry.folder) openLocation(entry.folder)
    else if (entry.open) entry.open()
  }

  function focusFiles() {
    requestAnimationFrame(() => files.current?.focus({ preventScroll: true }))
  }

  function dismissItemDialog() {
    setItemDialog(null)
    focusFiles()
  }

  const runItemShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (!selected || event.defaultPrevented || event.repeat || event.isComposing ||
      event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
      (event.key !== 'Enter' && event.key !== 'Delete')) return

    const target = event.target
    const explorer = files.current?.closest('.app-window')
    if (!(target instanceof HTMLElement) || !explorer ||
      (target !== document.body && !explorer.contains(target)) ||
      target.isContentEditable ||
      target.closest('input, textarea, select, dialog, a, .explorer-menu-bar, [popover]') ||
      document.querySelector('dialog[open], #start-menu, :popover-open')) return

    const button = target.closest('button')
    if (button && (event.key === 'Enter' || !button.matches('.explorer-item'))) return

    if (event.key === 'Delete' && canManageSelection) {
      event.preventDefault()
      deleteSelection()
    } else if (event.key === 'Enter') {
      event.preventDefault()
      openEntry(selected)
    }
  })

  useEffect(() => {
    if (!active) return
    const onKeyDown = (event: KeyboardEvent) => runItemShortcut(event)
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [active])

  function createFolder() {
    if (!canCreate) return
    setSidebar('tasks')
    setSearch(null)
    const folder = addFolder(locationId)
    setSelection(folder.id)
    setEditing(folder.id)
    setNameError('')
  }

  function finishName(id: FolderId, name: string) {
    const error = renameFolder(id, name)
    setNameError(error ?? '')
    if (error) return false
    setEditing(null)
    return true
  }

  function toggleSidebar(next: typeof sidebar) {
    setSidebar(sidebar === next ? 'tasks' : next)
    setSearch(null)
    setSelection(null)
  }

  const availableViews: readonly View[] = filmstripAvailable ? ['Filmstrip', ...views] : views
  const viewCommands = availableViews.map((option) => ({
    label: option, checked: view === option, disabled: hiddenContents,
    action: () => setViewPreferences((current) => ({ ...current, [viewLocation]: option })),
  }))
  const menuActions: Record<string, { label: string; action: () => void; disabled?: boolean; checked?: boolean }[]> = {
    File: [
      { label: 'Open', action: () => { if (selected) openEntry(selected) }, disabled: !canOpenSelection },
      ...(isRecycleLocation ? [{ label: 'Empty the Recycle Bin', action: () => setConfirmEmpty(true), disabled: recycleBin.hidingComplaints }] : []),
      ...(isRecycleLocation ? [{ label: restoreLabel, action: runRestore, disabled: !canRunRestore }] : []),
      { label: 'Make a new folder', action: createFolder, disabled: !canCreate },
    ],
    Edit: [
      { label: 'Copy', action: copySelection, disabled: !canCopy },
      { label: 'Paste', action: () => favorites.paste(Date.now()), disabled: !canPaste },
      { label: 'Rename', action: renameSelection, disabled: !canManageSelection || Boolean(selected?.favoriteId) },
      { label: 'Clear selection', action: () => setSelection(null), disabled: !selected },
    ],
    View: viewCommands,
    Favorites: favorites.items.map((target) => ({ label: target.name, action: () => favorites.open(target, openLocation) })),
    Tools: [
      { label: 'Search', action: () => toggleSidebar('search') },
      { label: 'Folders', action: () => toggleSidebar('folders') },
    ],
    Help: [{ label: 'Help and Support', action: openHelp }],
  }

  function renderEntryIcon(entry: Entry, iconSize: number) {
    if (view === 'Thumbnails' || view === 'Filmstrip') {
      const src = photoSource(entry)
      if (src) {
        return <img className="explorer-photo-thumbnail" src={src} alt="" width={88} height={88} loading="lazy" draggable={false}
          referrerPolicy="no-referrer" onError={() => markPhotoUnavailable(src)} />
      }
      const photos = entry.folder ? folderPhotos(entry.folder) : []
      if (photos.length) {
        return <span className="explorer-folder-thumbnail" aria-hidden="true">
          <span className="explorer-folder-thumbnail-photos">
            {photos.map((photo) => <img key={photo.id} src={photo.imageSrc} alt="" loading="lazy" draggable={false}
              referrerPolicy="no-referrer" onError={() => markPhotoUnavailable(photo.imageSrc)} />)}
          </span>
        </span>
      }
    }
    return <Icon icon={entry.icon} size={iconSize} />
  }

  function renderEntries(items: Entry[]) {
    const iconSize = view === 'List' || view === 'Details' ? 16 : 44
    return <ul key={view === 'Filmstrip' ? locationId : undefined}
      className="explorer-items" data-view={view}
      onKeyDown={view === 'Filmstrip' ? (event) => {
        if ((event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') ||
            event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
            !(event.target instanceof HTMLButtonElement)) return

        const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button.explorer-item'))
        const index = buttons.indexOf(event.target)
        if (index < 0) return
        event.preventDefault()
        const next = buttons[index + (event.key === 'ArrowLeft' ? -1 : 1)]
        const id = next?.dataset.entryId
        if (!id) return
        setSelection(id)
        next.focus({ preventScroll: true })
        next.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      } : undefined}>
      {items.map((entry) => <li key={entry.id}>
        {editing === entry.id && entry.folder ? <form className="explorer-item explorer-rename" onSubmit={(event) => {
          event.preventDefault()
          finishName(entry.folder!, String(new FormData(event.currentTarget).get('name')))
        }}>
          <Icon icon={entry.icon} size={iconSize} />
          <input name="name" aria-label="Folder name" defaultValue={entry.name} maxLength={80}
            ref={renameInput}
            onBlur={(event) => {
              if (!finishName(entry.folder!, event.currentTarget.value)) setEditing(null)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') { setEditing(null); setNameError(''); files.current?.focus() }
            }} />
          {view === 'Details' && <small>{entry.type}</small>}
        </form> : <button type="button" className="explorer-item" aria-pressed={selection === entry.id}
          data-explorer-file={catsCanReachEntries ? entry.file : undefined}
          data-cat-folder={catsCanReachEntries && entry.folder && shreddableFolders.has(entry.folder) ? entry.folder : undefined}
          data-cat-system32={isSystemRoot && catsCanReachEntries && entry.folder === system32FolderId ? entry.folder : undefined}
          data-cat-nav={entry.folder === 'disk' ? 'open-drive' : entry.folder === 'chelseaxp-system' ? 'open-system' : undefined}
          data-entry-id={view === 'Filmstrip' ? entry.id : undefined}
          data-drive={isDrive(entry) || undefined}
          {...(!isRecycleLocation ? drag(entry.folder ?? entry.id) : {})}
          {...(entry.folder ? dropItem(entry.folder, move) : {})}
          onPointerDown={(event) => { lastPointer.current = event.pointerType }}
          onClick={(event) => {
            setSelection(entry.id)
            if (event.detail === 0 || lastPointer.current === 'touch') openEntry(entry)
          }}
          onDoubleClick={() => openEntry(entry)}>
          {renderEntryIcon(entry, iconSize)}
          <span className="explorer-item-label" title={entry.name}>{entry.name}</span>
          {view === 'Details' && <small>{entry.type}</small>}
        </button>}
      </li>)}
    </ul>
  }

  return (
    <div className="explorer xp-file-explorer" data-cat-location={showSearchResults ? undefined : locationId} onKeyDown={(event) => {
      if (event.repeat || event.altKey || event.shiftKey || event.nativeEvent.isComposing ||
        !(event.target instanceof HTMLElement) || event.target.isContentEditable ||
        event.target.closest('input, textarea, select, dialog')) return

      if (event.ctrlKey || event.metaKey) {
        const key = event.key.toLowerCase()
        if ((key === 'c' && canCopy) || (key === 'v' && canPaste)) {
          event.preventDefault()
          if (key === 'c') copySelection()
          else favorites.paste(Math.round(performance.timeOrigin + event.timeStamp))
        }
      }
    }}>
      {accessDenied && <ExplorerDialog title="Birby" onClose={() => setAccessDenied(false)}>
        <div className="folder-delete-error"><Icon icon="critical" size={32} /> Access is denied.</div>
      </ExplorerDialog>}
      {confirmEmpty && <ExplorerDialog title="Confirm Empty Recycle Bin"
        onClose={() => setConfirmEmpty(false)} onConfirm={() => {
          recycleBin.empty()
          setSelection(null)
          setConfirmEmpty(false)
        }}>
        <p>Are you sure you want to empty the Recycle Bin?</p>
      </ExplorerDialog>}
      {readingComplaint && !recycleBin.hidingComplaints && <ExplorerDialog title={readingComplaint.subject} onClose={() => setReadingComplaint(null)}>
        <div className="published-complaint-message">{readingComplaint.message}</div>
      </ExplorerDialog>}
      {emptyDrive && <InsertDiskDialog {...emptyDrive} onClose={() => setEmptyDrive(null)} />}
      {denied && <ExplorerItemDialog name={denied.deniedName} operation={denied.operation} onCancel={dismissItemDialog} />}
      {deleteTarget && <ExplorerItemDialog name={deleteTarget.deleteName} isFolder={deleteTarget.isFolder}
        onCancel={dismissItemDialog}
        onConfirm={() => {
          if (!deleteTarget.folder) {
            setItemDialog({ deniedName: deleteTarget.deleteName, operation: 'delete' })
            return
          }
          deleteFolder(deleteTarget.folder, Date.now())
          setItemDialog(null)
          setSelection(null)
          focusFiles()
        }} />}
      <ExplorerMenuBar label="Explorer menus" menus={menuActions} />
      <div className="explorer-toolbar" role="group" aria-label="Explorer navigation">
        <NavigationHistory back={back} forward={forward} onSelect={travel} />
        <button type="button" aria-label="Up" data-tooltip="Up one level" data-cat-nav={isSystemRoot ? 'up-to-drive' : undefined} disabled={!location.parent}
          onClick={() => { if (location.parent) openLocation(location.parent) }}><Icon icon="up" size={22} /></button>
        <span className="explorer-toolbar-divider" aria-hidden="true" />
        <button type="button" aria-pressed={sidebar === 'search'} onClick={() => toggleSidebar('search')}>
          <Icon icon="explorer-search" size={22} /> Search
        </button>
        <button type="button" aria-pressed={sidebar === 'folders'} onClick={() => toggleSidebar('folders')}>
          <Icon icon="explorer-folders" size={22} /> Folders
        </button>
        <span className="explorer-toolbar-divider" aria-hidden="true" />
        <ToolbarDropdown label="View" icon="/icons/explorer-view.png" disabled={hiddenContents}
          options={viewCommands} />
        <ChromeOverflow kind="toolbar" commands={[
          { label: 'Forward', icon: 'forward', disabled: !forward.length, action: () => travel(forward[0].index) },
          { label: 'Up', icon: 'up', disabled: !location.parent, action: () => { if (location.parent) openLocation(location.parent) } },
          { label: 'Search', icon: 'explorer-search', action: () => toggleSidebar('search') },
          { label: 'Folders', icon: 'explorer-folders', action: () => toggleSidebar('folders') },
          { label: 'Views', icon: 'explorer-view', children: menuActions.View },
        ]} />
      </div>
      <form className="explorer-address-row" onSubmit={(event) => {
        event.preventDefault()
        openLocation(addressId)
      }}>
        <span>Address</span>
        <span className="explorer-address explorer-address--icon">
          <span className="explorer-address-parts">
            <Icon icon={showSearchResults ? captionIcon : folders[addressId].icon} />
            {addressParts.map((id, index) => (
              <span className="explorer-address-part" key={id}>
                {index > 0 && <span aria-hidden="true">›</span>}
                {id === addressId ? <span>{showSearchResults ? caption : id === 'disk' ? folderPath(id) : folders[id].name}</span>
                  : <button type="button" onClick={() => openLocation(id)}>{folders[id].name}</button>}
              </span>
            ))}
          </span>
          <AddressPicker value={addressId} onChange={setAddress} entries={folderTree(null)
            .map(({ id, depth }) => ({ id, depth, name: folders[id].name, icon: folders[id].icon }))} />
        </span>
        <button className="explorer-go" type="submit"><Icon icon="go" size={18} /> Go</button>
      </form>
      <div className="explorer-layout" data-sidebar={sidebar}>
        <div className="explorer-folders">
          {sidebar === 'search' ? <SearchCompanion
            folders={folderIds.filter(canBrowseFolder).map((id) => ({ id, name: folderPath(id) }))}
            current={locationId}
            onClose={() => toggleSidebar('search')}
            onReset={() => { setSearch(null); setSelection(null) }}
            onSearch={(criteria) => { setSearch(criteria); setSelection(null); files.current?.scrollTo(0, 0) }}
          /> : <TaskPane label="Explorer tasks">
            {sidebar === 'tasks' && <>
              {isComputer && <TaskSection title="System Tasks">
                <button type="button" onClick={openControlPanel}>
                  <Icon icon="control-panel" /> Change a setting
                </button>
              </TaskSection>}
              {revealableFolder && <TaskSection title="System Tasks" variant="system">
                <button type="button" onClick={() => setProtectedContentsVisible(hiddenContents)}>
                  <Icon icon="explorer-folders" /> <span>{hiddenContents ? 'Show' : 'Hide'} the contents of<br />this {isProtectedDisk ? 'drive' : 'folder'}</span>
                </button>
                <button type="button" disabled>
                  <Icon icon="control-panel" /> Add or remove programs
                </button>
                <button type="button" onClick={() => toggleSidebar('search')}>
                  <Icon icon="explorer-search" /> Search for files or folders
                </button>
              </TaskSection>}
              {isRecycleLocation && <TaskSection title="Recycle Bin Tasks">
                <button type="button" disabled={recycleBin.hidingComplaints} onClick={() => setConfirmEmpty(true)}>
                  <Icon icon="recycle-bin" /> Empty the Recycle Bin
                </button>
                <button type="button" disabled={!canRunRestore} onClick={runRestore}>
                  <Icon icon="recycle-restore-all" /> {restoreLabel}
                </button>
              </TaskSection>}
              {!isComputer && !isRecycleLocation && (canCreate || selected) && <TaskSection title="File and Folder Tasks">
                {selected ? <>
                  {canOpenSelection && <button type="button" onClick={() => openEntry(selected)}>
                    <Icon icon={selected.icon} /> {selected.type === 'Shortcut' ? 'Open shortcut' : isDrive(selected) ? 'Open drive' : selected.folder ? 'Open this folder' : selected.type === 'Published complaint' ? 'Open complaint' : selected.textContent !== undefined || selected.type === 'Text document' ? 'Open in Notepad' : 'Open this item'}
                  </button>}
                  {canManageSelection && <>
                    {!selected.favoriteId && <button type="button" onClick={renameSelection}>
                      <Icon icon="rename" /> Rename this {itemKind}
                    </button>}
                    <button type="button" onClick={deleteSelection}>
                      <Icon icon="delete" /> Delete this {itemKind}
                    </button>
                  </>}
                </> : <button type="button" onClick={createFolder}><Icon icon="new-folder" /> Make a new folder</button>}
              </TaskSection>}
              <TaskSection title="Other Places">
                {otherPlaces.map((id) => (
                  <button key={id} type="button" onClick={() => openLocation(id)}>
                    <Icon icon={folders[id].icon} />
                    <span className={folders[id].renamed ? 'task-pane-name' : undefined} title={folders[id].renamed ? folders[id].name : undefined}>{folders[id].name}</span>
                  </button>
                ))}
                {isComputer && <button type="button" onClick={openControlPanel}>
                  <Icon icon="control-panel" /> Control Panel
                </button>}
              </TaskSection>
              <TaskSection key={isProtectedDisk ? "disk-details" : "folder-details"} title="Details">
                <p className="task-pane-note"><strong className={(selected ? editable?.renamed : location.renamed) ? 'task-pane-name' : undefined}
                    title={(selected ? editable?.renamed : location.renamed) ? selected?.name ?? location.name : undefined}>
                    {selected?.name ?? location.name}
                  </strong><br />
                  {(selected?.type === 'Deleted folder' ? 'File Folder' : selected?.type === 'Deleted file' ? 'Text document' : selected?.type) ?? (isProtectedDisk ? 'Local Disk' : sessionFolders.some(({ id }) => id === locationId) ? 'File Folder' : 'System Folder')}
                  {(selected ? selected.folder === 'disk' : isProtectedDisk) && <>
                    <br />File System: NTFS
                    <br />Free Space: 40.2 GB
                    <br />Total Size: 49.9 GB
                  </>}
                  {modifiedAt !== undefined && <><br />
                    Date Modified: <time dateTime={new Date(modifiedAt).toISOString()}>
                      {modifiedDateFormat.format(modifiedAt)}, {modifiedTimeFormat.format(modifiedAt)}
                    </time>
                  </>}
                </p>
              </TaskSection>
            </>}
            {sidebar === 'folders' && <TaskSection title="Folders">
              {folderTree(null).map(({ id, depth }) => (
                <button key={id} type="button" aria-current={id === locationId ? 'location' : undefined}
                  onClick={() => openLocation(id)} title={folderPath(id)} style={{ paddingInlineStart: 4 + depth * 12 }}>
                  <Icon icon={folders[id].icon} />
                  <span className={folders[id].renamed ? 'task-pane-name' : undefined} title={folders[id].renamed ? folders[id].name : undefined}>{folders[id].name}</span>
                </button>
              ))}
            </TaskSection>}
          </TaskPane>}
        </div>
        <div className="explorer-file-pane" data-music={isMusic && !activeSearch} data-pictures={isPictureFolder && !activeSearch}>
        <section className="explorer-files" data-protected={hiddenContents} data-search-welcome={searchWelcome || undefined}
          data-filmstrip={view === 'Filmstrip' || undefined} ref={files} tabIndex={-1} aria-label={location.name}
          {...(((canCreate && !isSystemRoot) || isFavorites || locationId === 'recycle') && !activeSearch ? dropItem(locationId, move) : {})}
          onClick={(event) => {
            if (!(event.target as HTMLElement).closest('li')) {
              setSelection(null)
              setEditing(null)
              setNameError('')
            }
          }}>
          {activeSearch && !hiddenContents && <p className="explorer-empty" role="status">{entries.length} search results</p>}
          {view === 'Filmstrip' && <section className="explorer-filmstrip-preview" aria-label="Filmstrip preview">
            {preview && previewSource ? <img key={preview.id} src={previewSource} alt={preview.name} draggable={false}
              referrerPolicy="no-referrer" onError={() => markPhotoUnavailable(previewSource)} />
              : <p className="explorer-empty">No preview available.</p>}
          </section>}
          {hiddenContents ? (
            <div className="explorer-protected-disk">
              <h1>These files are hidden.</h1>
              <p>This folder contains files that keep your system working properly. You should not modify its contents.</p>
              {revealableFolder && <button type="button" data-cat-nav={isProtectedDisk ? 'reveal-drive' : 'reveal-system'}
                onClick={() => setProtectedContentsVisible(true)}>Show the contents of this {isProtectedDisk ? 'drive' : 'folder'}</button>}
            </div>
          ) : searchWelcome ? <p className="explorer-empty">To start your search, choose an option in Search Companion.</p>
          : isComputer && !activeSearch ? computerGroups.map((group) => (
            <section className="explorer-computer-group" key={group.title} aria-label={group.title}>
              <h2>{group.title}</h2>
              {renderEntries(group.entries)}
            </section>
          )) : entries.length ? renderEntries(entries) : activeSearch ? <p className="explorer-empty">No matching files or folders.</p> : null}
          {nameError && <p className="explorer-empty" role="status">{nameError}</p>}
        </section>
        </div>
      </div>
    </div>
  )
}
