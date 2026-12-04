import assert from 'node:assert/strict'
import test from 'node:test'
import { createVirtualFileSystem } from '../src/virtualFileSystem.ts'

const disk = 'disk'
const root = 'chelseaxp-system'
const system32 = 'folder-system-system32'
const drivers = 'folder-test-drivers'
const moved = 'folder-test-moved'
const config = 'system-test-config'
const folder = (id, parent, protectedContents) => ({
  id, parent, name: id, icon: 'folder', modifiedAt: 0, protectedContents,
})
const state = {
  favorites: [],
  trash: [],
  locationDates: {},
  folders: [folder(system32, root, true), folder(drivers, system32), folder(moved, 'desktop', true)],
  files: [{ id: config, parent: root, name: 'win.ini', icon: 'document', type: 'Configuration Settings', modifiedAt: 0 }],
}

test('each reveal gate controls browsing, including after a folder is hidden again', () => {
  const hidden = createVirtualFileSystem(state, { [disk]: false, [root]: false })
  assert.equal(hidden.canBrowseFolder(disk), true)
  assert.deepEqual(hidden.children(disk), [])
  assert.equal(hidden.canBrowseFolder(root), false)

  const driveVisible = createVirtualFileSystem(state, { [disk]: true, [root]: false })
  assert.ok(driveVisible.children(disk).some(({ id }) => id === root))
  assert.deepEqual(driveVisible.children(root), [])
  assert.equal(driveVisible.canBrowseFolder(system32), false)

  const visible = createVirtualFileSystem(state, { [disk]: true, [root]: true })
  assert.deepEqual(visible.children(root).map(({ id }) => id), [system32, config])
  assert.equal(visible.canBrowseFolder(system32), true)
  assert.equal(visible.contentsVisibility(system32), 'protected')
  assert.deepEqual(visible.children(system32), [])
  assert.equal(visible.canBrowseFolder(drivers), false)
  assert.equal(visible.contentsVisibility(moved), 'protected')

  const driveHiddenAgain = createVirtualFileSystem(state, { [disk]: false, [root]: true })
  assert.equal(driveHiddenAgain.canSeeContents(root), false)
  assert.deepEqual(driveHiddenAgain.children(root), [])
  assert.equal(driveHiddenAgain.canBrowseFolder(system32), false)
  assert.deepEqual(driveHiddenAgain.children(root, { alreadyOpen: true }).map(({ id }) => id), [system32, config])
  assert.deepEqual(driveHiddenAgain.children(system32, { alreadyOpen: true }), [])
  assert.deepEqual(driveVisible.children(root, { alreadyOpen: true }), [])
})

test('drop targets are judged by their own visibility, not their ancestors', () => {
  // App's move() accepts a drop only when the target folder's own contents are visible.
  // An open Favorites window stays usable after C: is hidden from another window.
  const driveHidden = createVirtualFileSystem(state, { [disk]: false, [root]: false })
  assert.equal(driveHidden.canSeeContents('favorites'), false)
  assert.equal(driveHidden.contentsVisibility('favorites'), 'visible')
  assert.equal(driveHidden.contentsVisibility('recycle'), 'visible')

  // Hidden and protected targets still refuse drops.
  assert.equal(driveHidden.contentsVisibility(disk), 'hidden')
  assert.equal(driveHidden.contentsVisibility(root), 'hidden')
  const visible = createVirtualFileSystem(state, { [disk]: true, [root]: true })
  assert.equal(visible.contentsVisibility(system32), 'protected')
  assert.equal(visible.contentsVisibility(drivers), 'protected')
})
