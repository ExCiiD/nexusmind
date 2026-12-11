import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { OTP_MAX, OTP_MIN, PASSWORD_MAX, PASSWORD_MIN, accessRequestUrl, isAcceptablePassword, otpLength } from '@/lib/accessCore'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { CloudStatus } from '@/lib/ipc'
import { LegalDialog } from './LegalDialog'
import { AuthLogo, LangSwitch, RiotNoticeLine } from './AuthChrome'
import { LineArt } from '@/components/art/LineArt'
import { DARK_INK } from '@/components/art/darkInk'
import loginHero from '@/assets/art/login-hero.webp'

/**
 * An Ascend account is required: it authenticates Riot calls (the Riot API
 * key lives in our proxy, not in the app) and owns the cloud backups.
 * Builds without cloud configuration (CI, tests) skip the gate.
 */
/** `loginFooter`: extra content under the sign-in form (the web app shows the download link there). */
export function CloudGate({ children, loginFooter }: { children: ReactNode; loginFooter?: ReactNode }) {
  const { t } = useTranslation()
  const [status, setStatus] = useState<CloudStatus | null>(null)
  // The status call failed (server unreachable, auth timed out): show a
  // retry screen instead of an endless spinner. Reset by each new attempt.
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const retry = useCallback(() => { setFailed(false); setAttempt((n) => n + 1) }, [])

  useEffect(() => {
    let alive = true
    window.api.cloudStatus()
      .then((s) => { if (alive) setStatus(s) })
      .catch((err) => {
        console.warn('[CloudGate] cloud status failed:', err)
        if (alive) setFailed(true)
      })
    return () => { alive = false }
  }, [attempt])

  useEffect(() => {
    const off = window.api.onCloudAuthChanged((user) => {
      // Sign-outs apply at once; a sign-in made on the login screen is applied by
      // CloudLogin itself once it is done (it may still offer to set a password).
      setStatus((prev) => (prev ? (user && !prev.user ? prev : { ...prev, user }) : prev))
    })
    return off
  }, [])

  if (status === null && failed) {
    // Error state (V6): what happened, what is kept, one action.
    return (
      <main className="flex h-screen items-center justify-center bg-ground p-4">
        <div role="alert" className="flex w-full max-w-sm flex-col items-center space-y-3 text-center">
          <LineArt id="empty-offline" size={120} accent="var(--fatale)" />
          <h1 className="t-panel">{t('cloud.gate.unreachableTitle')}</h1>
          <p className="text-sm text-ink">{t('cloud.gate.unreachableDesc')}</p>
          <Button onClick={retry} autoFocus>{t('cloud.gate.retry')}</Button>
        </div>
      </main>
    )
  }
  if (status === null) {
    return (
      <main className="flex h-screen items-center justify-center bg-ground">
        <Loader2 className="h-5 w-5 animate-spin text-ink-low" aria-hidden />
        <span className="sr-only">{t('common.loading')}</span>
      </main>
    )
  }
  if (!status.configured || status.user) return <>{children}</>
  return <CloudLogin footer={loginFooter} onSignedIn={(user) => setStatus({ ...status, user })} />
}

/** Per-device conveniences (last e-mail, preferred sign-in method); never required. */
const LAST_EMAIL_KEY = 'nexusmind-last-email'
const LOGIN_MODE_KEY = 'nexusmind-login-mode'
function readPref(key: string): string | null {
  try { return window.localStorage.getItem(key) } catch { return null }
}
function writePref(key: string, value: string): void {
  try { window.localStorage.setItem(key, value) } catch { /* storage blocked */ }
}

function errorKey(err: unknown): string {
  const msg = (err as Error)?.message ?? ''
  if (msg.includes('AUTH_NEEDS_INVITE')) return 'cloud.login.errors.needsInvite'
  if (msg.includes('INVITE_INVALID')) return 'cloud.login.errors.inviteInvalid'
  if (msg.includes('AUTH_RATE_LIMITED')) return 'cloud.login.errors.rateLimited'
  if (msg.includes('AUTH_EMAIL_NOT_CONFIRMED')) return 'cloud.login.errors.emailNotConfirmed'
  if (msg.includes('AUTH_BAD_PASSWORD')) return 'cloud.login.errors.badPassword'
  if (msg.includes('AUTH_WEAK_PASSWORD')) return 'cloud.login.errors.weakPassword'
  if (msg.includes('AUTH_INVALID_CODE') || msg.includes('invalid code')) return 'cloud.login.errors.invalidCode'
  if (msg.includes('Invalid input') && msg.includes('cloud:send-code')) return 'cloud.login.errors.invalidEmail'
  return 'cloud.login.errors.generic'
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
/** The e-mail code's length, as set in Supabase (VITE_OTP_LENGTH; 6 by default). A longer pasted code is accepted. */
const OTP_LENGTH = otpLength(import.meta.env.VITE_OTP_LENGTH)

/**
 * Sign-in, refonte v2 lot 3 (docs/design/refonte-ui/v2/5-connexion.png, web review S-3): the promise and an annotated
 * game on the left, the form on the right (e-mail → 6-digit code, or password), FR / EN, Riot's notice. Every path of
 * the previous screen stays: code, password, invite code, setting a password after the first code, legal documents.
 */
export function CloudLogin({ onSignedIn, footer }: { onSignedIn: (user: CloudStatus['user']) => void; footer?: ReactNode }) {
  const { t, i18n } = useTranslation()
  const [email, setEmail] = useState(() => readPref(LAST_EMAIL_KEY) ?? '')
  const [code, setCode] = useState('')
  const [password, setPasswordValue] = useState('')
  // A user who set a password signs in with it: no e-mail needed.
  const [mode, setMode] = useState<'code' | 'password'>(() => (readPref(LOGIN_MODE_KEY) === 'password' ? 'password' : 'code'))
  // Invite-only access: the first sign-in of an e-mail needs an invite code.
  const [invite, setInvite] = useState(() => { const v: unknown = window.api.pendingInviteCode?.(); return typeof v === 'string' ? v : '' })
  const [showInvite, setShowInvite] = useState(invite !== '')
  const [step, setStep] = useState<'email' | 'code' | 'set-password'>('email')
  // 11/12/2026: the address whose invite code was already redeemed: « Renvoyer » no longer sends the spent code.
  const [redeemedFor, setRedeemedFor] = useState<string | null>(null)
  const [pendingUser, setPendingUser] = useState<CloudStatus['user']>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [legal, setLegal] = useState<'privacy' | 'terms' | null>(null)
  const emailRef = useRef<HTMLInputElement>(null)

  const finish = (user: CloudStatus['user'], usedMode: 'code' | 'password') => {
    writePref(LAST_EMAIL_KEY, email.trim().toLowerCase())
    writePref(LOGIN_MODE_KEY, usedMode === 'password' || user?.hasPassword ? 'password' : 'code')
    onSignedIn(user)
  }
  // The principal button is always active (S-3): an empty or wrong e-mail is said, not greyed out.
  const emailOk = () => {
    if (EMAIL_RE.test(email.trim())) return true
    setError(t('cloud.login.errors.invalidEmail'))
    emailRef.current?.focus()
    return false
  }

  const signInPassword = async () => {
    if (!emailOk()) return
    if (!password) { setError(t('authV2.passwordMissing')); return }
    setBusy(true)
    setError(null)
    try {
      const user = await window.api.cloudSignInPassword(email, password)
      if (user) finish(user, 'password')
    } catch (err) {
      setError(t(errorKey(err)))
    } finally {
      setBusy(false)
    }
  }

  const savePassword = async () => {
    setBusy(true)
    setError(null)
    try {
      const user = await window.api.cloudSetPassword(password)
      finish(user ?? pendingUser, 'password')
    } catch (err) {
      setError(t(errorKey(err)))
    } finally {
      setBusy(false)
    }
  }

  const sendCode = async () => {
    if (!emailOk()) return
    setBusy(true)
    setError(null)
    try {
      const address = email.trim().toLowerCase()
      const withInvite = showInvite && invite.trim() && redeemedFor !== address ? invite : undefined
      await window.api.cloudSendCode(email, withInvite)
      if (withInvite) setRedeemedFor(address)
      setCode('')
      setStep('code')
    } catch (err) {
      if ((err as Error)?.message?.includes('AUTH_NEEDS_INVITE')) setShowInvite(true)
      setError(t(errorKey(err)))
    } finally {
      setBusy(false)
    }
  }

  const verify = async (value = code) => {
    if (value.length < OTP_MIN || busy) return
    setBusy(true)
    setError(null)
    try {
      const user = await window.api.cloudVerifyCode(email, value)
      if (!user) return
      // First code sign-in: offer a password so the next sign-in needs no e-mail.
      if (user.hasPassword) finish(user, 'code')
      else { setPendingUser(user); setPasswordValue(''); setStep('set-password') }
    } catch (err) {
      setError(t(errorKey(err)))
    } finally {
      setBusy(false)
    }
  }

  const textBtn = 'text-[13px] font-medium text-ink underline-offset-4 hover:text-ink-hi hover:underline'
  const spinner = busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null

  return (
    <div className="flex h-screen overflow-hidden bg-ground" data-testid="login-screen">
      {/* Right: the promise (large screens), on the login hero (06/12: the form moved to the left, on the picture's dark side). */}
      <section className="hidden min-h-0 flex-1 flex-col overflow-y-auto bg-[#07080C] bg-cover px-16 py-12 [@media(max-height:820px)]:py-6 lg:order-2 lg:flex" aria-hidden={false} data-testid="login-hero"
        style={{ ...DARK_INK, backgroundImage: `linear-gradient(0deg, rgb(7 8 12 / 0.9) 0%, rgb(7 8 12 / 0.72) 50%, rgb(7 8 12 / 0.2) 85%), url("${loginHero}")`, backgroundPosition: '62% center' }}>
        <AuthLogo />
        <div className="flex flex-1 items-end py-10 [@media(max-height:820px)]:py-4"><LoginPromise /></div>
      </section>

      {/* Left: the form. */}
      <main className="flex min-h-0 w-full flex-col overflow-y-auto px-6 py-8 [@media(max-height:820px)]:py-5 sm:px-12 lg:order-1 lg:w-[560px] lg:shrink-0 xl:w-[680px] xl:px-[120px]">
        <div className="flex items-center justify-between">
          <AuthLogo className="lg:invisible" />
          <LangSwitch />
        </div>

        <div className="flex flex-1 flex-col justify-center py-10 [@media(max-height:820px)]:py-3">
          <div className="w-full max-w-[440px]">
            {/* A phone (lot 6, v2/30): the promise in two lines above the form. */}
            <p className="mb-8 font-condensed text-[34px] font-extrabold leading-[1.1] text-ink-hi [text-wrap:balance] lg:hidden" data-testid="login-promise-phone">{t('authV2.promise')}</p>
            <h1 className="t-page">{t('authV2.title')}</h1>
            <p className="mt-2 text-sm text-ink">
              {step === 'set-password' ? t('cloud.login.setPasswordIntro') : mode === 'password' && step === 'email' ? t('authV2.subtitlePassword') : t('authV2.subtitleCode')}
            </p>

            {step === 'set-password' ? (
              <form className="mt-8 space-y-4" data-testid="set-password-step" onSubmit={(e) => { e.preventDefault(); if (!busy) savePassword() }}>
                <div className="space-y-2">
                  <Label htmlFor="cloud-new-password">{t('cloud.login.newPasswordLabel')}</Label>
                  <Input id="cloud-new-password" type="password" autoFocus autoComplete="new-password" maxLength={PASSWORD_MAX}
                    value={password} onChange={(e) => setPasswordValue(e.target.value)} className="h-11" />
                  <p className="text-xs font-medium text-ink-low">{t('cloud.login.passwordRules', { min: PASSWORD_MIN })}</p>
                </div>
                <Button type="submit" className="h-12 w-full lg:h-11" disabled={!isAcceptablePassword(password) || busy}>
                  {spinner}{t('cloud.login.savePassword')}
                </Button>
                <button type="button" className={textBtn} onClick={() => finish(pendingUser, 'code')}>{t('cloud.login.skipPassword')}</button>
              </form>
            ) : (
              <form className="mt-8 space-y-5 [@media(max-height:820px)]:mt-5 [@media(max-height:820px)]:space-y-4" noValidate
                onSubmit={(e) => { e.preventDefault(); if (busy) return; if (mode === 'password' && step === 'email') void signInPassword(); else if (step === 'email') void sendCode(); else void verify() }}>
                <div className="space-y-2">
                  <Label htmlFor="cloud-email">{t('authV2.emailLabel')}</Label>
                  <Input ref={emailRef} id="cloud-email" type="email" autoFocus={step === 'email' && !(mode === 'password' && email)}
                    autoComplete={mode === 'password' ? 'username' : 'email'} readOnly={step === 'code'}
                    value={email} onChange={(e) => { setEmail(e.target.value); setError(null) }} placeholder={t('authV2.emailPlaceholder')}
                    className="h-12 read-only:text-ink lg:h-11" aria-invalid={error === t('cloud.login.errors.invalidEmail') || undefined} />
                </div>

                {mode === 'password' && step === 'email' ? (
                  <div className="space-y-2">
                    <Label htmlFor="cloud-password">{t('cloud.login.passwordLabel')}</Label>
                    <Input id="cloud-password" type="password" autoFocus={!!email} autoComplete="current-password" maxLength={PASSWORD_MAX}
                      value={password} onChange={(e) => { setPasswordValue(e.target.value); setError(null) }} className="h-11" />
                  </div>
                ) : step === 'email' && showInvite ? (
                  <div className="space-y-2">
                    <Label htmlFor="cloud-invite">{t('cloud.login.inviteLabel')}</Label>
                    <Input id="cloud-invite" autoComplete="off" spellCheck={false} maxLength={20} value={invite}
                      onChange={(e) => setInvite(e.target.value.toUpperCase())} placeholder="ABCD-EFGH-JKMN" className="h-11 tabular-nums" />
                    <p className="text-xs font-medium text-ink-low">{t('cloud.login.inviteHint')}</p>
                    {/* 04/12/2026, closed beta: no invite, no account; a team code only joins a group once signed in. */}
                    <a href={accessRequestUrl(i18n.language)} target="_blank" rel="noreferrer" className={textBtn}>{t('cloud.login.requestAccess')}</a>
                  </div>
                ) : null}

                {mode === 'password' && step === 'email' ? (
                  <Button type="submit" className="h-12 w-full lg:h-11" disabled={busy}>{spinner}{t('cloud.login.signInPassword')}</Button>
                ) : step === 'email' ? (
                  <Button type="submit" className="h-12 w-full lg:h-11" disabled={busy} data-testid="send-code">{spinner}{t('authV2.sendCode')}</Button>
                ) : null}

                {mode === 'code' && (
                  <div className="space-y-2">
                    <span id="code-label" className="block text-sm font-medium text-ink">{t('authV2.codeLabel')}</span>
                    <CodeBoxes length={OTP_LENGTH} value={code} onChange={(v) => { setCode(v); setError(null) }} disabled={step !== 'code' || busy}
                      onComplete={(v) => void verify(v)} label={t('authV2.codeLabel')} />
                    <p className="text-xs font-medium text-ink-low" aria-live="polite">
                      {step === 'code' ? t('authV2.codeSent', { email }) : t('authV2.codeInactive')}
                    </p>
                  </div>
                )}

                {step === 'code' && (
                  <Button type="submit" className="h-12 w-full lg:h-11" disabled={busy} data-testid="verify-code">{spinner}{t('cloud.login.verify')}</Button>
                )}

                {error && <p role="alert" className="text-sm font-medium text-fatale">{error}</p>}

                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  {step === 'code' && (
                    <>
                      <button type="button" className={textBtn} onClick={() => { setStep('email'); setCode(''); setError(null) }}>{t('authV2.changeEmail')}</button>
                      <button type="button" className={textBtn} disabled={busy} onClick={() => void sendCode()}>{t('authV2.resend')}</button>
                    </>
                  )}
                  {step === 'email' && mode === 'code' && !showInvite && (
                    <button type="button" className={textBtn} onClick={() => setShowInvite(true)}>{t('cloud.login.haveInvite')}</button>
                  )}
                  {step === 'email' && mode === 'code' && (
                    <button type="button" className={textBtn} onClick={() => { setMode('password'); setError(null) }}>{t('authV2.usePassword')}</button>
                  )}
                  {step === 'email' && mode === 'password' && (
                    <button type="button" className={textBtn} onClick={() => { setMode('code'); setPasswordValue(''); setError(null) }}>{t('authV2.useCode')}</button>
                  )}
                </div>
              </form>
            )}

            {footer && <div className="mt-8 border-t border-rule pt-6">{footer}</div>}

            <details className="mt-8 text-xs text-ink-low [@media(max-height:820px)]:mt-4">
              <summary className="cursor-pointer font-medium text-ink hover:text-ink-hi">{t('authV2.whyTitle')}</summary>
              <p className="mt-2 leading-relaxed">{t('cloud.login.why')}</p>
            </details>
            <p className="mt-3 text-xs font-medium text-ink-low">
              {t('cloud.login.consent')}{' '}
              <button type="button" className="underline underline-offset-2 hover:text-ink-hi" onClick={() => setLegal('terms')}>{t('cloud.legal.terms')}</button>
              {' · '}
              <button type="button" className="underline underline-offset-2 hover:text-ink-hi" onClick={() => setLegal('privacy')}>{t('cloud.legal.privacy')}</button>
            </p>
          </div>
        </div>

        <RiotNoticeLine className="max-w-[440px]" />
      </main>
      <LegalDialog doc={legal} onClose={() => setLegal(null)} />
    </div>
  )
}

/**
 * The boxes of the e-mail code (`length`, from the Supabase setting): inactive until the code is sent; typing moves on,
 * a paste fills them all. 11/12/2026: a pasted code longer than `length` (up to 10 digits, if Supabase sends more than
 * the app expects) adds the boxes it needs instead of being cut, and is sent whole.
 */
function CodeBoxes({ length, value, onChange, disabled, onComplete, label }: { length: number; value: string; onChange: (v: string) => void; disabled: boolean; onComplete: (v: string) => void; label: string }) {
  const refs = useRef<Array<HTMLInputElement | null>>([])
  const boxes = Math.min(Math.max(length, value.length), OTP_MAX)
  useEffect(() => { if (!disabled) refs.current[Math.min(value.length, boxes - 1)]?.focus() }, [disabled]) // eslint-disable-line react-hooks/exhaustive-deps -- focus once the boxes turn on
  const set = (next: string, pasted = false) => {
    const v = next.replace(/\D/g, '').slice(0, pasted ? OTP_MAX : Math.max(length, boxes))
    onChange(v)
    refs.current[Math.min(v.length, Math.max(boxes, v.length) - 1)]?.focus()
    if (v.length === length || (pasted && v.length >= OTP_MIN)) onComplete(v)
  }
  return (
    <div className="flex gap-2" role="group" aria-label={label} data-testid="code-boxes">
      {Array.from({ length: boxes }, (_, i) => (
        <input key={i} ref={(el) => { refs.current[i] = el }} disabled={disabled}
          inputMode="numeric" autoComplete={i === 0 ? 'one-time-code' : 'off'} maxLength={1}
          aria-label={`${label} ${i + 1}/${boxes}`} value={value[i] ?? ''}
          onChange={(e) => {
            const d = e.target.value.replace(/\D/g, '')
            if (d.length > 1) { set(value.slice(0, i) + d, true); return }
            set((value.slice(0, i) + d + value.slice(i + 1)).slice(0, boxes))
          }}
          onPaste={(e) => { e.preventDefault(); set(e.clipboardData.getData('text'), true) }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && !value[i] && i > 0) { e.preventDefault(); onChange(value.slice(0, i - 1)); refs.current[i - 1]?.focus() }
            if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus()
            if (e.key === 'ArrowRight' && i < boxes - 1) refs.current[i + 1]?.focus()
          }}
          className="h-12 w-full min-w-0 rounded-md border border-field bg-ground text-center text-lg font-semibold tabular-nums text-ink-hi transition-colors duration-1 focus:border-brand focus:outline-none disabled:cursor-not-allowed disabled:border-rule disabled:bg-transparent" />
      ))}
    </div>
  )
}

/**
 * The promise (left half), v2/5 redone on the 30/11 positioning (DECISIONS 30/11): the whole post-game in one place, its
 * three steps (record, review and take notes, track progress) and one line for beginners. « The moments » is a feature
 * shown elsewhere, no longer the promise.
 */
function LoginPromise() {
  const { t } = useTranslation()
  const steps = ['record', 'review', 'progress'] as const
  return (
    <div className="flex max-w-[640px] flex-col">
      <p className="font-condensed text-[56px] font-extrabold leading-[1.05] text-ink-hi [text-wrap:balance] xl:text-[64px] [@media(max-height:820px)]:text-[44px]">{t('authV2.promise')}</p>
      <p className="mt-5 max-w-[520px] text-base leading-relaxed text-ink [@media(max-height:820px)]:mt-3">{t('authV2.lead')}</p>
      <ol className="mt-10 max-w-[632px] [@media(max-height:820px)]:mt-5" aria-label={t('authV2.stepsLabel')}>
        {steps.map((k, i) => (
          <li key={k} className="flex gap-5">
            <span aria-hidden className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-rule-strong text-[13px] font-semibold tabular-nums text-brand">{i + 1}</span>
            <div className={cn('min-w-0 flex-1 pb-6 [@media(max-height:820px)]:pb-3', i < steps.length - 1 && 'mb-6 border-b border-rule [@media(max-height:820px)]:mb-3')}>
              <p className="text-base font-semibold text-ink-hi">{t(`authV2.steps.${k}.title`)}</p>
              <p className="mt-1 text-sm text-ink">{t(`authV2.steps.${k}.body`)}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-[13px] text-ink-low">{t('authV2.novice')}</p>
    </div>
  )
}
