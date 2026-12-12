/** Export des stats: the desktop's save dialogs (electron/main/ipc/statsExport.ipc.ts). Absent on the web, which downloads and prints. */
export interface StatsExportApi {
  statsExportSave?: (ext: 'csv' | 'json' | 'svg' | 'png', base: string, content: string) => Promise<'ok' | 'canceled' | 'invalid'>
  statsExportSavePdf?: (base: string, html: string, lang: 'fr' | 'en') => Promise<'ok' | 'canceled'>
}
