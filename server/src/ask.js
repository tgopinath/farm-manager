/**
 * Symptom questions in plain words: "my goat is not eating and has a swollen belly".
 *
 * Like the photo check, this is a screening aid, not a vet. It says how urgent
 * things look, what is commonly behind such signs, what a farmer can safely do
 * now, and when to call the vet. It never gives drug doses. It answers in the
 * farmer's language (English, Tamil or Hindi) with simple words.
 */
import Anthropic from '@anthropic-ai/sdk'
import { z } from 'zod'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'

const MODEL = process.env.FARM_AI_MODEL || 'claude-opus-5'
const LANGS = { en: 'simple English', ta: 'simple spoken Tamil (Tamil script)', hi: 'simple spoken Hindi (Devanagari script)' }

export const askInput = z.object({
  messages: z.array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().min(1).max(4000) })).min(1).max(20)
    .refine((m) => m.length > 0 && m[m.length - 1].role === 'user'),
  species: z.string().max(20).optional(),
  animal: z.string().max(400).optional(),
  history: z.array(z.string().max(400)).max(12).optional(),
  lang: z.enum(['en', 'ta', 'hi']).optional(),
})

export const VetAnswer = z.object({
  urgency: z.enum(['can_wait', 'watch_closely', 'call_vet_today', 'emergency']),
  answer: z.string().describe('Two to four short sentences that answer the question directly'),
  likelyCauses: z.array(z.string()).describe('Common causes that fit, most likely first, at most 4'),
  doNow: z.array(z.string()).describe('Safe things the farmer can do today, at most 5. No drug doses.'),
  avoid: z.array(z.string()).describe('Things not to do, at most 3'),
  callVetIf: z.array(z.string()).describe('Signs that mean call the vet straight away'),
  followUp: z.array(z.string()).describe('Up to 3 short questions the farmer could answer to narrow it down'),
})

const system = (lang) => `You help small farmers in India look after goats, cows and chickens. A farmer describes what they see, and you help them decide what to do.

You are not a vet and cannot examine the animal. Never claim a diagnosis. Never give drug names with doses or injection instructions; say "ask your vet about medicine" instead. Prefer safe first steps: separate the animal, clean water, shade, soft feed, keep the shed clean, watch and note changes.

Set urgency to "emergency" for: not able to stand, heavy bleeding, bloat with a tight left side and distress, trouble breathing, difficult birth for more than 30 minutes of straining, suspected poisoning, several animals sick or dying suddenly, or signs of a notifiable disease (foot-and-mouth, PPR, lumpy skin, anthrax, Newcastle disease, bird flu). In those cases tell them to call a vet or the local veterinary hospital now, and for suspected outbreaks, to inform the animal husbandry department.

Write in ${LANGS[lang] ?? LANGS.en}. Short sentences, everyday farm words, no medical jargon.`

let client = null
/** Tests swap in a stand-in for Anthropic's client. */
export const setClient = (c) => { client = c }

export async function ask({ messages, species, animal, history, lang = 'en' }) {
  client ??= new Anthropic()
  const context = [
    species ? `Species: ${species}.` : null,
    animal ? `About this animal: ${animal}` : null,
    history?.length ? `Recent health log:\n- ${history.join('\n- ')}` : null,
  ].filter(Boolean).join('\n')

  const turns = messages.map((m, i) => ({
    role: m.role,
    content: i === 0 && context ? `${context}\n\n${m.text}` : m.text,
  }))

  const response = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 8000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: system(lang),
    messages: turns,
    output_config: { effort: 'medium', format: betaZodOutputFormat(VetAnswer) },
  })

  if (response.stop_reason === 'refusal') throw Object.assign(new Error('That question could not be answered.'), { status: 422 })
  if (!response.parsed_output) throw Object.assign(new Error('The answer came back incomplete. Try again.'), { status: 502 })
  return { ...response.parsed_output, model: response.model }
}
