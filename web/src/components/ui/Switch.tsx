type SwitchProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  id?: string;
};

export function Switch({ checked, onChange, label, id }: SwitchProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="inline-flex items-center gap-3 cursor-pointer group"
    >
      <span
        className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border transition-colors duration-200 ${
          checked
            ? "bg-[var(--accent)] border-transparent"
            : "bg-[var(--surface-sunken)] border-[var(--hairline-strong)]"
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-sm transform transition-transform duration-200 mt-[1px] ${
            checked ? "translate-x-[21px]" : "translate-x-[1px]"
          }`}
        />
      </span>
      {label && <span className="text-[14px] font-medium text-[var(--ink)]">{label}</span>}
    </button>
  );
}
