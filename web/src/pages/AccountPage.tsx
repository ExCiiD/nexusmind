import { useEffect, useState } from 'react'
import { StaffXpLevelCard } from '@/components/xp/StaffXp'
import { useTranslation } from 'react-i18next'
import { Bell, Bug, FileText, Lightbulb, LogOut, MessageCircle, ShieldCheck, UserCircle } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { LegalDialog } from '@/components/Cloud/LegalDialog'
import { PasswordSettings } from '@/components/Cloud/PasswordSettings'
import { SignOutEverywhereButton } from '@/components/Cloud/SignOutEverywhereButton'
import { OwnerHandoverNotice } from '@/components/Cloud/OwnerHandoverNotice'
import { FeedbackDialog } from '@/components/Feedback/FeedbackDialog'
import type { FeedbackKind } from '@/lib/feedback'
import { AccessInvitesCard } from '@/components/Cloud/AccessInvitesCard'
import { SectionTabs, useTabParam, type SectionTab } from '@/components/team/TeamSection'
import { DiscordLinkCard } from '../components/DiscordLinkCard'
import { DownloadButton } from '../DownloadButton'
import { WellbeingPrivacyCard } from '@/components/Wellbeing/WellbeingPrivacyCard'
import { NotificationPrefsCard } from '@/components/Notifications/NotificationPrefsCard'
import { RiotLegalNotice } from '@/components/legal/RiotLegalNotice'
import { MyStaffLinkedAccounts } from '@/components/team/StaffLinkedAccounts'

type TabId = 'account' | 'notifications' | 'privacy' | 'discord'
const TAB_IDS: readonly TabId[] = ['account', 'notifications', 'privacy', 'discord']

export function AccountPage() {
  const { t, i18n } = useTranslation()
  const [email, setEmail] = useState<string | null>(null)
  const [legal, setLegal] = useState<'privacy' | 'terms' | null>(null)
  const [feedback, setFeedback] = useState<FeedbackKind | null>(null)
  // 07/12 (audit v2): the page was 2 to 3 screens tall; its parts are tabs (kept in ?tab=), each scrolling in its panel.
  const [tab, setTab] = useTabParam(TAB_IDS, 'account')
  const tabs: SectionTab<TabId>[] = [
    { id: 'account', label: t('web.account.tabs.account'), icon: UserCircle },
    { id: 'notifications', label: t('web.account.tabs.notifications'), icon: Bell },
    { id: 'privacy', label: t('web.account.tabs.privacy'), icon: ShieldCheck },
    { id: 'discord', label: t('web.account.tabs.discord'), icon: MessageCircle },
  ]

  useEffect(() => { window.api.cloudStatus().then((s) => setEmail(s.user?.email ?? null)) }, [])

  return (
    <div className="space-y-4 animate-fade-in md:flex md:h-full md:flex-col md:gap-4 md:space-y-0">
      <h1 className="font-display text-2xl font-bold text-hextech-gold-bright">{t('web.nav.account')}</h1>
      <SectionTabs tabs={tabs} active={tab} onChange={setTab} />
      <div className="space-y-4 md:relative md:min-h-0 md:flex-1 md:overflow-y-auto" data-testid="account-panel">
        {tab === 'account' && (<>
          {/* 06/12: the level (game XP from the desktop + staff XP from the server), as on the desktop. */}
          <StaffXpLevelCard />
          <Card>
            <CardHeader><CardTitle className="text-base">{t('cloud.title')}</CardTitle></CardHeader>
            <CardContent className="space-y-4 text-sm">
              <p>{t('cloud.account.signedInAs')} <strong className="text-hextech-text-bright">{email}</strong></p>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" className="gap-2" onClick={() => window.api.cloudSignOut()}>
                  <LogOut className="h-4 w-4" aria-hidden />{t('cloud.account.signOut')}
                </Button>
                <SignOutEverywhereButton size="default" />
                <Button variant="outline" className="gap-2" onClick={() => i18n.changeLanguage(i18n.language.startsWith('fr') ? 'en' : 'fr')}>
                  {i18n.language.startsWith('fr') ? 'English' : 'Français'}
                </Button>
              </div>
              <PasswordSettings />
              <p className="text-xs text-hextech-text-dim">{t('web.account.deleteHint')}</p>
              <OwnerHandoverNotice />
            </CardContent>
          </Card>
          {/* 12/12: the accounts the staff linked to me (« Ce n'est pas mon compte »); nothing without one. */}
          <div className="space-y-2"><MyStaffLinkedAccounts title /></div>
          <AccessInvitesCard webUrl={window.location.origin} />
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-6 text-sm">
              <span>{t('web.account.desktop')}</span>
              <DownloadButton />
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">{t('feedback.title')}</CardTitle></CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Button variant="outline" className="gap-2" onClick={() => setFeedback('bug')}><Bug className="h-4 w-4" />{t('feedback.kinds.bug')}</Button>
              <Button variant="outline" className="gap-2" onClick={() => setFeedback('feature')}><Lightbulb className="h-4 w-4" />{t('feedback.kinds.feature')}</Button>
            </CardContent>
          </Card>
        </>)}
        {/* 07/12: the notification preferences left Management › Groupes for the account settings. */}
        {tab === 'notifications' && <NotificationPrefsCard />}
        {tab === 'privacy' && (<>
          <WellbeingPrivacyCard />
          <div className="flex gap-4 text-xs text-hextech-text-dim">
            <button className="flex items-center gap-1 hover:text-hextech-text" onClick={() => setLegal('privacy')}><FileText className="h-3.5 w-3.5" />{t('cloud.legal.privacy')}</button>
            <button className="flex items-center gap-1 hover:text-hextech-text" onClick={() => setLegal('terms')}><FileText className="h-3.5 w-3.5" />{t('cloud.legal.terms')}</button>
          </div>
          {/* R7: Riot's legal notice (the web's Help / About place). */}
          <RiotLegalNotice withTitle />
        </>)}
        {tab === 'discord' && <DiscordLinkCard />}
      </div>
      <LegalDialog doc={legal} onClose={() => setLegal(null)} />
      <FeedbackDialog open={feedback !== null} onOpenChange={(o) => !o && setFeedback(null)} initialKind={feedback ?? 'bug'} />
    </div>
  )
}
