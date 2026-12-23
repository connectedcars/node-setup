import fs from 'node:fs/promises'
import path from 'node:path'

import { writeFileAtomic } from './fsutils'

export type NpmRc = string[]

const MIN_RELEASE_AGE = 7
const CC_PACKAGES_EXCLUDE = '@connectedcars/*'

const MIN_RELEASE_AGE_RE = /^min-release-age\s*=\s*(.+)\s*$/
const MIN_RELEASE_AGE_EXCLUDE_RE = /^min-release-age-exclude\[\]\s*=\s*(.+?)\s*$/
const ENGINE_STRICT_RE = /^engine-strict\s*=\s*(.+)\s*$/

export async function readNpmRc(path: string): Promise<NpmRc | null> {
  try {
    return (await fs.readFile(path, 'utf8')).split('\n')
  } catch {
    return null
  }
}

async function createNpmRc(templatePath: string, targetPath: string): Promise<void> {
  await fs.copyFile(`${templatePath}/.npmrc`, targetPath)
}

async function updateNpmRc(targetPath: string, npmrc: NpmRc): Promise<void> {
  let hasMinReleaseAge = false
  let hasMinReleaseAgeExclude = false
  let hasEngineStrict = false
  const mergedLines: string[] = []

  for (const line of npmrc) {
    const minReleaseAge = MIN_RELEASE_AGE_RE.exec(line)?.[1]

    if (minReleaseAge !== undefined) {
      // Keep only the first occurrence and enforce the minimum
      if (!hasMinReleaseAge) {
        const days = parseInt(minReleaseAge.trim(), 10)

        hasMinReleaseAge = true
        mergedLines.push(
          isNaN(days) || days < MIN_RELEASE_AGE ? `min-release-age=${MIN_RELEASE_AGE}` : `min-release-age=${days}`
        )
      }

      continue
    }

    if (MIN_RELEASE_AGE_EXCLUDE_RE.exec(line)?.[1] === CC_PACKAGES_EXCLUDE) {
      hasMinReleaseAgeExclude = true
    }

    const engineStrict = ENGINE_STRICT_RE.exec(line)?.[1]

    if (engineStrict !== undefined) {
      // Drop any value other than true, keep the first true
      if (engineStrict !== 'true' || hasEngineStrict) {
        continue
      }

      hasEngineStrict = true
    }

    mergedLines.push(line)
  }

  // Remove trailing blank lines so appended settings don't follow an empty line
  while (mergedLines.length > 0 && mergedLines.at(-1)!.trim() === '') {
    mergedLines.pop()
  }

  if (!hasMinReleaseAge) {
    mergedLines.push(`min-release-age=${MIN_RELEASE_AGE}`)
  }

  if (!hasMinReleaseAgeExclude) {
    mergedLines.push(`min-release-age-exclude[]=${CC_PACKAGES_EXCLUDE}`)
  }

  if (!hasEngineStrict) {
    mergedLines.push('engine-strict=true')
  }

  await writeFileAtomic(targetPath, `${mergedLines.join('\n')}`)
}

export async function createOrUpdateNpmRc(templatePath: string, targetPath: string): Promise<void> {
  const targetNpmRc = path.join(targetPath, '.npmrc')
  const npmrc = await readNpmRc(targetNpmRc)

  if (!npmrc) {
    await createNpmRc(templatePath, targetNpmRc)
  } else {
    await updateNpmRc(targetNpmRc, npmrc)
  }
}
