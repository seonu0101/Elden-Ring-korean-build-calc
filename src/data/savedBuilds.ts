// 빌드 플래너: 빌드 계산기의 상태(장비·능력치·버프)를 이름을 붙여 저장하고, 코드로 주고받는다.
import { BUFFS_BY_ID, ITEMS_BY_ID } from '@/data/items'
import { parseSnapshot, type CharacterSnapshot } from '@/stores/character'
import { ATTRIBUTE_KEYS, parseStatsSnapshot, type StatsSnapshot } from '@/stores/stats'
import { PROTECTOR_TYPES } from '@/types'
import type { InventorySlot, Item, ProtectorType } from '@/types'

export const BUILDS_STORAGE_KEY = 'er-planner/builds/v1'
/** 빌드 코드 앞에 붙는 표시 (다른 글자를 잘못 붙여 넣었는지 알아보려고) */
export const BUILD_CODE_PREFIX = 'BC1:'

export interface BuffsState {
  selected: string[]
  pvp: boolean
}

export interface SavedBuild {
  id: string
  name: string
  note: string
  /** 저장한 시각 (ms) */
  savedAt: number
  character: CharacterSnapshot
  stats: Partial<StatsSnapshot>
  buffs: BuffsState
}

let idCounter = 0
export function newBuildId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `build-${Date.now().toString(36)}-${(idCounter++).toString(36)}`
}

function parseBuffs(raw: unknown): BuffsState {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  const selected = Array.isArray(r.selected) ? r.selected.filter((id): id is string => BUFFS_BY_ID.has(id as string)) : []
  return { selected, pvp: r.pvp === true }
}

/** 저장된 빌드 하나를 검사한다. 깨졌으면 null */
export function parseSavedBuild(raw: unknown): SavedBuild | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  const character = parseSnapshot(r.character)
  if (!character || typeof r.id !== 'string') return null
  return {
    id: r.id,
    name: typeof r.name === 'string' && r.name.trim() ? r.name : '이름 없는 빌드',
    note: typeof r.note === 'string' ? r.note : '',
    savedAt: typeof r.savedAt === 'number' ? r.savedAt : 0,
    character,
    stats: parseStatsSnapshot(r.stats),
    buffs: parseBuffs(r.buffs),
  }
}

export function parseSavedBuilds(raw: unknown): SavedBuild[] {
  return Array.isArray(raw) ? raw.map(parseSavedBuild).filter((b): b is SavedBuild => b !== null) : []
}

// ---- 빌드 코드 ----
// 슬롯 uid는 빼고 [아이템 id, 장착 칸]만 담아 짧게 만든다. 불러올 때 uid를 새로 만든다.

type CodeSlot = [string] | [string, number]

function toCodeSlots(slots: InventorySlot[]): CodeSlot[] {
  return [...slots]
    .sort((a, b) => a.order - b.order)
    .map((s) => (s.equipIndex != null ? [s.itemId, s.equipIndex] : [s.itemId]))
}

function fromCodeSlots(list: unknown): InventorySlot[] {
  if (!Array.isArray(list)) return []
  return list
    .filter((s): s is CodeSlot => Array.isArray(s) && typeof s[0] === 'string')
    .map((s, order) => {
      const slot: InventorySlot = { uid: newBuildId(), itemId: s[0], order }
      if (typeof s[1] === 'number') slot.equipIndex = s[1]
      return slot
    })
}

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin)
}

function fromBase64(code: string): string {
  const bin = atob(code)
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))
}

export function encodeBuild(build: Pick<SavedBuild, 'name' | 'note' | 'character' | 'stats' | 'buffs'>): string {
  const p: Record<string, CodeSlot[]> = {}
  for (const type of PROTECTOR_TYPES) p[type] = toCodeSlots(build.character.protectors[type])
  const data = {
    n: build.name,
    o: build.note || undefined,
    w: toCodeSlots(build.character.weapons),
    p,
    t: toCodeSlots(build.character.talismans),
    s: build.stats,
    b: build.buffs,
  }
  return BUILD_CODE_PREFIX + toBase64(JSON.stringify(data))
}

/** 빌드 코드를 풀어 새 빌드로 만든다. 코드가 잘못됐으면 null */
export function decodeBuild(code: string, now = Date.now()): SavedBuild | null {
  const text = code.trim()
  if (!text.startsWith(BUILD_CODE_PREFIX)) return null
  try {
    const d = JSON.parse(fromBase64(text.slice(BUILD_CODE_PREFIX.length))) as Record<string, unknown>
    const pRaw = (typeof d.p === 'object' && d.p !== null ? d.p : {}) as Record<string, unknown>
    const protectors = Object.fromEntries(PROTECTOR_TYPES.map((t) => [t, fromCodeSlots(pRaw[t])])) as Record<
      ProtectorType,
      InventorySlot[]
    >
    return parseSavedBuild({
      id: newBuildId(),
      name: d.n,
      note: d.o,
      savedAt: now,
      character: { weapons: fromCodeSlots(d.w), protectors, talismans: fromCodeSlots(d.t) },
      stats: d.s,
      buffs: d.b,
    })
  } catch {
    return null
  }
}

// ---- 목록에 보여 줄 요약 ----

export interface BuildSummary {
  level: number
  attributes: number[]
  weapons: Item[]
  armor: Item[]
  talismans: Item[]
}

function equipped(slots: InventorySlot[]): Item[] {
  return slots
    .filter((s) => s.equipIndex != null)
    .sort((a, b) => a.equipIndex! - b.equipIndex!)
    .map((s) => ITEMS_BY_ID.get(s.itemId))
    .filter((i): i is Item => i !== undefined)
}

export function summarizeBuild(build: SavedBuild): BuildSummary {
  const attrs = build.stats.attributes
  const attributes = ATTRIBUTE_KEYS.map((k) => attrs?.[k] ?? 0)
  return {
    level: attrs ? attributes.reduce((a, b) => a + b, 0) - 79 : 0,
    attributes,
    weapons: equipped(build.character.weapons),
    armor: PROTECTOR_TYPES.flatMap((t) => equipped(build.character.protectors[t])),
    talismans: equipped(build.character.talismans),
  }
}
