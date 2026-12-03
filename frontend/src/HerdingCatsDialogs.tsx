import ExplorerDialog from './ExplorerDialog'

export function HerdingCatsIntro({ onStart, onClose }: { onStart: () => void; onClose: () => void }) {
  return (
    <ExplorerDialog title="Herding Cats" confirmLabel="Start Game" dismissLabel="Cancel" onConfirm={onStart} onClose={onClose}>
      <div className="herding-cats-intro">
        <p>Oh no! Do you even know what you've opened? That's a portal to the cat dimension! Soon cats are going to be using that to escape and the consequences could be CATastrophic! Quick, drag the cats back to the portal before something serious happens! You don't want them to reach your system files and tear stuff up!</p>
        <p>Need a cat nap? Close the portal window at any time to end the game and I'll tell you how bad you did.</p>
      </div>
    </ExplorerDialog>
  )
}

export function HerdingCatsScore({ score, onClose }: { score: number; onClose: () => void }) {
  return (
    <ExplorerDialog title="Herding Cats" onClose={onClose}>
      <p className="herding-cats-score">You scored {score} {score === 1 ? 'point' : 'points'}.</p>
    </ExplorerDialog>
  )
}
