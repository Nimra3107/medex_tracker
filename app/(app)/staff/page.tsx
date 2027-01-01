import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { addStaff, updateStaff, saveStaffLogin, resetStaffPassword } from '@/app/actions'
import { PERMISSIONS } from '@/lib/permissions'
import { Submit } from '@/app/ui'
import { PasswordInput } from '@/app/password-input'

export default async function Staff({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { supabase, isAdmin } = await requireUser()
  if (!isAdmin) redirect('/dashboard')
  const { error, ok } = await searchParams
  const { data, error: loadError } = await supabase.from('profiles').select('*').eq('role', 'staff').order('full_name')
  if (loadError) throw new Error(loadError.message)
  // login emails live in the auth system; only the admin's own staff are looked up
  const admin = createAdminClient()
  const emails = new Map<string, string>()
  await Promise.all(data.map(async s => { const { data: u } = await admin.auth.admin.getUserById(s.id); if (u.user?.email) emails.set(s.id, u.user.email) }))
  return (
    <>
      <h1>Staff</h1>
      <p>Passwords are stored in a scrambled form and can never be shown, not even to you. If a staff member forgets theirs, set a new one below and tell them.</p>
      {error && <p className="error">{error}</p>}
      {ok && <p className="okbox">{ok}</p>}
      <form action={addStaff} className="card grid">
        <h2 style={{ gridColumn: '1/-1' }}>Add staff</h2>
        <label>Name<input name="name" required /></label>
        <label>Email (login)<input name="email" type="email" required /></label>
        <PasswordInput name="password" label="Password" />
        <Submit>Add staff</Submit>
      </form>
      {data.map(s => (
        <div key={`${s.id}-${s.permissions}-${s.is_active}-${s.full_name}-${emails.get(s.id)}`} className="card">
          <h2>{s.full_name} {!s.is_active && <span className="pill-rejected">Blocked</span>}</h2>
          <form action={saveStaffLogin} className="grid">
            <input type="hidden" name="id" value={s.id} />
            <label>Name<input name="name" required defaultValue={s.full_name} /></label>
            <label>Email (login)<input name="email" type="email" required defaultValue={emails.get(s.id) ?? ''} /></label>
            <Submit>Save name and email</Submit>
          </form>
          <form action={resetStaffPassword} className="grid">
            <input type="hidden" name="id" value={s.id} />
            <PasswordInput name="password" label="Set a new password" placeholder="At least 8 characters" />
            <Submit>Change password</Submit>
          </form>
          <form action={updateStaff}>
            <input type="hidden" name="id" value={s.id} />
            <h3>Permissions</h3>
            <div className="grid">
              {Object.entries(PERMISSIONS).map(([key, label]) => (
                <label key={key} className="check"><input type="checkbox" name="permissions" value={key} defaultChecked={s.permissions.includes(key)} />{label}</label>
              ))}
            </div>
            <p><label className="check"><input type="checkbox" name="is_active" defaultChecked={s.is_active} />Account active (untick to block)</label></p>
            <Submit>Save permissions</Submit>
          </form>
        </div>
      ))}
      {!data.length && <p>No staff yet.</p>}
    </>
  )
}
