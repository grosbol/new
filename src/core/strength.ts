import type { ZxcvbnFactory } from '@zxcvbn-ts/core'

let instance: Promise<ZxcvbnFactory> | undefined

/** Ordbøgerne fylder en del, så de hentes først når der er brug for dem. */
function load() {
  return (instance ??= Promise.all([
    import('@zxcvbn-ts/core'),
    import('@zxcvbn-ts/language-common'),
    import('@zxcvbn-ts/language-en'),
  ]).then(
    ([core, common, en]) =>
      new core.ZxcvbnFactory({
        graphs: common.adjacencyGraphs,
        dictionary: { ...common.dictionary, ...en.dictionary },
      }),
  ))
}

export type Score = 0 | 1 | 2 | 3 | 4

export async function strength(password: string, hints: string[] = []): Promise<Score> {
  if (!password) return 0
  const z = await load()
  // zxcvbn er kvadratisk i længden, og alt over 100 tegn er alligevel stærkt nok
  return z.check(password.slice(0, 100), hints.filter(Boolean)).score as Score
}

/**
 * NIST SP 800-63B-4: mindst 15 tegn når adgangskoden er eneste faktor, 8 når der er en faktor mere
 * (her en nøglefil). Ingen krav til tegntyper.
 */
export const minMasterLength = (hasKeyFile: boolean) => (hasKeyFile ? 8 : 15)
