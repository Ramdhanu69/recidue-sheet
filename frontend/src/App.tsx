import { Sheet } from './sheet/Sheet';
import { Dimension } from './sheet/Dimension';

export function App() {
  return (
    <Sheet
      mode="blueprint"
      profileName="Awaiting evaluation"
      readout="—"
      readoutLabel="Winner score"
    >
      <section aria-label="Blueprint workspace">
        <h1 className="type-serif-32">Sludge decision sheet</h1>
        <p className="type-small" style={{ color: 'var(--sheet-fg-muted)' }}>
          Backend evaluation and interactive modules are attached in subsequent
          tasks.
        </p>
        <Dimension label="Input feed pending" length={96} />
      </section>
    </Sheet>
  );
}
