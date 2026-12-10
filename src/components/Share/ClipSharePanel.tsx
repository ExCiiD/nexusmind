import i18n from '@/i18n/config'
import { useTranslation } from 'react-i18next'
import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Send,
  Upload,
  Loader2,
  Check,
  Copy,
  ExternalLink,
  AlertCircle,
  Clock,
} from 'lucide-react'
import { formatFileSize } from '@/lib/mediaCore'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

/** Radix Select has no empty value: « none » (a temporary link with no Discord notice) gets its own. */
const NO_WEBHOOK = '__none__'

interface Webhook {
  id: string
  name: string
  url: string
}

interface ClipSharePanelProps {
  filePath: string
  fileSize: number
  title?: string
  /** Called after a successful temp upload or direct Discord send */
  onShared?: (url?: string) => void
}

type ShareStrategy = 'discord_direct' | 'temp_upload'
type UploadState = 'idle' | 'uploading' | 'done' | 'error'

const MAX_DISCORD_BYTES = 8 * 1024 * 1024 // 8 MB

export function ClipSharePanel({ filePath, fileSize, title, onShared }: ClipSharePanelProps) {
  const { t } = useTranslation()
  const strategy: ShareStrategy = fileSize <= MAX_DISCORD_BYTES ? 'discord_direct' : 'temp_upload'

  const [webhooks, setWebhooks] = useState<Webhook[]>([])
  const [selectedWebhook, setSelectedWebhook] = useState<string>('')
  const [expiryHours, setExpiryHours] = useState<1 | 12 | 24 | 72>(24)
  const [caption, setCaption] = useState(title ?? '')
  const [uploadState, setUploadState] = useState<UploadState>('idle')
  const [tempUrl, setTempUrl] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    window.api.listWebhooks().then((hooks: Webhook[]) => {
      setWebhooks(hooks)
      if (hooks.length > 0) setSelectedWebhook(hooks[0].url)
    }).catch(() => {})
  }, [])

  const handleShare = async () => {
    setUploadState('uploading')
    setErrorMsg(null)
    try {
      if (strategy === 'discord_direct') {
        if (!selectedWebhook) throw new Error('No webhook selected')
        await window.api.sendFileToDiscord(filePath, selectedWebhook, caption || undefined)
        setUploadState('done')
        onShared?.()
      } else {
        // Upload to temp host first, then optionally send link to Discord
        const result = await window.api.uploadToTemp(filePath, expiryHours)
        setTempUrl(result.url)
        setUploadState('done')

        // Send link to Discord if a webhook is selected
        if (selectedWebhook) {
          const embedContent = [
            caption ? `**${caption}**` : '',
            t('share.embedVideo', { url: result.url }),
            t('share.expiresIn', { h: expiryHours }),
          ].filter(Boolean).join('\n')

          await window.api.sendToDiscord(
            [{
              description: embedContent,
              color: 0xC89B3C,
              footer: { text: 'Ascend Clip' },
              timestamp: new Date().toISOString(),
            }],
            selectedWebhook,
          )
        }
        onShared?.(result.url)
      }
    } catch (err: any) {
      setErrorMsg(translateError(err?.message ?? String(err)))
      setUploadState('error')
    }
  }

  const handleCopy = () => {
    if (tempUrl) {
      navigator.clipboard.writeText(tempUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  return (
    <div className="space-y-3">
      {/* Strategy badge + file size */}
      <div className="flex items-center gap-2">
        <Badge
          variant="outline"
          className={strategy === 'discord_direct'
            ? 'text-hextech-teal border-hextech-teal/30 text-[10px]'
            : 'text-orange-400 border-orange-400/30 text-[10px]'}
        >
          {strategy === 'discord_direct' ? t('share.strategyDirect') : t('share.strategyTemp')}
        </Badge>
        {/* Audit v2 (07/12): an unknown size (0) is not « 0 KB ». */}
        {fileSize > 0 && <span className="text-[10px] text-hextech-text-dim">{formatFileSize(fileSize)}</span>}
      </div>

      {/* Caption */}
      <label className="block space-y-1">
        <span className="text-[10px] text-hextech-text-dim">{t('share.caption')}</span>
        <input
          type="text"
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder={t('share.captionPlaceholder')}
          maxLength={200}
          className="w-full rounded border border-hextech-border-dim bg-hextech-elevated px-2 py-1.5 text-xs text-hextech-text"
        />
      </label>

      {/* Expiry selector (temp upload only) */}
      {strategy === 'temp_upload' && (
        <div className="space-y-1">
          <p className="text-[10px] text-hextech-text-dim">{t('share.linkExpiry')}</p>
          <div className="flex gap-1.5">
            {([1, 12, 24, 72] as const).map((h) => (
              <button
                key={h}
                onClick={() => setExpiryHours(h)}
                className={`flex-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
                  expiryHours === h
                    ? 'border-hextech-gold bg-hextech-gold/10 text-hextech-gold-bright'
                    : 'border-hextech-border-dim text-hextech-text-dim hover:border-hextech-gold/40'
                }`}
              >
                {h}h
              </button>
            ))}
          </div>
          {/* CyberSecurity audit 21/11: who can read a temporary link. */}
          <p className="text-[10px] text-hextech-gold" data-testid="temp-link-warning">{t('share.tempLinkWarning')}</p>
        </div>
      )}

      {/* Webhook selector */}
      {webhooks.length > 0 ? (
        <div className="space-y-1">
          <p className="text-[10px] text-hextech-text-dim">
            {strategy === 'discord_direct' ? t('share.sendToWebhook') : t('share.alsoNotify')}
          </p>
          <Select value={selectedWebhook || NO_WEBHOOK} onValueChange={(v) => setSelectedWebhook(v === NO_WEBHOOK ? '' : v)}>
            <SelectTrigger className="h-8 text-xs" aria-label={strategy === 'discord_direct' ? t('share.sendToWebhook') : t('share.alsoNotify')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {strategy === 'temp_upload' && <SelectItem value={NO_WEBHOOK}>{t('share.none')}</SelectItem>}
              {webhooks.map((w) => (
                <SelectItem key={w.id} value={w.url}>{w.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : strategy === 'discord_direct' ? (
        <p className="text-[10px] text-orange-400/80">
          {t('share.noWebhooks')}
        </p>
      ) : null}

      {/* Error */}
      {uploadState === 'error' && errorMsg && (
        <div className="flex items-center gap-2 rounded-md bg-red-500/10 border border-red-500/30 px-2.5 py-2 text-xs text-red-400">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          {errorMsg}
        </div>
      )}

      {/* Success: temp link */}
      {uploadState === 'done' && tempUrl && (
        <div className="rounded-md border border-hextech-teal/30 bg-hextech-teal/5 px-2.5 py-2 space-y-1.5">
          <div className="flex items-center gap-2">
            <Clock className="h-3 w-3 text-hextech-teal shrink-0" />
            <p className="text-[10px] text-hextech-text-dim">{t('share.expiresIn', { h: expiryHours })}</p>
          </div>
          <p className="text-xs text-hextech-teal truncate font-mono">{tempUrl}</p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="flex-1 h-7 text-xs gap-1" onClick={handleCopy}>
              {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              {copied ? t('share.copied') : t('share.copyLink')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              aria-label={t('common.open')}
              className="h-7 text-xs gap-1"
              onClick={() => window.open(tempUrl, '_blank')}
            >
              <ExternalLink className="h-3 w-3" />
            </Button>
          </div>
        </div>
      )}

      {/* Success: direct upload */}
      {uploadState === 'done' && !tempUrl && (
        <div className="flex items-center gap-2 rounded-md bg-green-500/10 border border-green-500/30 px-2.5 py-2 text-xs text-green-400">
          <Check className="h-3.5 w-3.5 shrink-0" />
          {t('share.sentDiscord')}
        </div>
      )}

      {/* Action button */}
      {uploadState !== 'done' && (
        <Button
          className="w-full gap-2"
          size="sm"
          disabled={
            uploadState === 'uploading' ||
            (strategy === 'discord_direct' && !selectedWebhook)
          }
          onClick={handleShare}
        >
          {uploadState === 'uploading' ? (
            <><Loader2 className="h-4 w-4 animate-spin" />{t('share.uploading')}</>
          ) : strategy === 'discord_direct' ? (
            <><Send className="h-4 w-4" />{t('share.sendDiscord')}</>
          ) : (
            <><Upload className="h-4 w-4" />{t('share.uploadShare')}</>
          )}
        </Button>
      )}

      {/* Retry */}
      {uploadState === 'error' && (
        <Button variant="ghost" size="sm" className="w-full text-xs" onClick={() => setUploadState('idle')}>
          {t('share.retry')}
        </Button>
      )}
    </div>
  )
}

function translateError(msg: string): string {
  if (msg.includes('FILE_TOO_LARGE')) return i18n.t('share.err.tooLarge')
  if (msg.includes('FILE_NOT_FOUND')) return i18n.t('share.err.notFound')
  if (msg.includes('INVALID_WEBHOOK_URL')) return i18n.t('share.err.invalidWebhook')
  if (msg.includes('No webhook selected')) return i18n.t('share.err.noWebhook')
  if (msg.includes('Litterbox')) return i18n.t('share.err.tempFailed')
  return msg.length > 120 ? `${msg.slice(0, 120)}…` : msg
}
