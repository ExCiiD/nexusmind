import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  HelpCircle,
  LayoutDashboard,
  Swords,
  Film,
  FileSearch,
  ClipboardList,
  BarChart3,
  TrendingUp,
  Settings,
  Lightbulb,
  Sparkles,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { RiotLegalNotice } from '@/components/legal/RiotLegalNotice'
import { cn } from '@/lib/utils'

interface FeatureSectionProps {
  icon: LucideIcon
  title: string
  body: string
  why: string
}

function FeatureSection({ icon: Icon, title, body, why }: FeatureSectionProps) {
  return (
    <Card className="transition-colors hover:border-hextech-gold/30">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-3 text-base">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-hextech-elevated border border-hextech-border-dim">
            <Icon className="h-4 w-4 text-hextech-gold" />
          </div>
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-hextech-text leading-relaxed">{body}</p>
        <div className="flex items-start gap-2 rounded-md bg-hextech-elevated/50 border border-hextech-border-dim p-3">
          <Sparkles className="h-3.5 w-3.5 mt-0.5 shrink-0 text-hextech-gold" />
          <p className="text-xs text-hextech-text-dim leading-relaxed">{why}</p>
        </div>
      </CardContent>
    </Card>
  )
}

const FEATURE_KEYS: Array<{ key: string; icon: LucideIcon }> = [
  { key: 'dashboard', icon: LayoutDashboard },
  { key: 'session', icon: Swords },
  { key: 'record', icon: Film },
  { key: 'review', icon: FileSearch },
  { key: 'history', icon: ClipboardList },
  { key: 'stats', icon: BarChart3 },
  { key: 'analytics', icon: TrendingUp },
  { key: 'settings', icon: Settings },
]

type HelpTab = 'what-is' | 'workflow' | 'features' | 'tips'

export function HelpPage() {
  const { t } = useTranslation()
  // 03/12 (the page never scrolls): the table of contents became tabs; a long tab scrolls in its panel.
  const [tab, setTab] = useState<HelpTab>('what-is')

  const tocItems: Array<{ id: HelpTab; label: string }> = [
    { id: 'what-is', label: t('help.whatIs.title') },
    { id: 'workflow', label: t('help.workflow.title') },
    { id: 'features', label: t('help.featuresTitle') },
    { id: 'tips', label: t('help.tips.title') },
  ]

  const workflowSteps = t('help.workflow.steps', { returnObjects: true }) as string[]
  const tipItems = t('help.tips.items', { returnObjects: true }) as string[]

  return (
    // Layout audit 02/12: the header on one line, the feature cards in balanced columns (no hole under the short ones).
    // 03/12: the page never scrolls — one tab per part, the panel scrolls inside.
    <div className="flex h-full min-h-0 flex-col gap-3 animate-fade-in">
      <div className="flex min-h-10 items-baseline gap-3">
        <h1 className="font-display flex shrink-0 items-center gap-3 text-2xl font-bold text-hextech-gold-bright">
          <HelpCircle className="h-6 w-6" />
          {t('help.title')}
        </h1>
        <p className="truncate text-sm text-hextech-text">{t('help.subtitle')}</p>
      </div>

      <div role="tablist" aria-label={t('help.toc')} className="flex shrink-0 flex-wrap gap-1 border-b border-rule">
            {tocItems.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                id={`help-tab-${item.id}`}
                aria-selected={tab === item.id}
                aria-controls="help-tabpanel"
                onClick={() => setTab(item.id)}
                className={cn('-mb-px flex h-9 items-center border-b-2 px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
                  tab === item.id ? 'border-brand text-ink-hi' : 'border-transparent text-ink-low hover:text-ink-hi')}
              >
                {item.label}
              </button>
            ))}
      </div>

      {/* relative: absolute descendants stay inside this scroll, not the page's. */}
      <div id="help-tabpanel" role="tabpanel" aria-labelledby={`help-tab-${tab}`} className="relative min-h-0 flex-1 space-y-3 overflow-y-auto">
      {/* What is Ascend */}
      {tab === 'what-is' && (
      <section>
        <Card className="border-hextech-gold/20 bg-gradient-to-br from-hextech-dark to-hextech-elevated/30">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Sparkles className="h-5 w-5 text-hextech-gold" />
              {t('help.whatIs.title')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-hextech-text leading-relaxed">{t('help.whatIs.body')}</p>
            <div className="rounded-md bg-hextech-elevated/50 border border-hextech-border-dim p-3">
              <p className="text-xs text-hextech-gold leading-relaxed italic">{t('help.whatIs.why')}</p>
            </div>
          </CardContent>
        </Card>
      </section>
      )}

      {/* How it works - Workflow */}
      {tab === 'workflow' && (
      <section>
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">{t('help.workflow.title')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-hextech-text">{t('help.workflow.body')}</p>
            <ol className="space-y-2 pl-1">
              {workflowSteps.map((step, index) => (
                <li key={index} className="flex items-start gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-hextech-elevated border border-hextech-gold/30 text-xs font-bold text-hextech-gold">
                    {index + 1}
                  </span>
                  <span className="text-sm text-hextech-text leading-relaxed pt-0.5">{step}</span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </section>
      )}

      {/* Tips */}
      {tab === 'tips' && (
      <section>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Lightbulb className="h-5 w-5 text-hextech-gold" />
              {t('help.tips.title')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2">
              {tipItems.map((tip, index) => (
                <li key={index} className="flex items-start gap-3 rounded-md p-2 transition-colors hover:bg-hextech-elevated/30">
                  <Lightbulb className="h-3.5 w-3.5 mt-0.5 shrink-0 text-hextech-gold/60" />
                  <span className="text-sm text-hextech-text leading-relaxed">{tip}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </section>
      )}

      {/* Feature-by-feature guide */}
      {tab === 'features' && (
      <section>
        <div className="gap-3 lg:columns-2 2xl:columns-3 [&>*]:mb-3 [&>*]:break-inside-avoid">
          {FEATURE_KEYS.map(({ key, icon }) => (
            <FeatureSection
              key={key}
              icon={icon}
              title={t(`help.features.${key}.title`)}
              body={t(`help.features.${key}.body`)}
              why={t(`help.features.${key}.why`)}
            />
          ))}
        </div>
      </section>
      )}

      {/* R7: Riot's legal notice (with « what is Ascend »). */}
      {tab === 'what-is' && <RiotLegalNotice withTitle className="rounded-lg border border-hextech-border-dim p-4" />}
      </div>
    </div>
  )
}
