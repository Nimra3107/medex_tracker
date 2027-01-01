import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { saveSettings, saveAccount, changeMyPassword } from '@/app/actions'
import { PasswordInput } from '@/app/password-input'
import { Submit } from '@/app/ui'

export default async function Settings({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { supabase, profile, isAdmin } = await requireUser()
  if (!isAdmin) redirect('/dashboard')
  const { error, ok } = await searchParams
  const { data: { user } } = await supabase.auth.getUser()
  const { data } = await supabase.from('pharmacies').select('*').single()
  return (
    <>
      <h1>Settings</h1>
      {error && <p className="error">{error}</p>}
      {ok && <p className="okbox">{ok}</p>}
      <div className="set-hero">
        <div className="set-avatar">{(profile.full_name || '?').trim().charAt(0).toUpperCase()}</div>
        <div><h2>{profile.full_name}</h2><p>{user?.email} · {data?.name}</p></div>
        <span className="set-badge">Admin</span>
      </div>
      <div className="set-grid">
        <form action={saveAccount} className="card set-card">
          <h2><i>👤</i>My account</h2>
          <label>Name<input name="name" required defaultValue={profile.full_name} /></label>
          <label>Email (login)<input name="email" type="email" required defaultValue={user?.email ?? ''} /></label>
          <p className="muted">Changing the email changes what you type to log in. It takes effect immediately.</p>
          <Submit>Save account</Submit>
        </form>
        <form action={changeMyPassword} className="card set-card">
          <h2><i>🔒</i>Change password</h2>
          <PasswordInput name="current_password" label="Current password" autoComplete="current-password" />
          <PasswordInput name="new_password" label="New password" placeholder="At least 8 characters" />
          <PasswordInput name="confirm_password" label="Repeat the new password" />
          <p className="muted">A password is stored in a scrambled form, so it can never be shown.</p>
          <Submit>Change password</Submit>
        </form>
      </div>
      <form action={saveSettings} className="card set-wide">
        <div className="set-card">
          <h2><i>🧾</i>Pharmacy and invoice</h2>
          <div className="set-fields">
            <label className="full">Pharmacy name<input name="name" required defaultValue={data?.name} /></label>
            <label>Phone<input name="phone" defaultValue={data?.phone ?? ''} /></label>
            <label>Address<input name="address" defaultValue={data?.address ?? ''} /></label>
          </div>
          <p className="muted">These details are printed at the top of every bill.</p>
          <Submit>Save</Submit>
        </div>
        <div className="set-logo">
          {data?.logo ? <img src={data.logo} alt="Logo" /> : <div className="ph">💊</div>}
          <label>Logo (up to 200 KB)<input name="logo" type="file" accept="image/png,image/jpeg,image/webp" /></label>
        </div>
      </form>
    </>
  )
}
