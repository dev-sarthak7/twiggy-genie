import { humanise } from '@/lib/format';
import { ALLERGENS } from '@/server/domain/allergens';
import { CITIES } from '@/server/domain/cities';
import { DIETS, type Diet } from '@/server/domain/diet';
import type { toProfileDto } from '@/server/services/profile';

export type ProfileView = ReturnType<typeof toProfileDto>;

export const DIET_LABELS: Record<Diet, string> = {
  veg: 'Vegetarian',
  jain: 'Jain',
  eggetarian: 'Eggetarian',
  nonveg: 'Everything',
};

export function ProfileFields({ profile }: { profile?: ProfileView }) {
  return (
    <>
      <fieldset>
        <legend className="mb-2 font-medium">What do you eat?</legend>
        <div className="flex flex-wrap gap-2">
          {DIETS.map((diet) => (
            <Choice
              key={diet}
              type="radio"
              name="diet"
              value={diet}
              label={DIET_LABELS[diet]}
              checked={diet === profile?.diet}
            />
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 font-medium">Any allergies?</legend>
        <div className="flex flex-wrap gap-2">
          {ALLERGENS.map((allergen) => (
            <Choice
              key={allergen}
              type="checkbox"
              name="allergens"
              value={allergen}
              label={humanise(allergen)}
              checked={profile?.allergens.includes(allergen) ?? false}
            />
          ))}
        </div>
      </fieldset>
      <label className="block">
        <span className="mb-1 block font-medium">City</span>
        <select className="field" name="city" defaultValue={profile?.city} required>
          {CITIES.map((city) => (
            <option key={city}>{city}</option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="mb-1 block font-medium">Name</span>
        <input
          className="field"
          name="name"
          autoComplete="name"
          defaultValue={profile?.name ?? undefined}
          maxLength={80}
        />
        <span className="mt-1 block text-ink-soft">
          Optional. Shown on your bill and orders, and never sent to the AI.
        </span>
      </label>
      <label className="block">
        <span className="mb-1 block font-medium">Delivery address</span>
        <input
          className="field"
          name="address_line"
          autoComplete="street-address"
          defaultValue={profile?.address_line}
          minLength={5}
          maxLength={200}
          required
        />
      </label>
      <label className="block">
        <span className="mb-1 block font-medium">Usual budget per order, in rupees</span>
        <input
          className="field"
          name="default_budget"
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          defaultValue={profile?.default_budget ?? undefined}
        />
        <span className="mt-1 block text-ink-soft">
          Optional. Genie asks you twice before going over it.
        </span>
      </label>
    </>
  );
}

interface ChoiceProps {
  type: 'radio' | 'checkbox';
  name: string;
  value: string;
  label: string;
  checked: boolean;
}

function Choice({ type, name, value, label, checked }: ChoiceProps) {
  return (
    <label className="cursor-pointer rounded-md border border-steel-line px-3 py-1.5 first-letter:uppercase has-checked:border-leaf has-checked:bg-leaf-tint has-checked:font-medium has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-turmeric">
      <input
        className="sr-only"
        type={type}
        name={name}
        value={value}
        defaultChecked={checked}
        required={type === 'radio'}
      />
      <span className="inline-block first-letter:uppercase">{label}</span>
    </label>
  );
}

export function readProfile(form: FormData) {
  const budget = form.get('default_budget');
  return {
    name: String(form.get('name') ?? '').trim() || null,
    diet: form.get('diet'),
    allergens: form.getAll('allergens'),
    city: form.get('city'),
    address_line: form.get('address_line'),
    default_budget: budget ? Number(budget) : null,
  };
}
