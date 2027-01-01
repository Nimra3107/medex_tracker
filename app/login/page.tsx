import { signIn, signUp } from '@/app/actions'
import { AuthSwitch } from '@/app/auth-ui'
import { fontVars } from '@/app/fonts'

export const metadata = { title: 'Log in · MedExTracker' }

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string; mode?: string }> }) {
  const { error, mode } = await searchParams
  return (
    <div className={`au ${fontVars}`}>
      <AuthSwitch actions={{ signIn, signUp }} error={error} start={mode === 'signup' ? 'b' : 'a'} />
    </div>
  )
}
