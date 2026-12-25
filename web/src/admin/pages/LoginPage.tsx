import { useState, type FormEvent } from 'react';
import { useAuth } from '../../auth/store';
import { IS_DEMO } from '../../lib/base';
import { Button, Field, Input } from '../../ui';

export function LoginPage() {
  const login = useAuth((s) => s.login);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось войти');
    } finally {
      setBusy(false);
    }
  }

  if (IS_DEMO)
    return (
      <div className="grid h-full place-items-center bg-ink-900 p-4">
        <div className="w-full max-w-sm space-y-4 rounded-2xl border border-white/10 bg-ink-850 p-6">
          <h1 className="text-2xl font-extrabold">Админка демо-версии</h1>
          <p className="text-sm text-slate-300">Пароль не нужен. Правки сохраняются только на этом устройстве.</p>
          {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
          <Button variant="primary" loading={busy} className="w-full" data-testid="demo-login" onClick={() => { setBusy(true); login('demo', 'demo').catch((e: Error) => { setError(e.message); setBusy(false); }); }}>Открыть админку</Button>
        </div>
      </div>
    );

  return (
    <div className="grid h-full place-items-center bg-ink-900 p-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-2xl border border-white/10 bg-ink-850 p-6 shadow-2xl shadow-black/40">
        <h1 className="text-2xl font-extrabold">Вход в админку</h1>
        <Field label="Email">
          <Input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Пароль" error={error}>
          <Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Button type="submit" variant="primary" loading={busy} className="w-full">
          Войти
        </Button>
      </form>
    </div>
  );
}
