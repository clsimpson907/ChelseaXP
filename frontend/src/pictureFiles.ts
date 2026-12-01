import { premadeModifiedAt, type FolderId } from './explorerLocations'
import type { SessionFile } from './recycleFolders'

function jpegFile(name: string, parent: FolderId, imageSrc: string): SessionFile {
  return {
    id: `picture-${parent}-${name}`,
    name,
    parent,
    icon: 'take-picture',
    type: 'JPEG Image',
    modifiedAt: premadeModifiedAt,
    imageSrc,
  }
}

const prankImages = import.meta.glob<string>('./assets/pranks/*.jpg', {
  eager: true,
  import: 'default',
  query: '?url',
})

export const pictureFiles = [
  jpegFile('Sunset.jpg', 'wallpapers', '/sunset.jpg'),
  ...Object.entries(prankImages)
    .sort(([first], [second]) => first.localeCompare(second))
    .map(([path, imageSrc]) => jpegFile(path.slice(path.lastIndexOf('/') + 1), 'pranks', imageSrc)),
]
