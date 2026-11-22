import type { ReactNode } from "react";

export function RankedHeading({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <header className="ranked-heading">
      <h1>{title}</h1>
      {children}
    </header>
  );
}
