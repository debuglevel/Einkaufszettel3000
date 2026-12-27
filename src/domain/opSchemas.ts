import { z } from 'zod'
import { isValidHlc } from './hlc'
import { UNITS } from './types'
import type { OpBody } from './types'

const hexPublicKey = z.string().regex(/^[0-9a-f]{64}$/, 'must be a 64-character hex public key')

const identifier = z.string().min(1)

const unitSchema = z.enum(UNITS)

const quantitySchema = z.object({
  amount: z.number().finite().positive(),
  unit: unitSchema,
})

const itemSymbolSchema = z.object({
  kind: z.literal('emoji'),
  emoji: z.string().min(1).max(32),
})

const geoPositionSchema = z.object({
  lat: z.number().finite().min(-90).max(90),
  lon: z.number().finite().min(-180).max(180),
  accuracy: z.number().finite().nonnegative(),
})

const isoTimestampSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/, 'must be an ISO 8601 timestamp')

const importSourceSchema = z.object({
  kind: z.literal('recipe'),
  url: z.string().url().optional(),
  title: z.string().min(1),
  importedAt: isoTimestampSchema,
})

const priceObservationSchema = z.object({
  value: z.number().finite().nonnegative(),
  currency: z.literal('EUR'),
  observedAt: isoTimestampSchema,
})

const listPayloadSchema = z.object({
  listId: identifier,
  name: z.string().min(1).optional(),
  emoji: z.string().min(1).optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
})

const itemCreatePayloadSchema = z.object({
  itemId: identifier,
  listId: identifier,
  name: z.string().min(1),
  qty: quantitySchema,
  note: z.string().optional(),
  categoryId: identifier,
  productRef: identifier.optional(),
  source: importSourceSchema.optional(),
  symbol: itemSymbolSchema.optional(),
})

const itemUpdatePayloadSchema = z.object({
  itemId: identifier,
  fields: z
    .object({
      name: z.string().min(1).optional(),
      listId: identifier.optional(),
      qty: quantitySchema.optional(),
      atHome: quantitySchema.nullable().optional(),
      note: z.string().optional(),
      categoryId: identifier.optional(),
      productRef: identifier.optional(),
      symbol: itemSymbolSchema.nullable().optional(),
    })
    .refine((fields) => Object.keys(fields).length > 0, 'fields must not be empty'),
})

const itemCheckPayloadSchema = z.object({
  itemId: identifier,
  storeId: identifier.optional(),
  geo: geoPositionSchema.optional(),
})

const itemIdentifierPayloadSchema = z.object({
  itemId: identifier,
})

const chatMessagePayloadSchema = z.object({
  messageId: identifier,
  text: z.string().min(1).max(2000),
})

const profileSetPayloadSchema = z
  .object({
    memberId: identifier,
    name: z.string().min(1).optional(),
    avatar: z.string().optional(),
  })
  .refine((payload) => payload.name !== undefined || payload.avatar !== undefined, 'must set name or avatar')

const deviceRenamePayloadSchema = z.object({
  devicePub: hexPublicKey,
  name: z.string().min(1),
})

const categoryOverridePayloadSchema = z.object({
  nameKey: identifier,
  categoryId: identifier,
})

const availabilitySetPayloadSchema = z
  .object({
    nameKey: identifier,
    chainId: identifier,
    storeId: identifier.optional(),
    status: z.enum(['available', 'unavailable']),
    price: priceObservationSchema.optional(),
    aisleHint: z.string().optional(),
  })
  .refine((payload) => payload.storeId !== undefined || payload.price !== undefined || payload.aisleHint !== undefined || payload.status === 'unavailable', 'availability with status "available" should carry at least one detail')

const opBodyBaseSchema = z.object({
  groupId: identifier,
  seq: z.number().int().min(1),
  hlc: z.string().refine(isValidHlc, 'must be a hybrid logical clock string "<ms>-<counter>-<devicePub>"'),
})

/**
 * Validation for the full operation body, discriminated by `type` so the
 * payload of each operation type is checked against its own schema.
 */
export const opBodySchema = z.discriminatedUnion('type', [
  opBodyBaseSchema.extend({ type: z.literal('list.create'), payload: listPayloadSchema }),
  opBodyBaseSchema.extend({ type: z.literal('list.update'), payload: listPayloadSchema }),
  opBodyBaseSchema.extend({ type: z.literal('list.delete'), payload: listPayloadSchema }),
  opBodyBaseSchema.extend({ type: z.literal('item.create'), payload: itemCreatePayloadSchema }),
  opBodyBaseSchema.extend({ type: z.literal('item.update'), payload: itemUpdatePayloadSchema }),
  opBodyBaseSchema.extend({ type: z.literal('item.check'), payload: itemCheckPayloadSchema }),
  opBodyBaseSchema.extend({ type: z.literal('item.uncheck'), payload: itemCheckPayloadSchema }),
  opBodyBaseSchema.extend({ type: z.literal('item.delete'), payload: itemIdentifierPayloadSchema }),
  opBodyBaseSchema.extend({ type: z.literal('item.restore'), payload: itemIdentifierPayloadSchema }),
  opBodyBaseSchema.extend({ type: z.literal('chat.message'), payload: chatMessagePayloadSchema }),
  opBodyBaseSchema.extend({ type: z.literal('profile.set'), payload: profileSetPayloadSchema }),
  opBodyBaseSchema.extend({ type: z.literal('device.rename'), payload: deviceRenamePayloadSchema }),
  opBodyBaseSchema.extend({ type: z.literal('category.override'), payload: categoryOverridePayloadSchema }),
  opBodyBaseSchema.extend({ type: z.literal('availability.set'), payload: availabilitySetPayloadSchema }),
])

/** Parse the JSON content of a signed operation into a validated `OpBody`. */
export function parseOpBody(content: string): OpBody {
  const json: unknown = JSON.parse(content)
  return opBodySchema.parse(json)
}
