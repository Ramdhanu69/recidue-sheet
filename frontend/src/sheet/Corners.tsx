export function Corners() {
  return (
    <div className="corners" aria-hidden="true">
      <svg
        className="corner-mark corner-mark--tl"
        viewBox="0 0 16 16"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path d="M0.5 16V0.5H16" stroke="currentColor" strokeWidth="1" />
      </svg>
      <svg
        className="corner-mark corner-mark--tr"
        viewBox="0 0 16 16"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path d="M0 0.5H15.5V16" stroke="currentColor" strokeWidth="1" />
      </svg>
      <svg
        className="corner-mark corner-mark--bl"
        viewBox="0 0 16 16"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path d="M0.5 0V15.5H16" stroke="currentColor" strokeWidth="1" />
      </svg>
      <svg
        className="corner-mark corner-mark--br"
        viewBox="0 0 16 16"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path d="M0 15.5H15.5V0" stroke="currentColor" strokeWidth="1" />
      </svg>
    </div>
  );
}
