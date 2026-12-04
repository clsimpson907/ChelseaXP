import assert from 'node:assert/strict'
import test from 'node:test'
import { catSize, catSpeed, catSpawnInterval, catShredDuration, explorerExpansionOffsets, keepCatOnDesktop, maxCats, moveCat, needsTargetRefresh, nextSpawnAfterReturn, portalPushOffset, portalResizeOffset, spawnCat, stepCats, targetRefreshInterval } from '../src/herdingCatsMotion.ts'
import { createRecoveryLog, shredVirtualItems } from '../src/recycleFolders.ts'

const desktop = { width: 900, height: 600 }

test('target scans are reused between refreshes, except when a cat is about to finish work', () => {
  const idle = { id: 0, coat: 'calico', x: 0, y: 0, vx: 1, vy: 0 }
  const chasing = { ...idle, work: { target: 'credits' } }
  const elapsed = 5000
  const fresh = targetRefreshInterval - 1

  assert.equal(needsTargetRefresh([idle, chasing], elapsed, fresh), false)
  assert.equal(needsTargetRefresh([idle], elapsed, targetRefreshInterval), true)
  assert.equal(needsTargetRefresh([], elapsed, Infinity), true)

  // A shred or window action finishing before the next scheduled scan forces a scan every frame.
  assert.equal(needsTargetRefresh([{ ...idle, work: { target: 'credits', finishAt: elapsed + targetRefreshInterval } }], elapsed, fresh), true)
  assert.equal(needsTargetRefresh([{ ...idle, work: { target: 'push-portal', actionAt: elapsed + 50 } }], elapsed, fresh), true)
  assert.equal(needsTargetRefresh([{ ...idle, work: { target: 'credits', finishAt: elapsed + targetRefreshInterval + 1 } }], elapsed, fresh), false)
})

test('cat speed eases over 150 seconds and cats spawn one second apart up to the cap', () => {
  assert.deepEqual([0, 37_500, 75_000, 112_500, 150_000, 180_000].map(catSpeed), [110, 124.0625, 155, 185.9375, 200, 200])
  assert.equal(catSpawnInterval, 1000)
  assert.equal(maxCats, 10)
})

test('returning a cat from a full round starts a fresh one-second wait', () => {
  assert.equal(nextSpawnAfterReturn(45_000, 40_000, 10), 46_000)
  const scheduled = nextSpawnAfterReturn(92_000, 90_500, 10)
  assert.equal(scheduled, 93_000)
  assert.equal(nextSpawnAfterReturn(92_500, scheduled, 9), scheduled)
})

test('cats spawn inside the portal facing outward and cycle through the three coats', () => {
  const portal = { x: 200, y: 100, width: 360, height: 240 }
  const cats = [0, 1, 2, 3].map((id) => spawnCat(id, portal, desktop, 0))
  assert.deepEqual(cats.map(({ coat }) => coat), ['brown-tabby', 'calico', 'tuxedo', 'brown-tabby'])
  for (const cat of cats) {
    assert.ok(cat.x > portal.x + portal.width / 2 && cat.x < portal.x + portal.width)
    assert.equal(cat.y, portal.y + portal.height / 2)
    assert.equal(cat.vx, 1)
  }
})

test('running cats bounce at desktop edges, and held cats stay within reach', () => {
  const half = catSize / 2
  const runner = { id: 1, coat: 'calico', x: desktop.width - half - 2, y: half + 4, vx: 0.6, vy: -0.8 }
  const next = moveCat(runner, 10, desktop)
  assert.deepEqual(next, { ...runner, x: desktop.width - half, y: half, vx: -0.6, vy: 0.8 })
  assert.ok(moveCat(next, 10, desktop).x < next.x)
  assert.deepEqual(keepCatOnDesktop({ x: 1300, y: -50 }, desktop), { x: desktop.width - half, y: half })
})

test('cats claim separate files and only shred after the full timer', () => {
  const targets = [{ id: 'about', x: 48, y: 50 }, { id: 'linkedin', x: 48, y: 132 }]
  const start = [
    { id: 0, coat: 'brown-tabby', x: 48, y: 49, vx: 0, vy: 1 },
    { id: 1, coat: 'calico', x: 48, y: 50, vx: 0, vy: 1 },
  ]
  const initial = stepCats(start, { targets, elapsed: 0, distance: 2, area: desktop })
  assert.deepEqual(initial.cats.map((cat) => cat.work), [
    { target: 'about', surface: undefined, finishAt: 3000 }, { target: 'linkedin', surface: undefined },
  ])
  const beforeDeadline = stepCats(initial.cats, { targets, elapsed: 2999, distance: 1, area: desktop })
  assert.deepEqual(beforeDeadline.shredded, [])
  const atDeadline = stepCats(beforeDeadline.cats, { targets, elapsed: 3000, distance: 1, area: desktop })
  assert.deepEqual(atDeadline.shredded, ['about'])
  assert.deepEqual([0, 45_000, 90_000, 180_000].map(catShredDuration), [3000, 2000, 1000, 1000])
})

test('idle cats take separate folders while another cat works on the last file', () => {
  const file = { id: 'credits', x: 160, y: 50 }
  const firstFolder = { id: 'folder-first', x: 48, y: 50, forFolder: true }
  const secondFolder = { id: 'folder-second', x: 48, y: 120, forFolder: true }
  const cats = [
    { id: 0, coat: 'brown-tabby', x: 48, y: 50, vx: 1, vy: 0 },
    { id: 1, coat: 'calico', x: 48, y: 50, vx: 1, vy: 0 },
    { id: 2, coat: 'tuxedo', x: 48, y: 120, vx: 1, vy: 0 },
  ]
  const targets = [firstFolder, file, secondFolder]
  const initial = stepCats(cats, { targets, elapsed: 0, distance: 2, area: desktop })
  assert.deepEqual(initial.cats.map((cat) => cat.work.target), [file.id, firstFolder.id, secondFolder.id])
  const later = stepCats(initial.cats, {
    targets: [...targets, { id: 'about', x: 49, y: 51 }], elapsed: 100, distance: 2, area: desktop,
  })
  assert.deepEqual(later.cats.map((cat) => cat.work.target), [file.id, firstFolder.id, secondFolder.id])
  assert.equal(later.cats[1].work.finishAt, initial.cats[1].work.finishAt)
})

test('a cat still prioritizes clearing the way to an unclaimed file over starting a folder', () => {
  const cat = { id: 0, coat: 'brown-tabby', x: 48, y: 50, vx: 1, vy: 0 }
  const folder = { id: 'folder-first', x: 48, y: 50, forFolder: true }
  const blocker = { id: 'window-1', x: 200, y: 50, windowAction: { type: 'close', instance: 1 } }
  const step = stepCats([cat], { targets: [folder, blocker], elapsed: 0, distance: 2, area: desktop })
  assert.equal(step.cats[0].work.target, blocker.id)
})

test('after another cat claims the visible file, expanding Explorer takes priority over a folder', () => {
  const file = { id: 'credits', x: 160, y: 50 }
  const folder = { id: 'folder-test', x: 48, y: 50, forFolder: true }
  const expand = { id: 'expand-window-2', x: 48, y: 130, windowAction: { type: 'expand', instance: 2, edge: 's', dx: 0, dy: 35 } }
  const cats = [
    { id: 0, coat: 'brown-tabby', x: 160, y: 50, vx: 1, vy: 0 },
    { id: 1, coat: 'calico', x: 48, y: 50, vx: 1, vy: 0 },
    { id: 2, coat: 'tuxedo', x: 48, y: 50, vx: 1, vy: 0 },
  ]
  const step = stepCats(cats, { targets: [folder, expand, file], elapsed: 0, distance: 3, area: desktop })
  assert.deepEqual(step.cats.map((cat) => cat.work.target), [file.id, expand.id, folder.id])
})

test('one cat expands Explorer for a folder while another heads for the system route', () => {
  const folder = { id: 'folder-test', x: 48, y: 50, forFolder: true }
  const expand = { id: 'expand-window-2', x: 48, y: 130, forFolder: true,
    windowAction: { type: 'expand', instance: 2, edge: 's', dx: 0, dy: 35 } }
  const control = {}
  const navigate = { id: 'navigate-start', x: 48, y: 570, forNavigation: true, windowAction: { type: 'navigate', control } }
  const cats = [
    { id: 0, coat: 'brown-tabby', x: 48, y: 50, vx: 1, vy: 0, work: { target: folder.id, finishAt: 3000 } },
    { id: 1, coat: 'calico', x: 48, y: 570, vx: 1, vy: 0 },
    { id: 2, coat: 'tuxedo', x: 48, y: 50, vx: 1, vy: 0 },
  ]
  const step = stepCats(cats, { targets: [navigate, expand, folder], elapsed: 0, distance: 2, area: desktop })
  assert.deepEqual(step.cats.map((cat) => cat.work.target), [folder.id, expand.id, navigate.id])
  assert.equal(step.cats[0].work.finishAt, 3000)
  const withoutExpansion = stepCats(cats.slice(0, 2), { targets: [navigate, folder], elapsed: 0, distance: 2, area: desktop })
  assert.deepEqual(withoutExpansion.cats.map((cat) => cat.work.target), [folder.id, navigate.id])
})

test('only cats without another unclaimed target pick system32', () => {
  const file = { id: 'credits', x: 150, y: 50 }
  const folder = { id: 'folder-other', x: 900, y: 500, forFolder: true }
  const system32 = { id: 'folder-system-system32', x: 48, y: 50, forSystem32: true }
  const cats = [
    { id: 0, coat: 'brown-tabby', x: 150, y: 50, vx: 1, vy: 0, work: { target: file.id, finishAt: 3000 } },
    { id: 1, coat: 'calico', x: 48, y: 50, vx: 1, vy: 0 },
    { id: 2, coat: 'tuxedo', x: 48, y: 50, vx: 1, vy: 0 },
  ]
  const step = stepCats(cats, { targets: [system32, file, folder], elapsed: 0, distance: 2, area: desktop })
  assert.deepEqual(step.cats.map((cat) => cat.work.target), [file.id, folder.id, system32.id])
  assert.deepEqual(step.shredded, [])
})

test('Explorer grows only along edges with room to expose more of the current scroll viewport', () => {
  const window = { x: 100, y: 250, width: 760, height: 350 }
  const viewport = { x: 300, y: 325, width: 554, height: 270 }
  assert.deepEqual(explorerExpansionOffsets(window, viewport, { x: 400, y: 622 }, desktop), [{ edge: 'n', dx: 0, dy: -28 }])
  assert.deepEqual(explorerExpansionOffsets(window, viewport, { x: 880, y: 400 }, desktop), [
    { edge: 'e', dx: 27, dy: 0 }, { edge: 'w', dx: -27, dy: 0 },
  ])
  assert.deepEqual(explorerExpansionOffsets(window, viewport, { x: 400, y: 300 }, desktop), [])
  assert.deepEqual(explorerExpansionOffsets(window, viewport, { x: 400, y: 900 }, desktop), [])
})

test('one idle cat navigates while another shreds a file, and a replaced control starts a fresh action', () => {
  const control = {}
  const navigation = { id: 'navigate-open-drive', x: 48, y: 55, surface: control, forNavigation: true,
    windowAction: { type: 'navigate', control } }
  const file = { id: 'credits', x: 150, y: 50 }
  const cats = [
    { id: 0, coat: 'brown-tabby', x: 150, y: 50, vx: 1, vy: 0 },
    { id: 1, coat: 'calico', x: 48, y: 55, vx: 1, vy: 0 },
    { id: 2, coat: 'tuxedo', x: 48, y: 55, vx: 1, vy: 0 },
  ]
  const step = (current, targets, elapsed, heldCat) => stepCats(current, { targets, elapsed, distance: 3, area: desktop, heldCat })
  const active = step(cats, [navigation, file], 0)
  assert.deepEqual(active.cats.map((cat) => cat.work?.target), [file.id, navigation.id, undefined])
  assert.deepEqual(step(active.cats.slice(0, 2), [navigation, file], 350, cats[1].id).windowActions, [])
  const replacement = { ...navigation, surface: {} }
  assert.deepEqual(step(active.cats, [replacement, file], 350).windowActions, [])
  assert.deepEqual(step(active.cats, [navigation, file], 350).windowActions, [{ id: navigation.id, action: navigation.windowAction }])
})

test('a moved or missing target aborts a nearly finished shred', () => {
  const cat = { id: 0, coat: 'brown-tabby', x: 48, y: 50, vx: 0, vy: 1, work: { target: 'about', finishAt: 3000 } }
  const step = stepCats([cat], {
    targets: [{ id: 'linkedin', x: 48, y: 132 }], elapsed: 3000, distance: 1, area: desktop,
  })
  assert.deepEqual(step.shredded, [])
  assert.equal(step.cats[0].work.target, 'linkedin')
})

test('covering a file interrupts its timer even when the same file is visible in another window', () => {
  const firstView = {}
  const secondView = {}
  const cat = { id: 0, coat: 'brown-tabby', x: 48, y: 50, vx: 0, vy: 1, work: { target: 'credits', surface: firstView, finishAt: 3000 } }
  const step = stepCats([cat], {
    targets: [{ id: 'credits', x: 48, y: 50, surface: secondView }], elapsed: 3000, distance: 1, area: desktop,
  })
  assert.deepEqual(step.shredded, [])
  assert.equal(step.cats[0].work.surface, secondView)
  assert.equal(step.cats[0].work.finishAt, 3000 + catShredDuration(3000))
})

test('cats prioritize exposed files and close a blocking window only on reaching its button', () => {
  const cat = { id: 0, coat: 'brown-tabby', x: 48, y: 50, vx: 0, vy: 1 }
  const window = { id: 'window-0', x: 48, y: 55, windowAction: { type: 'close', instance: 0 } }
  const file = { id: 'credits', x: 48, y: 150 }
  const step = stepCats([cat], { targets: [window, file], elapsed: 0, distance: 1, area: desktop })
  assert.equal(step.cats[0].work.target, 'credits')
  const approach = stepCats(step.cats, { targets: [window], elapsed: 1, distance: 1, area: desktop })
  assert.deepEqual(approach.windowActions, [])
  const arrived = stepCats(approach.cats, { targets: [window], elapsed: 2, distance: 10, area: desktop })
  assert.deepEqual(arrived.windowActions, [])
  assert.equal(arrived.cats[0].work.actionAt, 352)
  const waiting = stepCats(arrived.cats, { targets: [window], elapsed: 351, distance: 10, area: desktop })
  assert.deepEqual(waiting.windowActions, [])
  const closed = stepCats(waiting.cats, { targets: [window], elapsed: 352, distance: 10, area: desktop })
  assert.deepEqual(closed.windowActions, [{ id: window.id, action: window.windowAction }])
  assert.deepEqual(closed.shredded, [])
})

test('a window dragged away while a cat waits on its close button stays open and the cat follows it', () => {
  const window = { id: 'window-0', x: 48, y: 55, windowAction: { type: 'close', instance: 0 } }
  const cat = { id: 0, coat: 'brown-tabby', x: 48, y: 55, vx: 0, vy: 1, work: { target: window.id, actionAt: 352 } }
  const moved = { ...window, x: 300 }
  const step = stepCats([cat], { targets: [moved], elapsed: 352, distance: 10, area: desktop })
  assert.deepEqual(step.windowActions, [])
  assert.equal(step.cats[0].work.target, window.id)
  assert.equal(step.cats[0].work.actionAt, undefined)
  assert.equal(step.cats[0].x, 58)
})

test('a portal push chooses the shortest move that clears the icon and fits on the desktop', () => {
  const portal = { x: 100, y: 100, width: 360, height: 280 }
  assert.deepEqual(portalPushOffset(portal, { x: 110, y: 220, width: 32, height: 32 }, desktop), { dx: 43, dy: 0 })
  assert.deepEqual(portalPushOffset({ ...portal, x: 540 }, { x: 550, y: 110, width: 32, height: 32 }, desktop), { dx: 0, dy: 43 })
  assert.equal(portalPushOffset({ x: 0, y: 0, ...desktop }, { x: 110, y: 220, width: 32, height: 32 }, desktop), undefined)
})

test('a cat shrinks the portal from the nearest edge that can clear the icon', () => {
  const portal = { x: 100, y: 100, width: 480, height: 380 }
  const minimum = { width: 360, height: 220 }
  assert.deepEqual(portalResizeOffset(portal, { x: 110, y: 220, width: 32, height: 32 }, minimum), { edge: 'w', dx: 43, dy: 0 })
  assert.deepEqual(portalResizeOffset(portal, { x: 538, y: 230, width: 32, height: 32 }, minimum), { edge: 'e', dx: -43, dy: 0 })
  assert.deepEqual(portalResizeOffset({ ...portal, width: 370 }, { x: 105, y: 130, width: 32, height: 32 }, minimum), { edge: 'n', dx: 0, dy: 63 })
})

test('a portal resize can use its remaining room before falling back to a shove at minimum size', () => {
  const portal = { x: 100, y: 100, width: 370, height: 220 }
  const blocked = { x: 110, y: 180, width: 32, height: 32 }
  const minimum = { width: 360, height: 220 }
  assert.deepEqual(portalResizeOffset(portal, blocked, minimum), { edge: 'w', dx: 10, dy: 0 })
  assert.equal(portalResizeOffset({ ...portal, x: 110, width: 360 }, blocked, minimum), undefined)
})

test('a cat pushes only after reaching the title bar and can be interrupted before it pushes', () => {
  const cat = { id: 0, coat: 'brown-tabby', x: 48, y: 50, vx: 0, vy: 1 }
  const target = { id: 'push-portal', x: 48, y: 55, windowAction: { type: 'push', dx: 43, dy: 0 } }
  const step = (cats, elapsed, options) => stepCats(cats, { targets: [target], elapsed, distance: 5, area: desktop, ...options })
  const reached = step([cat], 0)
  assert.equal(reached.cats[0].work.actionAt, 350)
  assert.deepEqual(reached.windowActions, [])
  assert.deepEqual(step(reached.cats, 350, { heldCat: cat.id }).windowActions, [])
  const interrupted = step(reached.cats, 350, { targets: [] })
  assert.equal(interrupted.cats[0].work, undefined)
  assert.deepEqual(step(interrupted.cats, 360).windowActions, [])
  const pushed = step(reached.cats, 350)
  assert.deepEqual(pushed.windowActions, [{ id: target.id, action: target.windowAction }])
  assert.deepEqual(pushed.shredded, [])
})

test('switching from resizing to shoving starts a new action in reach of the portal', () => {
  const cat = { id: 0, coat: 'brown-tabby', x: 48, y: 50, vx: 0, vy: 1 }
  const resize = { id: 'resize-portal', x: 48, y: 55, windowAction: { type: 'resize', edge: 'w', dx: 10, dy: 0 } }
  const push = { id: 'push-portal', x: 48, y: 55, windowAction: { type: 'push', dx: 43, dy: 0 } }
  const step = (cats, target, elapsed, heldCat) => stepCats(cats, { targets: [target], elapsed, distance: 5, area: desktop, heldCat })
  const approached = step([cat], resize, 0)
  assert.deepEqual(approached.windowActions, [])
  assert.deepEqual(step(approached.cats, resize, 350, cat.id).windowActions, [])
  assert.deepEqual(step(approached.cats, resize, 350).windowActions, [{ id: resize.id, action: resize.windowAction }])
  const redirected = step(approached.cats, push, 350)
  assert.deepEqual(redirected.windowActions, [])
  assert.equal(redirected.cats[0].work.actionAt, 700)
})

test('shredding removes live files from each affected virtual folder and keeps their recovery records', () => {
  const about = { id: 'about', parent: 'desktop', name: 'About Me', icon: 'user-accounts' }
  const credits = { id: 'credits', parent: 'documents', name: 'Credits.txt', icon: 'document' }
  const documents = { id: 'documents', parent: 'computer', name: 'My Documents', modifiedAt: 0 }
  const state = {
    folders: [documents], locationDates: {}, files: [about, credits],
    favorites: [{ id: 'about', name: 'Old Name', icon: 'document' }],
    trash: [],
    recovery: createRecoveryLog([about, credits]),
  }
  const next = shredVirtualItems(state, ['about', 'credits', 'missing'], 42)
  assert.deepEqual(next.files, [])
  assert.deepEqual([...next.recovery.shredded.values()], [about, credits])
  assert.deepEqual(next.trash, [])
  assert.deepEqual(next.favorites, [{ id: 'about', name: 'About Me', icon: 'user-accounts' }])
  assert.equal(next.locationDates.desktop, 42)
  assert.equal(next.folders[0].modifiedAt, 42)
  assert.equal(next.locationDates.favorites, 42)
  assert.equal(shredVirtualItems(next, ['about', 'credits'], 49), next)
})
