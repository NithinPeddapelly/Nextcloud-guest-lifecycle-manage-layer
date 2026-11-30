import { STATUSES } from "./util.js";

export default function Status({ value }) {
  const known = STATUSES[value];
  return (
    <span className="status">
      <span className={`dot ${known ? known.tone : ""}`} aria-hidden="true" />
      {known ? known.label : value}
    </span>
  );
}
