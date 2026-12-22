/* SafeGithubLink — renders an <a> only for https://github.com/ URLs (AC-61);
   any other value (javascript:, data:, other hosts) falls back to plain text. */
import React from "react";
import { isGithubUrl } from "./helpers";

export function SafeGithubLink({
  href,
  children,
  mono,
  label,
}: {
  href: string | null | undefined;
  children: React.ReactNode;
  mono?: boolean;
  /** Accessible name when the visible text is terse (e.g. "Job"). */
  label?: string;
}) {
  if (!isGithubUrl(href)) return <span className={mono ? "mono" : undefined}>{children}</span>;
  return (
    <a
      className={mono ? "mono" : undefined}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      style={{ color: "var(--accent-text)", textDecoration: "none" }}
    >
      {children}
    </a>
  );
}
