import assert from 'node:assert/strict'
import test from 'node:test'
import { createRecoveryLog, moveItem, recycleFolder, registerPremadeFiles, restoreFolder, shredVirtualItems } from '../src/recycleFolders.ts'
import { createVirtualFileSystem } from '../src/virtualFileSystem.ts'
import { repairVirtualFiles } from '../src/virtualRecovery.ts'

const desktop = 'desktop'
const system = 'chelseaxp-system'
const system32 = 'folder-system-system32'
const folder = (id, parent, name) => ({ id, parent, name, icon: 'folder', modifiedAt: 0 })
const file = (id, parent, name) => ({ id, parent, name, type: 'Text document', icon: 'document', modifiedAt: 0 })

function makeState(folders, files, builtIns = [...folders, ...files]) {
  return { folders, files, favorites: [], trash: [], locationDates: {}, recovery: createRecoveryLog(builtIns) }
}

test('closing a round restores only cat damage and keeps collisions, moves, and manual deletions', () => {
  const installed = file('credits', 'documents', 'Credits.txt')
  const userFile = file('system-user-created', desktop, 'Draft.txt')
  const manual = file('about', desktop, 'About Me')
  const untouched = file('linkedin', desktop, 'LinkedIn')
  const documents = folder('documents', 'computer', 'My Documents')
  const renamedFolder = folder('folder-visitor', desktop, 'New Name')
  let state = makeState([documents, renamedFolder], [installed, userFile, manual, untouched], [installed, manual, untouched, documents])
  state = moveItem(state, installed.id, desktop, 10)
  state = moveItem(state, untouched.id, renamedFolder.id, 11)
  state = recycleFolder(state, manual.id, 12)
  state = shredVirtualItems(state, [installed.id, userFile.id], 13)

  const collision = file('system-collision', desktop, 'credits.TXT')
  const existingSuffix = file('system-suffix', desktop, 'Credits (restored).txt')
  state = { ...state, files: [...state.files, collision, existingSuffix] }
  const repaired = repairVirtualFiles(state, 'round', 14)

  assert.deepEqual(repaired.files.find(({ id }) => id === installed.id), { ...installed, parent: desktop, name: 'Credits (restored 2).txt' })
  assert.deepEqual(repaired.files.find(({ id }) => id === userFile.id), userFile)
  assert.ok(repaired.files.includes(collision))
  assert.ok(repaired.files.includes(existingSuffix))
  assert.equal(repaired.files.find(({ id }) => id === untouched.id).parent, renamedFolder.id)
  assert.equal(repaired.files.some(({ id }) => id === manual.id), false)
  assert.deepEqual(repaired.trash, state.trash)
  assert.equal(repaired.recovery.shredded.size, 0)
  assert.equal(repairVirtualFiles(repaired, 'round', 15), repaired)
})

test('crash repair restores built-ins to their original folders, including deleted items after emptying the bin', () => {
  const documents = folder('documents', 'computer', 'My Documents')
  const userFolder = folder('folder-visitor', desktop, 'Scratch')
  const builtIn = file('credits', documents.id, 'Credits.txt')
  const userFile = file('system-user-created', userFolder.id, 'Keep Deleted.txt')
  const moved = file('linkedin', desktop, 'LinkedIn')
  let state = makeState([documents, userFolder], [builtIn, moved, userFile], [documents, builtIn, moved])

  state = moveItem(state, builtIn.id, userFolder.id, 10)
  state = recycleFolder(state, userFolder.id, 11)
  state = moveItem(state, moved.id, documents.id, 12)
  const repaired = repairVirtualFiles({ ...state, trash: [] }, 'crash', 13)
  assert.deepEqual(repaired.files.find(({ id }) => id === builtIn.id), builtIn)
  assert.deepEqual(repaired.files.find(({ id }) => id === moved.id), moved)
  assert.equal(repaired.files.some(({ id }) => id === userFile.id), false)
  assert.equal(repaired.folders.some(({ id }) => id === userFolder.id), false)
})

test('repair of the entire ChelseaXP folder leaves manually deleted user contents in the Recycle Bin', () => {
  const kernelFolder = folder(system32, system, 'system32')
  const kernel = file('system-kernel', system32, 'kernel32.dll')
  const other = file('system-settings', system, 'win.ini')
  const personal = folder('folder-personal', system, 'Personal')
  const note = file('system-own-note', personal.id, 'note.txt')
  const loose = file('system-loose', system, 'loose.txt')
  const unrelated = folder('folder-unrelated', desktop, 'Unrelated')
  const catVictim = file('herding-cats', desktop, 'Herding Cats')
  let state = makeState([kernelFolder, personal, unrelated], [kernel, other, note, loose, catVictim],
    [kernelFolder, kernel, other, catVictim])
  state = recycleFolder(state, unrelated.id, 9)
  const unrelatedTrash = state.trash[0]
  state = shredVirtualItems(state, [catVictim.id], 10)
  state = recycleFolder(state, system, 11)
  assert.deepEqual(state.files, [])

  const repaired = repairVirtualFiles(state, 'crash', 12)
  assert.deepEqual(repaired.folders.map(({ id }) => id), [system32])
  assert.deepEqual(new Set(repaired.files.map(({ id }) => id)), new Set([kernel.id, other.id, catVictim.id]))
  assert.equal(repaired.trash[0], unrelatedTrash)
  assert.deepEqual(repaired.trash.map(({ root }) => root.id), [unrelated.id, personal.id, loose.id])
  const personalRestored = restoreFolder(repaired, personal.id, 13)
  assert.ok(personalRestored.files.includes(note))
  const tree = createVirtualFileSystem(personalRestored, { disk: true, [system]: true })
  assert.equal(tree.pathTo(personal.id), 'C:\\ChelseaXP\\Personal')
  assert.equal(personalRestored.folders.filter(({ id }) => id === system32).length, 1)
  assert.equal(personalRestored.folders.some(({ id }) => id === system), false)
})

test('crash repair reserves original names and skips occupied numbered names regardless of case', () => {
  const kernelFolder = folder(system32, system, 'system32')
  const kernel = file('system-kernel', system32, 'kernel32.dll')
  const credits = file('credits', desktop, 'Credits.txt')
  let state = makeState([kernelFolder], [kernel, credits])
  state = recycleFolder(state, system32, 11)
  const collision = folder('folder-visitor', system, 'SYSTEM32')
  const occupiedFolder = folder('folder-occupied', system, 'system32(1)')
  const catVictim = file('system-victim', desktop, 'Credits.TXT')
  const replacement = file('system-replacement', desktop, 'Credits.TXT')
  const occupiedFile = file('system-occupied', desktop, 'CREDITS(1).txt')
  state = recycleFolder(state, credits.id, 12)
  state = shredVirtualItems({ ...state, files: [catVictim] }, [catVictim.id], 13)
  const repaired = repairVirtualFiles({ ...state, folders: [collision, occupiedFolder], files: [occupiedFile, replacement] }, 'crash', 14)
  assert.deepEqual(repaired.folders.find(({ id }) => id === system32), kernelFolder)
  assert.deepEqual(repaired.folders.find(({ id }) => id === collision.id), { ...collision, name: 'SYSTEM32(2)', renamed: true })
  assert.ok(repaired.folders.includes(occupiedFolder))
  assert.ok(repaired.files.includes(occupiedFile))
  assert.ok(repaired.files.includes(credits))
  assert.deepEqual(repaired.files.find(({ id }) => id === replacement.id), { ...replacement, name: 'Credits(2).TXT' })
  assert.deepEqual(repaired.files.find(({ id }) => id === catVictim.id), { ...catVictim, name: 'Credits(3).TXT' })
  const tree = createVirtualFileSystem(repaired, { disk: true, [system]: true })
  assert.equal(tree.fileEntries.find(({ id }) => id === kernel.id).path, 'C:\\ChelseaXP\\system32\\kernel32.dll')
})

test('a moved and renamed built-in folder takes its surviving custom children back with it', () => {
  const documents = folder('documents', 'computer', 'My Documents')
  const scratch = folder('folder-scratch', desktop, 'Scratch')
  const current = { ...documents, parent: scratch.id, name: 'Stuff', renamed: true, modifiedAt: 10 }
  const personal = folder('folder-personal', documents.id, 'Personal')
  const removed = folder('folder-removed', documents.id, 'Removed')
  const note = file('system-custom', personal.id, 'Note.txt')
  let state = makeState([current, scratch, personal, removed], [note], [documents])
  state = recycleFolder(state, removed.id, 11)
  const movedBack = repairVirtualFiles(state, 'crash', 12)
  assert.deepEqual(movedBack.folders.find(({ id }) => id === documents.id), documents)
  assert.ok(movedBack.folders.includes(personal))
  assert.ok(movedBack.files.includes(note))
  state = recycleFolder(state, scratch.id, 12)
  const repaired = repairVirtualFiles(state, 'crash', 14)
  assert.deepEqual(repaired.folders.find(({ id }) => id === documents.id), documents)
  assert.deepEqual(repaired.trash.map(({ root }) => root.id), [removed.id, scratch.id, personal.id])
  assert.equal(repaired.files.some(({ id }) => id === note.id), false)
  const restored = restoreFolder(repaired, removed.id, 15)
  assert.equal(restored.folders.find(({ id }) => id === removed.id).parent, documents.id)
  assert.equal(restored.folders.some(({ id }) => id === scratch.id), false)
})

test('crash repair restores a late-arriving built-in photo if its folder was already deleted', () => {
  const cats = folder('cats', 'pictures', 'Cats')
  const photo = file('picture-cat', cats.id, 'Cat.jpg')
  const state = recycleFolder(makeState([cats], []), cats.id, 10)
  const recovery = registerPremadeFiles(state.recovery, [photo])
  const repaired = repairVirtualFiles({ ...state, recovery, trash: [] }, 'crash', 11)
  assert.deepEqual(repaired.folders, [cats])
  assert.deepEqual(repaired.files, [photo])
})

test('closing the portal restores a shredded folder tree under its recovered parent, leaving manual deletions in the bin', () => {
  const parent = folder('folder-scratch', desktop, 'Scratch')
  const child = folder('folder-drafts', parent.id, 'Drafts')
  const note = file('system-custom-note', child.id, 'Note.txt')
  const deleted = file('system-custom-deleted', child.id, 'Deleted.txt')
  const shreddedEarlier = file('system-custom-earlier', child.id, 'Earlier.txt')
  let state = makeState([parent, child], [note, deleted, shreddedEarlier], [])
  state = recycleFolder(state, deleted.id, 10)
  state = shredVirtualItems(state, [shreddedEarlier.id], 11)
  state = shredVirtualItems(state, [parent.id, child.id], 12)
  assert.deepEqual(state.folders, [])
  assert.deepEqual(state.files, [])
  assert.deepEqual(state.trash.map(({ root }) => root.id), [deleted.id])

  const replacement = folder('folder-replacement', desktop, 'Scratch')
  const repaired = repairVirtualFiles({ ...state, folders: [replacement] }, 'round', 13)
  assert.ok(repaired.folders.includes(replacement))
  assert.equal(repaired.folders.find(({ id }) => id === parent.id).name, 'Scratch (restored)')
  assert.equal(repaired.folders.find(({ id }) => id === child.id).parent, parent.id)
  assert.deepEqual(repaired.files, [shreddedEarlier, note])
  assert.deepEqual(repaired.trash.map(({ root }) => root.id), [deleted.id])
})

test('shredding skips system32, its moved ancestors, and the fixed locations needed to reach it', () => {
  const outer = folder('folder-outer', desktop, 'Folder 1')
  const inner = folder('folder-inner', outer.id, 'Folder 2')
  const kernelFolder = folder(system32, inner.id, 'Moved system32')
  const sibling = folder('folder-sibling', inner.id, 'Other folder')
  const kernel = file('system-kernel', system32, 'kernel32.dll')
  const state = makeState([outer, inner, kernelFolder, sibling], [kernel])
  const shredded = shredVirtualItems(state, [outer.id, inner.id, system32, system, 'computer', 'disk', sibling.id], 10)
  assert.deepEqual(shredded.folders.map(({ id }) => id), [outer.id, inner.id, kernelFolder.id])
  assert.deepEqual(shredded.files, [kernel])
  assert.deepEqual([...shredded.recovery.shredded.keys()], [sibling.id])
})

test('a cat can finish shredding system32 while another system file remains', () => {
  const kernelFolder = folder(system32, system, 'system32')
  const kernel = file('system-kernel', system32, 'kernel32.dll')
  const other = file('system-other', system, 'setup.log')
  const state = makeState([kernelFolder], [kernel, other])
  const shredded = shredVirtualItems(state, [system32], 10)
  assert.deepEqual(shredded.folders, [])
  assert.deepEqual(shredded.files, [other])
  assert.equal(shredded.recovery.shredded.get(kernel.id), kernel)
})

test('photos that arrive after their Cats folder is shredded appear when the portal closes', () => {
  const cats = folder('cats', 'pictures', 'Cats')
  const pictures = folder('pictures', 'documents', 'My Pictures')
  const photo = file('picture-late', cats.id, 'Cat.jpg')
  const state = shredVirtualItems(makeState([pictures, cats], []), [pictures.id], 10)
  const recovery = registerPremadeFiles(state.recovery, [photo], true)
  const repaired = repairVirtualFiles({ ...state, recovery }, 'round', 11)
  assert.deepEqual(repaired.files, [photo])
  assert.equal(repaired.folders.find(({ id }) => id === cats.id).parent, pictures.id)
})

test('closing the portal honors a manual deletion after Recycle Bin restore recreated a shredded folder', () => {
  const parent = folder('folder-scratch', desktop, 'Scratch')
  const note = file('system-custom-note', parent.id, 'Note.txt')
  let state = recycleFolder(makeState([parent], [note], []), note.id, 10)
  state = shredVirtualItems(state, [parent.id], 11)
  state = restoreFolder(state, note.id, 12)
  assert.equal(state.folders[0].id, parent.id)
  state = recycleFolder(state, parent.id, 13)
  const repaired = repairVirtualFiles(state, 'round', 14)
  assert.deepEqual(repaired.folders, [])
  assert.deepEqual(repaired.files, [])
  assert.deepEqual(repaired.trash, state.trash)
})
