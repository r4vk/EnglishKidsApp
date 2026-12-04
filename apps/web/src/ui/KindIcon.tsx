import type { ExerciseKind, Form } from "../engine/kinds.js";
import { KIND_INFO } from "../engine/kinds.js";
import { Icon } from "./icons.js";

function Chip({ form }: { form: Form }) {
  if (form === "txt") return <span className="chip abc">abc</span>;
  return (
    <span className="chip">
      <Icon name={form === "snd" ? "spk" : "pic"} />
    </span>
  );
}

/** "What you get › what you pick" pictogram from the mockups; yes-no shows ✓ ✗, matching shows a wavy line. */
export function KindIcon({ kind }: { kind: ExerciseKind }) {
  const info = KIND_INFO[kind];
  if (info.mechanic === "yes-no") {
    return (
      <>
        <span className="chip" style={{ color: "#1f7a3a" }}>
          <Icon name="yes" />
        </span>
        <span className="chip" style={{ color: "#b23a55" }}>
          <Icon name="no" />
        </span>
      </>
    );
  }
  const a = info.stimulus ?? "img";
  const b = info.answer ?? "txt";
  return (
    <>
      <Chip form={a} />
      <Icon name={info.mechanic === "match" ? "wave" : "to"} className={info.mechanic === "match" ? "wave" : "to"} />
      <Chip form={b} />
    </>
  );
}
