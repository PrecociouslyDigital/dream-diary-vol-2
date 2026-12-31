/** Some sites that embed the game don't let it save. It then forgets everything between visits. */
const quietly = <T>(attempt: () => T): T | undefined => { try { return attempt() } catch { return undefined } }

export const load = (key: string): unknown => quietly(() => JSON.parse(localStorage.getItem(`dream-diary ${key}`) ?? 'null') as unknown)
export const save = (key: string, value: unknown) => { quietly(() => localStorage.setItem(`dream-diary ${key}`, JSON.stringify(value))) }
