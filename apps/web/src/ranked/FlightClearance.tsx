import {
  ArrowRight,
  Check,
  Clock3,
  ShieldCheck,
  WalletCards,
} from "lucide-react";
import type { Hex, RankedPermit } from "@hermes/shared/ranked";

export type ClearanceAction = "preparing" | "signing";

const timeFormat = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
});

export function FlightClearance({
  address,
  permit,
  active,
  action,
  disabled,
  weekly,
  onReview,
  onSign,
  onCancel,
}: {
  address: Hex;
  permit?: RankedPermit;
  active?: { expiresAt: number; maxAttempts: number | null };
  action?: ClearanceAction;
  disabled: boolean;
  weekly: boolean;
  onReview: () => void;
  onSign: () => void;
  onCancel: () => void;
}) {
  const expired = Boolean(permit && permit.expiresAt <= Date.now() / 1_000);
  const ready = Boolean(active && !permit);
  const approval = permit ?? active;
  const canSign = Boolean(permit && !expired);
  return (
    <section
      className="ranked-panel clearance-panel"
      aria-labelledby="flight-clearance"
    >
      <div className="clearance-header">
        <div className="clearance-title">
          <ShieldCheck size={22} aria-hidden="true" />
          <h2 id="flight-clearance">Flight clearance</h2>
        </div>
        <p
          className={`clearance-state${ready ? " clearance-state--ready" : ""}`}
          role="status"
        >
          {ready && <Check size={15} aria-hidden="true" />}
          {ready
            ? "Cleared to fly"
            : expired
              ? "Review expired"
              : permit
                ? "Ready to sign"
                : "Clearance needed"}
        </p>
      </div>
      <p>
        {ready
          ? weekly
            ? "Enter this week’s challenge below."
            : "Create or join a duel below."
          : expired
            ? "Review a new clearance before signing."
            : "Give Hermes permission to register ranked starts for your wallet. Signing costs no gas."}
      </p>
      {approval && (
        <dl className="clearance-limits">
          {approval.maxAttempts != null && (
            <div>
              <dt>Start limit</dt>
              <dd>Up to {approval.maxAttempts} flights</dd>
            </div>
          )}
          <div>
            <dt>Expires</dt>
            <dd>
              <Clock3 size={14} aria-hidden="true" />
              <time
                dateTime={new Date(approval.expiresAt * 1_000).toISOString()}
              >
                {timeFormat.format(new Date(approval.expiresAt * 1_000))}
              </time>
            </dd>
          </div>
        </dl>
      )}
      <div className="clearance-actions">
        <button
          type="button"
          className={ready ? "arcade-secondary" : "arcade-primary"}
          disabled={disabled}
          onClick={canSign ? onSign : onReview}
        >
          {canSign && <WalletCards size={17} aria-hidden="true" />}
          {action === "preparing"
            ? "Preparing clearance…"
            : action === "signing"
              ? "Waiting for wallet…"
              : canSign
                ? "Sign in wallet"
                : ready
                  ? "Renew clearance"
                  : "Review clearance"}
          {!action && !canSign && <ArrowRight size={16} aria-hidden="true" />}
        </button>
        {permit && (
          <button
            type="button"
            className="arcade-secondary"
            disabled={disabled}
            onClick={onCancel}
          >
            Cancel review
          </button>
        )}
      </div>
      {permit && (
        <details className="clearance-details">
          <summary>Signature details</summary>
          <dl>
            <div>
              <dt>Pilot</dt>
              <dd>{permit.pilot}</dd>
            </div>
            <div>
              <dt>Hermes contract</dt>
              <dd>{address}</dd>
            </div>
            <div>
              <dt>Flight relayer</dt>
              <dd>{permit.relayer}</dd>
            </div>
          </dl>
        </details>
      )}
    </section>
  );
}
