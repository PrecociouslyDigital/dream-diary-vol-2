const wait = (milliseconds: number) => new Promise<void>(resolve => setTimeout(resolve, milliseconds))
const [SOONEST, LATEST] = [1000, 15_000]

/** Retries a download until it works, waiting longer each time. It never rejects. */
export const keepTrying = async <T>(name: string, download: () => Promise<T>, pause = wait): Promise<T> => {
  for (let delay = SOONEST; ; delay = Math.min(delay * 2, LATEST)) {
    try { return await download() } catch (cause) {
      reportError(new Error(`Could not download ${name}`, { cause }))
      await pause(delay)
    }
  }
}
