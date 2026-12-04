import { Icon } from "../ui/icons.js";

export function ErrorScreen({ retry }: { retry: () => void }) {
  return (
    <div className="screen">
      <div className="body" style={{ flexDirection: "column", gap: 24 }}>
        <span style={{ fontSize: 72 }} aria-hidden="true">
          ⚠️
        </span>
        <button type="button" className="speaker start-btn" aria-label="Spróbuj ponownie" onClick={retry}>
          <Icon name="again" />
        </button>
      </div>
    </div>
  );
}
