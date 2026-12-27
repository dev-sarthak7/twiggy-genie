interface ChoiceProps {
  type: 'radio' | 'checkbox';
  name: string;
  value: string;
  label: string;
  checked: boolean;
  onChange?: () => void;
}

/** A radio button or checkbox drawn as a small button. */
export function Choice({ type, name, value, label, checked, onChange }: ChoiceProps) {
  return (
    <label className="cursor-pointer rounded-md border border-steel-line px-3 py-1.5 first-letter:uppercase has-checked:border-leaf has-checked:bg-leaf-tint has-checked:font-medium has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-turmeric">
      <input
        className="sr-only"
        type={type}
        name={name}
        value={value}
        defaultChecked={checked}
        onChange={onChange}
        required={type === 'radio'}
      />
      <span className="inline-block first-letter:uppercase">{label}</span>
    </label>
  );
}
