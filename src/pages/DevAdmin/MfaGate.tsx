import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { KeyRound, Loader2, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { GamePanel } from '@/components/ui/game-controls'

/**
 * 11/12/2026 (Cyber DA2): the DevAdmin view needs a second factor. Without a TOTP factor yet: scan the QR code with an
 * authenticator app (or type the secret), then enter its 6-digit code. With one: enter the code. The session then reads
 * aal2 and the server opens the groups.
 */
export function MfaGate({ onPassed }: { onPassed: () => void }) {
  const { t } = useTranslation()
  const [factorId, setFactorId] = useState<string | null>(null)
  const [enrol, setEnrol] = useState<{ qr: string; secret: string } | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    void (async () => {
      const st = await window.api.devAdminMfaStatus?.().catch(() => null)
      setFactorId(st?.factorId ?? null)
      setLoaded(true)
    })()
  }, [])

  const start = async () => {
    setBusy(true); setError(null)
    try {
      const e = await window.api.devAdminMfaEnroll?.()
      if (e) { setFactorId(e.factorId); setEnrol({ qr: e.qr, secret: e.secret }) }
    } catch {
      setError(t('devAdmin.mfa.enrollFailed'))
    } finally { setBusy(false) }
  }
  const verify = async () => {
    if (!factorId || !/^\d{6}$/.test(code)) { setError(t('devAdmin.mfa.badCode')); return }
    setBusy(true); setError(null)
    try {
      await window.api.devAdminMfaVerify?.(factorId, code)
      onPassed()
    } catch (err) {
      setError(t(/MFA_INVALID/.test((err as Error)?.message ?? '') ? 'devAdmin.mfa.badCode' : 'devAdmin.mfa.unavailable'))
    } finally { setBusy(false) }
  }

  const needsEnrol = loaded && !factorId
  return (
    <div className="flex h-full min-h-0 items-start justify-center pt-10" data-testid="devadmin-mfa">
      <GamePanel title={t('devAdmin.mfa.title')} icon={<ShieldCheck className="h-4 w-4" />} className="w-full max-w-xl space-y-3">
        <p className="text-sm text-ink">{t('devAdmin.mfa.why')}</p>
        {!loaded ? <Loader2 className="h-5 w-5 animate-spin text-ink-low" aria-hidden /> : needsEnrol && !enrol ? (
          <>
            <p className="text-sm text-ink-low">{t('devAdmin.mfa.none')}</p>
            <Button className="gap-1.5" disabled={busy} onClick={() => { void start() }}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <KeyRound className="h-4 w-4" aria-hidden />}{t('devAdmin.mfa.enrol')}
            </Button>
          </>
        ) : (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void verify() }}>
            {enrol && (
              <div className="flex flex-wrap items-start gap-4 rounded-lg border border-rule bg-ground/40 p-3">
                <img src={enrol.qr} alt={t('devAdmin.mfa.qrAlt')} className="h-40 w-40 rounded bg-white p-2" />
                <div className="min-w-0 flex-1 space-y-1.5 text-sm text-ink">
                  <p>{t('devAdmin.mfa.scan')}</p>
                  <p className="text-xs text-ink-low">{t('devAdmin.mfa.secret')}</p>
                  <code className="block break-all rounded border border-rule px-2 py-1 font-mono text-xs text-ink-hi" data-testid="devadmin-mfa-secret">{enrol.secret}</code>
                </div>
              </div>
            )}
            <label htmlFor="devadmin-mfa-code" className="block text-sm font-medium text-ink">{t('devAdmin.mfa.codeLabel')}</label>
            <div className="flex gap-2">
              <Input id="devadmin-mfa-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
                onChange={(e) => { setCode(e.target.value.replace(/\D/g, '')); setError(null) }} className="max-w-[10rem] text-center font-mono tracking-[0.3em]" />
              <Button type="submit" disabled={busy || code.length !== 6} className="gap-1.5">
                {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{t('devAdmin.mfa.verify')}
              </Button>
            </div>
            {error && <p role="alert" className="text-sm text-grave">{error}</p>}
          </form>
        )}
      </GamePanel>
    </div>
  )
}
