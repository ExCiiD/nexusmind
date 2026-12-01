/**
 * Worker thread of the minimap reader (02/12): runs one read (minimapRead.ts) off the main thread, so the app stays
 * responsive. Receives { kind: 'read' } then optionally { kind: 'stop' }; answers { kind: 'pid' } for every ffmpeg it
 * starts or ends (the main process tracks them and can kill them itself), then { kind: 'done' }. No file is written here.
 * Cyber S1 (02/12): a stop kills the running ffmpeg at once, without waiting for the next frame.
 */
import { parentPort } from 'node:worker_threads'
import { readMinimap, type MinimapReadInput } from './minimapRead'
import { blockProcesses, killAllProcesses, setProcessHooks } from './ffmpegFrames'

let stop = false
setProcessHooks({
  onSpawn: (pid) => parentPort?.postMessage({ kind: 'pid', pid, alive: true }),
  onExit: (pid) => parentPort?.postMessage({ kind: 'pid', pid, alive: false }),
})
parentPort?.on('message', async (msg: { kind: 'read'; input: Omit<MinimapReadInput, 'iconOf' | 'shouldStop'> & { icons: Record<string, string> } } | { kind: 'stop' }) => {
  if (msg.kind === 'stop') { stop = true; blockProcesses(true); killAllProcesses(); return }
  const { icons, ...input } = msg.input
  try {
    const res = await readMinimap({ ...input, iconOf: async (name) => icons[name] ?? null, shouldStop: () => stop })
    parentPort?.postMessage({ kind: 'done', ok: true, res })
  } catch (err) {
    parentPort?.postMessage({ kind: 'done', ok: false, error: (err as Error)?.message ?? String(err) })
  }
})
