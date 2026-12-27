// Build delivery variants in the temporary release tree. Keep the original masters in Git.
import { join } from 'node:path'
import sharp from 'sharp'

const target = process.argv[2]
if (!target) throw new Error('Pass the output directory for release assets')
for (const [name, width] of [['hero', 1920], ['scenes', 1080], ['detail', 880]]) {
  const file = 'tea-' + name + '.webp'
  const result = await sharp(join('public', file))
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: 78, effort: 6 })
    .toFile(join(target, file))
  console.log(file, result.width, result.height, result.size)
}
