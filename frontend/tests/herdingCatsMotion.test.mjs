import assert from 'node:assert/strict'
import test from 'node:test'
import { catSize, catSpeed, catSpawnInterval, keepCatOnDesktop, moveCat, spawnCat } from '../src/herdingCatsMotion.ts'

const desktop = { width: 900, height: 600 }

test('cat speed and spawn frequency ramp during the first 90 seconds, then level off', () => {
  assert.deepEqual([0, 45_000, 90_000, 180_000].map(catSpeed), [110, 155, 200, 200])
  assert.deepEqual([0, 45_000, 90_000, 180_000].map(catSpawnInterval), [8000, 6000, 4000, 4000])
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
