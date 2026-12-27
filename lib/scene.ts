import * as T from 'three'
import { teaMaterial } from './tea'
import { pouch, bagHeight, pouchLayout, pouchGeometry, bagWidth } from './pouch'
import { caseBox } from './giftBox'
import { printed, softboxes } from './finishes'
import { artwork, gussetArtwork, type Surface } from './artwork'
import { maxPerBox, printLot, palettes, type Lot, type Art, type Config } from './catalog'
import { bagAngle } from './placement'

export type View = 'all' | 'inner' | 'box' | 'flat' | 'open'
export type Pose = { yaw: number; zoom: number; pitch: number }
const paint = (image: HTMLCanvasElement) => {
  const map = new T.CanvasTexture(image)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}
function free(node: T.Object3D) {
  node.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    if (o instanceof T.InstancedMesh) o.dispose()
    o.geometry.dispose()
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      m.map?.dispose()
      m.bumpMap?.dispose()
      m.dispose()
    }
  })
}
function shade(w: number, h: number, strength: number) {
  const el = document.createElement('canvas')
  el.width = el.height = 128
  const c = el.getContext('2d')!
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, '#22170d')
  g.addColorStop(0.42, '#24180985')
  g.addColorStop(1, '#24180900')
  c.fillStyle = g
  c.fillRect(0, 0, 128, 128)
  const mesh = new T.Mesh(
    new T.PlaneGeometry(w, h),
    new T.MeshBasicMaterial({ map: paint(el), transparent: true, opacity: strength, depthWrite: false }),
  )
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = 0.006
  return mesh
}
// A continuous spun profile including the front, rolled rim and folded back.
function disk(front: T.Material, back: T.Texture | null, color: string) {
  const profile = [
    ...Array.from({ length: 26 }, (_, i) => [i * 0.036, 0.093 - i * 0.0004]),
    [0.93, 0.077],
    [0.966, 0.066],
    [0.99, 0.045],
    [1, 0.016],
    [1, -0.019],
    [0.99, -0.046],
    [0.966, -0.066],
    [0.93, -0.077],
    ...Array.from({ length: 26 }, (_, i) => [(25 - i) * 0.036, -0.084 - i * 0.0004]),
  ]
  const geom = new T.BufferGeometry(),
    p: number[] = [],
    uv: number[] = [],
    ix: number[] = []
  const count = 384
  profile.forEach(([r, z], j) => {
    for (let i = 0; i <= count; i++) {
      const t = (i * Math.PI * 2) / count
      const seam = back
        ? (Math.sin(78 * t + 3 * r) + Math.sin(137 * t + 9 * r) * 0.55 + Math.cos(37 * t - 8 * r)) *
          0.0036 *
          r ** (z > 0 ? 9 : 2)
        : (0.006 * Math.sin(71 * t + 23 * r) +
            0.005 * Math.cos(135 * t - 17 * r) +
            0.004 * Math.cos(46 * t)) *
          r
      const rad = r + seam,
        x = Math.cos(t) * rad,
        y = Math.sin(t) * rad
      p.push(x, y, z + seam + (!back && z < 0 ? 0.079 * Math.exp(-r * r * 32) : 0))
      uv.push(0.5 + x * (z < 0 ? -0.48 : 0.48), 0.5 + y * 0.48)
      if (i < count && j < profile.length - 1) {
        const a = j * (count + 1) + i,
          b = a + count + 1
        ix.push(a, b, a + 1, b, b + 1, a + 1)
      }
    }
  })
  geom.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  geom.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geom.setIndex(ix)
  geom.computeVertexNormals()
  const cut = 29 * count * 6
  geom.addGroup(0, cut, 0)
  geom.addGroup(cut, 6 * count, 2)
  geom.addGroup(cut + 6 * count, ix.length - cut - 6 * count, 1)
  const obj = new T.Mesh(
    geom,
    back
      ? [
          front,
          new T.MeshStandardMaterial({ map: back, roughness: 0.87 }),
          new T.MeshStandardMaterial({ color, roughness: 0.95 }),
        ]
      : front,
  )
  obj.scale.setScalar(2.21)
  obj.position.y = 2.22
  return obj
}
export function studio(el: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({
    canvas: el,
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio * 1.25, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const env = softboxes()
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-5, 5, 4, -4, 0.1, 100)
  const sun = new T.DirectionalLight(0xfff8e9, 2.04)
  sun.position.set(-2.1, 10, 6)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 })
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.normalBias = 0.025
  sun.shadow.bias = -0.0004
  sun.shadow.radius = 6
  const fill = new T.DirectionalLight(0xfffafa, 0.72)
  fill.position.set(2, 1, 5)
  scene.add(sun, fill, new T.HemisphereLight(0xfffefa, 0xf6ead9, 1.66))
  const floor = new T.Mesh(
    new T.PlaneGeometry(40, 40),
    new T.ShadowMaterial({ opacity: 0.065, depthWrite: false }),
  )
  floor.receiveShadow = true
  floor.rotation.x = -Math.PI / 2
  scene.add(floor)
  const root = new T.Group()
  scene.add(root)
  const products = new Map<string, { key: string; mesh: T.Group }>()
  let view: View = 'all',
    pose: Pose = { yaw: 0, pitch: 0, zoom: 1 },
    width = 1,
    height = 1
  let pair = false
  let progress = 0,
    frame = 0,
    target = 0
  const isBox = () => view === 'box' || view === 'open'
  function draw() {
    const openness = progress * progress * (3 - 2 * progress)
    sun.intensity = 2.04 - (pair ? openness * 0.63 : 0)
    const arc = openness * Math.PI * 0.92
    const shift = (1 - Math.cos(arc)) * 0.5
    const box = products.get('box')?.mesh
    if (box) {
      const hinge = box.getObjectByName('hinge')!
      hinge.rotation.set(pair ? -1.93 * openness : 0, pair ? 0 : -arc, 0)
      if (isBox()) {
        box.rotation.set(0, -0.21 + openness * 0.335, 0)
        const casing = box.children[0]
        casing.rotation.x = pair ? -0.93 * openness : 0
        casing.position.set(0, -0.95 * Math.sin(casing.rotation.x), pair ? 1.85 * openness : 0)
        const inner = products.get('inner')?.mesh
        if (inner) {
          inner.quaternion.copy(box.quaternion).multiply(casing.quaternion)
          if (inner.userData.batched) inner.position.set(0, 2.57, 0)
          else if (inner.userData.bag) inner.position.set(0, 2.57 - bagHeight / 2, 0.07)
          else inner.position.set(0, 0.35, 0.097)
          inner.position
            .applyQuaternion(casing.quaternion)
            .add(casing.position)
            .applyQuaternion(box.quaternion)
          const twin = inner.getObjectByName('second')
          if (twin) twin.visible = true
          inner.visible = progress > 0
        }
      }
    }
    const singleBag = view === 'inner' && products.get('inner')?.mesh.userData.bag
    const span =
      Math.max(
        pair && view !== 'inner'
          ? view === 'all'
            ? 14.2
            : 11.5
          : view === 'all'
            ? 9.95
            : 7.7 + shift * 4.7,
        ((pair && isBox() ? 7.25 + openness * 4.65 : 7.25 + Math.sin(arc) * 1.8) * width) / height,
      ) /
      (pose.zoom * (singleBag ? 1.2 : view === 'inner' ? 1.14 : 1))
    const vertical = (span * height) / width
    Object.assign(camera, { left: -span / 2, right: span / 2, top: vertical / 2, bottom: -vertical / 2 })
    const angle = 0.235 + pose.pitch
    const y = singleBag
      ? 2.41
      : view === 'all'
        ? 2.55
        : view === 'inner'
          ? 2.15
          : 2.48 + (pair ? openness * 1.95 : 0)
    camera.position.set(0, y + 24 * Math.sin(angle), 24 * Math.cos(angle))
    camera.lookAt(0, y, 0)
    camera.updateProjectionMatrix()
    root.rotation.y = pose.yaw
    if (pair) root.position.set(0, 0, 0)
    else root.position.set(shift * 2.57, 0, -openness * 0.58).applyQuaternion(root.quaternion)
    renderer.render(scene, camera)
  }
  const resize = new ResizeObserver(() => {
    width = Math.max(el.clientWidth, 1)
    height = Math.max(el.clientHeight, 1)
    renderer.setSize(width, height, false)
    draw()
  })
  resize.observe(el)
  function animate(open: boolean) {
    const end = Number(open)
    if (!isBox() || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      cancelAnimationFrame(frame)
      progress = target = end
    } else if (end !== target) {
      cancelAnimationFrame(frame)
      const from = progress,
        start = performance.now(),
        duration = 1050 * Math.abs(end - from)
      target = end
      function tick(now: number) {
        const fraction = duration ? T.MathUtils.clamp((now - start) / duration, 0, 1) : 1
        progress = from + (end - from) * fraction
        draw()
        if (fraction < 1) frame = requestAnimationFrame(tick)
      }
      frame = requestAnimationFrame(tick)
    }
  }
  function update(
    c: Config,
    lot: Lot,
    next: View,
    position: Pose,
    revision: number,
    second?: Lot,
    raw = false,
    displaySleeve = false,
  ) {
    pair = !!c.pair
    view = next
    pose = position
    animate(next === 'open')
    function mount(id: string, kind: Surface, a: Art | null) {
      let product = products.get(id)
      const label = id === 'box' || !c.secondArt ? printLot(lot, c) : lot
      // Changing the count only affects the tray and lid, not the bag print.
      const key = JSON.stringify([
        kind,
        a,
        id === 'inner' && label.sachet ? { ...label, sachet: label.sachet.grams } : label,
        c.form,
        revision,
        pair,
        id === 'inner' ? [c.secondArt, second, raw] : null,
      ])
      if (product && key !== product.key) {
        free(product.mesh)
        root.remove(product.mesh)
        products.delete(id)
        product = undefined
      }
      if (!a) return
      const isBox = kind === 'box' || kind === 'pair',
        bag = kind === 'loose'
      if (!product) {
        const mesh = new T.Group(),
          base = palettes[a.color].base
        function wrap(art: Art, info: Lot) {
          if (raw && kind === 'cake') return disk(teaMaterial(info.process === '熟茶'), null, base)
          const front = printed(paint(artwork(kind, art, info, c.form)), kind, art, env)
          const back = paint(artwork(kind, art, info, c.form, true))
          return isBox
            ? caseBox(front, back, base, c.form, info, pair)
            : bag
              ? pouch(front, back, paint(gussetArtwork(art)))
              : disk(front, back, palettes[art.color].base)
        }
        const item = wrap(a, label)
        item.traverse((m) => {
          if (m instanceof T.Mesh && m.parent?.name !== 'sleeve') {
            m.castShadow = true
            m.receiveShadow = true
          }
        })
        mesh.userData.bag = bag
        if (pair && !isBox) {
          const twin = c.secondArt ? wrap(c.secondArt, second ?? lot) : item.clone()
          twin.castShadow = true
          twin.receiveShadow = true
          twin.name = 'second'
          twin.position.x = 2.32
          mesh.add(item, twin)
        } else mesh.add(item)
        if (bag && c.sachet && item instanceof T.Mesh) {
          mesh.userData.batched = true
          const batch = new T.InstancedMesh(pouchGeometry(true), item.material, maxPerBox)
          batch.name = 'sachets'
          batch.castShadow = batch.receiveShadow = true
          mesh.add(batch)
        }
        const ao = shade(isBox ? (pair ? 14 : 9) : bag ? 3.6 : 5.6, isBox ? 4.4 : 2.4, 0.5)
        ao.position.x = 0.41
        ao.position.z = -0.15
        const shadow = shade(isBox ? 7.9 : bag ? 2.95 : 2.72, isBox ? 2.8 : 1.45, 0.76)
        if (bag) shadow.position.z = -0.31
        mesh.add(ao, shadow)
        if (!isBox && !bag) mesh.add(shade(1.65, 0.86, 0.93))
        if (pair && !isBox) {
          const contact = shade(3.2, 1.35, 0.88)
          contact.name = 'secondAO'
          contact.position.set(2.36, 0.006, 1.56)
          mesh.add(contact)
        }
        root.add(mesh)
        product = { key, mesh }
        products.set(id, product)
      }
      const group = product.mesh
      // Clear the open tray's pitch and roll before switching to a freestanding view.
      group.rotation.set(0, 0, 0)
      if (bag) group.getObjectByName('sleeve')!.visible = view === 'inner' && displaySleeve
      group.visible = view === 'all' || view === id || (isBox && next === 'open')
      if (pair && !isBox) {
        group.children[0].position.x = next === 'open' || next === 'box' ? -2.32 : 0
        const duplicate = group.children[1]
        duplicate.visible = next === 'open' || next === 'all'
        duplicate.position.set(next === 'all' ? 2.36 : 2.32, 2.22, next === 'all' ? 1.56 : 0)
        duplicate.rotation.y = next === 'all' ? -0.23 : 0
      }
      for (const shadow of group.children.slice(pair && !isBox ? 2 : 1))
        shadow.visible = isBox || view === 'all' || (view === 'inner' && shadow.name !== 'secondAO')
      if (isBox) {
        group.children[0].rotation.x = 0
        group.children[0].position.set(0, 0, 0)
      }
      if (view === 'all') {
        group.position.set(
          pair ? (isBox ? 1.36 : -3.97) : isBox ? (c.form === 'loose' ? 0.87 : 1.3) : bag ? -2.17 : -1.9,
          0,
          isBox ? -0.92 : 1.62,
        )
        group.rotation.y = isBox ? (pair ? -0.22 : -0.36) : bag ? 0.49 : 0.32
      } else {
        group.position.set(0, 0, 0)
        group.rotation.y = isBox ? -0.21 : bag ? bagAngle : 0.08
      }
      if (bag && c.sachet) {
        const single = group.children[0]
        const batch = group.getObjectByName('sachets') as T.InstancedMesh
        const { scale, depth, slots, z } = pouchLayout(c.sachet)
        const inTray = next === 'box' || next === 'open'
        const samples = Math.min(slots.length, scale < 0.6 ? 3 : 1)
        single.visible = !inTray && next !== 'all'
        single.scale.z = depth / scale
        batch.visible = !single.visible
        batch.count = inTray ? slots.length : samples
        const transform = new T.Matrix4()
        for (let i = 0; i < batch.count; i++) {
          const { x, y } = slots[i]
          transform.makeScale(scale, scale, depth)
          if (inTray) {
            transform.setPosition(x, y - (bagHeight * scale) / 2, z)
          } else {
            transform.setPosition((i - (samples - 1) / 2) * bagWidth * scale * 1.08, 0, 0)
          }
          batch.setMatrixAt(i, transform)
        }
        batch.instanceMatrix.needsUpdate = true
        batch.computeBoundingSphere()
        if (next === 'all') {
          group.rotation.y = 0.27
          group.position.x = -1.95
          for (const shadow of group.children.slice(2)) shadow.scale.set(samples * scale, scale, 1)
        } else {
          for (const shadow of group.children.slice(2)) shadow.scale.set(1, 1, 1)
        }
      }
    }
    mount('box', pair ? 'pair' : 'box', c.gift)
    mount('inner', c.form, c.inner)
    draw()
  }
  return {
    update,
    snapshot() {
      const ratio = renderer.getPixelRatio()
      try {
        renderer.setPixelRatio(3000 / Math.max(width, height))
        draw()
        const output = document.createElement('canvas')
        output.width = el.width
        output.height = el.height
        const ctx = output.getContext('2d')!
        ctx.fillStyle = '#f4f1eb'
        ctx.fillRect(0, 0, output.width, output.height)
        ctx.drawImage(el, 0, 0)
        return output
      } finally {
        renderer.setPixelRatio(ratio)
        draw()
      }
    },
    move(p: Pose) {
      pose = p
      draw()
    },
    dispose() {
      cancelAnimationFrame(frame)
      env.dispose()
      resize.disconnect()
      free(scene)
      sun.shadow.dispose()
      renderer.dispose()
    },
  }
}
