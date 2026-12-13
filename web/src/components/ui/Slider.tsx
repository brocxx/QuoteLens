type SliderProps = {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  label?: string;
  unit?: string;
  id?: string;
};

export function Slider({
  value,
  min,
  max,
  step = 1,
  onChange,
  label,
  unit = "",
  id,
}: SliderProps) {
  return (
    <div className="space-y-2">
      {label && (
        <div className="flex items-center justify-between text-[13px]">
          <label htmlFor={id} className="font-medium text-[var(--muted)]">
            {label}
          </label>
          <span className="font-semibold text-[var(--ink)] tabular-nums">
            {value}
            {unit}
          </span>
        </div>
      )}
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-1.5 rounded-full appearance-none bg-[var(--surface-sunken)] border border-[var(--hairline)] accent-[var(--accent)] cursor-pointer"
      />
    </div>
  );
}
