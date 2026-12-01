export type PictureCommand = {
  icon: string
  label: string
  action: () => void
  pressed?: boolean
  disabled?: boolean
}

export default function PictureControls({ className, label, groups }: {
  className: string
  label: string
  groups: PictureCommand[][]
}) {
  return <div className={className} role="group" aria-label={label}>
    {groups.map((commands) => <div className="picture-viewer-controls" key={commands[0].icon}>
      {commands.map(({ icon, label, action, pressed, disabled }) => (
        <button key={icon} type="button" aria-label={label} aria-pressed={pressed} disabled={disabled}
          data-tooltip={label} onClick={action}>
          <img src={`/icons/picture-viewer/${icon}.png`} alt="" width="16" height="16" draggable={false} />
        </button>
      ))}
    </div>)}
  </div>
}
