import type { AiStatus } from "@ek/shared";
import { useEffect, useState } from "react";
import type { AdminApi } from "./api.js";

const usd = (n: number) => n.toFixed(2).replace(".", ",");

/** This month's AI spending, and a warning once the budget is spent (spec 7.5). */
export function AiBanner({ api, showSpending = false }: { api: AdminApi; showSpending?: boolean }) {
  const [status, setStatus] = useState<AiStatus | null>(null);

  useEffect(() => {
    let live = true;
    api.aiStatus().then(
      (s) => live && setStatus(s),
      () => {}, // the rest of the panel reports connection problems
    );
    return () => {
      live = false;
    };
  }, [api]);

  if (!status) return null;
  const spent = `wydano ${usd(status.spentUsd)} z ${usd(status.budgetUsd)} USD`;
  return (
    <>
      {status.exhausted && (
        <p className="admin-warning admin-banner" role="alert">
          Budżet AI na ten miesiąc się wyczerpał ({spent}). Nowe zadania poczekają do przyszłego miesiąca albo do
          podniesienia EK_MONTHLY_BUDGET_USD.
        </p>
      )}
      {showSpending && (
        <p className="admin-meta">
          AI: {spent} w tym miesiącu{status.provider === "mock" ? " (atrapa, bez OpenAI)" : ""}
        </p>
      )}
    </>
  );
}
