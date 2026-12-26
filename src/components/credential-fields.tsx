export function CredentialFields({ isNew = false }: { isNew?: boolean }) {
  return (
    <>
      <label className="block">
        <span className="mb-1 block font-medium">Email</span>
        <input className="field" name="email" type="email" autoComplete="email" required />
      </label>
      <label className="block">
        <span className="mb-1 block font-medium">Password</span>
        <input
          className="field"
          name="password"
          type="password"
          autoComplete={isNew ? 'new-password' : 'current-password'}
          minLength={isNew ? 10 : undefined}
          required
        />
        {isNew && <span className="mt-1 block text-ink-soft">At least 10 characters</span>}
      </label>
    </>
  );
}

export const readCredentials = (form: FormData) => ({
  email: form.get('email'),
  password: form.get('password'),
});
