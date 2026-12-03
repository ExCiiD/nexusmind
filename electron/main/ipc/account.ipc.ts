import { ipcMain } from 'electron'
import { getPrisma } from '../database'
import { getAccountByRiotId, getSummonerByPuuid } from '../riotClient'
import { syncLinkedAccountsNow } from '../cloud/linkedAccounts'

export function registerAccountHandlers() {
  ipcMain.handle('account:list', async () => {
    const prisma = getPrisma()
    const user = await prisma.user.findFirst({ where: { isActive: true } })
    if (!user) return []
    return prisma.account.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'asc' },
    })
  })

  ipcMain.handle('account:add', async (_event, gameName: string, tagLine: string, region: string) => {
    const prisma = getPrisma()
    const user = await prisma.user.findFirst({ where: { isActive: true } })
    if (!user) throw new Error('No user found')

    // Prevent adding the main account as a secondary
    if (user.puuid === undefined) throw new Error('Main user not configured')

    const riotAccount = await getAccountByRiotId(gameName, tagLine, region)

    if (riotAccount.puuid === user.puuid) {
      throw new Error('This account is already your main account')
    }

    const existing = await prisma.account.findUnique({ where: { puuid: riotAccount.puuid } })
    if (existing) throw new Error('This account is already linked')

    let profileIconId = 0
    try {
      const summoner = await getSummonerByPuuid(riotAccount.puuid, region)
      profileIconId = summoner.profileIconId
    } catch { /* non-fatal */ }

    const created = await prisma.account.create({
      data: {
        userId: user.id,
        puuid: riotAccount.puuid,
        gameName: riotAccount.gameName,
        tagLine: riotAccount.tagLine,
        region,
        profileIconId,
      },
    })
    // 02/12: published to the player's groups (one member = one player everywhere); best effort, in the background.
    void syncLinkedAccountsNow()
    return created
  })

  ipcMain.handle('account:remove', async (_event, accountId: string) => {
    const prisma = getPrisma()
    await prisma.account.delete({ where: { id: accountId } })
    void syncLinkedAccountsNow()
    return { success: true }
  })
}

