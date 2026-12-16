import { useRef } from "react";
export function RichText({ value }: { value: string }) {
  return (
    <>
      {value
        ?.split(/(\*\*[^*]+\*\*|_[^_]+_)/g)
        .map((part, i) =>
          part.startsWith("**") && part.endsWith("**") ? (
            <b key={i}>{part.slice(2, -2)}</b>
          ) : part.startsWith("_") && part.endsWith("_") ? (
            <i key={i}>{part.slice(1, -1)}</i>
          ) : (
            part
          ),
        )}
    </>
  );
}
export function SoapEditor({
  value,
  onValue,
  required,
}: {
  value: string;
  onValue: (v: string) => void;
  required: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  function format(token: string) {
    const el = ref.current!;
    const start = el.selectionStart,
      end = el.selectionEnd,
      after = token === "• " ? "" : token;
    onValue(
      value.slice(0, start) +
        token +
        value.slice(start, end) +
        after +
        value.slice(end),
    );
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, end + token.length);
    });
  }
  return (
    <>
      <span className="flex gap-1 my-1">
        {["**", "_", "• "].map((x, i) => (
          <button
            key={x}
            type="button"
            className="ghost"
            onClick={() => format(x)}
          >
            {["Negrita", "Cursiva", "Viñeta"][i]}
          </button>
        ))}
      </span>
      <textarea
        ref={ref}
        rows={3}
        required={required}
        value={value}
        onChange={(e) => onValue(e.target.value)}
      />
      {value && (
        <span className="font-normal whitespace-pre-wrap">
          <RichText value={value} />
        </span>
      )}
    </>
  );
}
