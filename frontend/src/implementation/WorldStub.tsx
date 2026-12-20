import { getWinner } from '../lib/rank';
import { formatScore } from '../lib/format';
import { useStore } from '../state/store';

export interface WorldStubProps {
  onBackToBlueprint: () => void;
}

export default function WorldStub({ onBackToBlueprint }: WorldStubProps) {
  const { state } = useStore();
  const winner = state.result ? getWinner(state.result) : null;
  const profileName = state.profile?.name ?? 'No profile loaded';

  return (
    <section className="impl-stub" aria-label="Implementation mode preview">
      <div className="impl-stub__strip">
        <span className="type-small">
          {profileName}
          {winner ? ` · #1 ${winner.label} (${formatScore(winner.score)})` : ''}
        </span>
        <button
          type="button"
          className="sheet-link-btn impl-stub__link type-small"
          onClick={onBackToBlueprint}
        >
          Back to Blueprint to change inputs
        </button>
      </div>

      <div className="impl-stub__canvas">
        <h2 className="type-serif-32" style={{ color: 'var(--paper-ink)' }}>
          Implementation view
        </h2>
        <p className="type-small" style={{ margin: 0, maxWidth: '52ch' }}>
          The lazy-loaded Implementation view is active and reads the existing evaluation result
          without refetching. The 3D planet scene attaches in a later task.
        </p>
      </div>
    </section>
  );
}
