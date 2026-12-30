import { z } from 'zod'

export const portraitPathSchema = z.string().max(512).refine((path) =>
  path.startsWith('portraits/')
  && path.split('/').every((part) => part.length > 0 && !part.startsWith('.') && !/[\\\p{Cc}]/u.test(part))
  && /\.(png|jpe?g|webp|gif|svg)$/i.test(path),
)
export const portraitGallerySchema = z.array(portraitPathSchema)
export const portraitGalleryPath = 'journal/portraits.json'

export const characterSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/).max(64),
  name: z.string().trim().min(1).max(100),
  role: z.string().trim().min(1).max(80),
  meeting: z.string().trim().max(160),
  description: z.string().trim().max(6000),
  portrait: portraitPathSchema.optional(),
})
export const publicJournalSchema = z.array(characterSchema).max(200).refine(
  (characters) => new Set(characters.map(({ id }) => id)).size === characters.length,
  'Идентификаторы персонажей должны быть уникальны.',
)
export const draftSchema = characterSchema.extend({
  notes: z.string().max(10000),
  visible: z.boolean(),
})
export const draftsSchema = z.array(draftSchema).max(200)

export const publicJournalPath = 'journal/characters.json'
export const journalDraftKey = 'my-journey:journal-drafts:v1'

export type Character = z.infer<typeof characterSchema>
export type CharacterDraft = z.infer<typeof draftSchema>
