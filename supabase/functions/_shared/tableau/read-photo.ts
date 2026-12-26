import { visionSize } from './image.ts'
import { buildReadRequest } from './prompt.ts'
import type { KnownCardName, ModelPhoto, ReaderEffort } from './prompt.ts'
import { reconcileReadings } from './reconcile.ts'
import type { PhotoReading } from './types.ts'
import { validateReading } from './validate.ts'

export const DEFAULT_MODEL = 'claude-opus-5-6'
export const DEFAULT_EFFORT: ReaderEffort = 'medium'
/** Two looks per photo: see docs/photo-scoring.md for what that costs. */
export const DEFAULT_PASSES = 2

export type ReaderSettings = {
  model: string
  /** Model for the second look; the same one when null. */
  secondModel: string | null
  effort: ReaderEffort
  passes: 1 | 2
}

export type ModelRequest = ReturnType<typeof buildReadRequest>

/** The parts of a Messages API response that are used here. */
export type ModelResponse = {
  stop_reason: string | null
  content: readonly { type: string; text?: string }[]
}

export class UnusableOutputError extends Error {}

export function parseResponse(response: ModelResponse, photo: ModelPhoto): PhotoReading {
  if (response.stop_reason !== 'end_turn') {
    throw new UnusableOutputError(`stop_reason ${response.stop_reason}`)
  }
  const text = response.content.filter((block) => block.type === 'text').at(-1)?.text
  let output: unknown
  try {
    output = JSON.parse(text ?? '')
  } catch {
    throw new UnusableOutputError('output is not JSON')
  }
  return validateReading(output, visionSize(photo.width, photo.height))
}

/**
 * One photo, one or two looks at the same time. With two, both must succeed:
 * a single look must not pass as a checked one. A look with unusable output
 * is asked once more.
 */
export async function readPhoto(
  photo: ModelPhoto,
  settings: ReaderSettings,
  knownCardNames: readonly KnownCardName[],
  send: (request: ModelRequest) => Promise<ModelResponse>
): Promise<PhotoReading> {
  const look = async (model: string) => {
    const request = buildReadRequest({ photo, model, effort: settings.effort, knownCardNames })
    try {
      return parseResponse(await send(request), photo)
    } catch (error) {
      if (!(error instanceof UnusableOutputError)) throw error
      return parseResponse(await send(request), photo)
    }
  }

  if (settings.passes === 1) return look(settings.model)
  const [first, second] = await Promise.all([
    look(settings.model),
    look(settings.secondModel ?? settings.model),
  ])
  return reconcileReadings(first, second)
}
