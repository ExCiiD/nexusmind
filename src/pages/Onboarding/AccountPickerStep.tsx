import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { useUserStore } from '@/store/useUserStore'
import { useToast } from '@/hooks/useToast'
import { SavedAccount } from '@/lib/ipc'
import { Loader2 } from 'lucide-react'
import { regionShortLabels } from '@/lib/regions'

interface AccountPickerStepProps {
  accounts: SavedAccount[]
  onNewAccount: () => void
}

export function AccountPickerStep({ accounts, onNewAccount }: AccountPickerStepProps) {
  const setUser = useUserStore((s) => s.setUser)
  const { t } = useTranslation()
  const { toast } = useToast()
  const [loadingId, setLoadingId] = useState<string | null>(null)

  const handleReactivate = async (account: SavedAccount) => {
    setLoadingId(account.id)
    try {
      const user = await window.api.reactivateAccount(account.id)
      setUser(user)
      toast({ title: t('onboarding.accountPicker.welcomeToast', { name: user.displayName || user.summonerName }), variant: 'gold' })
    } catch (err: any) {
      toast({ title: t('onboarding.accountPicker.reconnectFailed'), description: err.message, variant: 'destructive' })
    } finally {
      setLoadingId(null)
    }
  }

  // Refonte v2 lot 3: a title, the accounts as rows (no card), « Ajouter un compte » as the secondary button.
  return (
    <div data-testid="account-picker">
      <h1 className="t-page">{t('onboarding.accountPicker.title')}</h1>
      <p className="mt-2 text-sm leading-relaxed text-ink">{t('onboarding.accountPicker.desc')}</p>
      <ul className="mt-8 divide-y divide-rule border-y border-rule">
        {accounts.map((account) => {
          const isLoading = loadingId === account.id
          const iconUrl = `https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/profile-icons/${account.profileIconId}.jpg`
          const region = regionShortLabels[account.region] ?? account.region
          const sessionCount = account._count.sessions
          return (
            <li key={account.id} className="flex items-center gap-4 py-3">
              <img src={iconUrl} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover"
                onError={(e) => { (e.target as HTMLImageElement).src = 'https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/profile-icons/29.jpg' }} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-base font-semibold text-ink-hi">{account.displayName || account.summonerName}</p>
                <p className="truncate text-[13px] font-medium text-ink">
                  {account.summonerName}<span className="text-ink-low">#{account.tagLine}</span> · {region} · {t('onboarding.accountPicker.sessions', { count: sessionCount })}
                  {account.mainRole ? ` · ${account.mainRole}` : ''}
                </p>
              </div>
              <Button onClick={() => handleReactivate(account)} disabled={isLoading || loadingId !== null} className="shrink-0">
                {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                {isLoading ? t('onboarding.accountPicker.connecting') : t('onboarding.accountPicker.reconnect')}
              </Button>
            </li>
          )
        })}
      </ul>
      <Button variant="secondary" className="mt-6 h-11" onClick={onNewAccount}>{t('onboarding.accountPicker.addNew')}</Button>
    </div>
  )
}
