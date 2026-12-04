import type { MouseEventHandler } from 'react'
import { deleteConfirmationIcon } from './recycleFolders'
import ExplorerDialog from './ExplorerDialog'

const errorTitles = {
  rename: 'Error Renaming File or Folder',
  delete: 'Error Deleting File or Folder',
  move: 'Error Moving File or Folder',
}

export default function ExplorerItemDialog({ name, onCancel, onConfirm, operation = 'delete', isFolder = false }: {
  name: string
  isFolder?: boolean
  onCancel: () => void
  onConfirm?: MouseEventHandler<HTMLButtonElement>
  operation?: keyof typeof errorTitles
}) {
  return (
    <ExplorerDialog title={onConfirm ? (isFolder ? 'Confirm Folder Delete' : 'Confirm File Delete') : errorTitles[operation]}
      onClose={onCancel} onConfirm={onConfirm} exclamation={operation === 'move'}>
      {onConfirm ? <div className="folder-delete-error">
        <img src={deleteConfirmationIcon} alt="" width="32" height="32" />
        <p>Are you sure you want to delete {isFolder ? 'the folder ' : 'the file '}“{name}”{isFolder ? ' and all its contents' : ''}?</p>
      </div> : (
        <div className="folder-delete-error">
          <img src="/icons/critical.png" alt="" width="32" height="32" />
          <p>Cannot {operation} {name}: Access is denied.</p>
        </div>
      )}
    </ExplorerDialog>
  )
}
