export function HermesMark() {
  return <span className="hermes-brand-mark" aria-hidden="true" />;
}

export function HermesBrand() {
  return (
    <a href="/" className="hermes-brand" aria-label="Hermes home">
      <HermesMark />
      HERMES
    </a>
  );
}
