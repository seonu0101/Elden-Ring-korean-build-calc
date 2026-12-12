import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { PROTECTORS } from '@/data/items'
import { talismanEffectText } from '@/data/talismanEffects'
import { useBuffsStore } from '@/stores/buffs'
import { useCharacterStore } from '@/stores/character'
import { useStatsStore } from '@/stores/stats'

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
})

/** 머리 칸에 방어구 하나를 넣고 장착한다 */
function wearHead(id: string) {
  const character = useCharacterStore()
  const slot = character.addItem(id)!
  character.equip({ kind: 'protector', protectorType: 'Head' }, slot.uid)
}

describe('방어구 효과', () => {
  it('원본 사이트 데이터의 효과를 가져온다 (139개)', () => {
    expect(PROTECTORS.filter((p) => p.effects?.length)).toHaveLength(139)
    expect(PROTECTORS.find((p) => p.id === 'queens-crescent-crown')!.effects).toEqual([
      { attribute: 'Intelligence', value: 3, model: 'additive' },
    ])
  })

  it('장착하면 추가 능력치가 최종 능력치에 들어간다', () => {
    const stats = useStatsStore()
    stats.setAttribute('intelligence', 20)
    wearHead('queens-crescent-crown')
    expect(useBuffsStore().equippedArmorWithEffects.map((p) => p.id)).toEqual(['queens-crescent-crown'])
    expect(stats.bonusAttributes.intelligence).toBe(3)
    expect(stats.finalAttributes.intelligence).toBe(23)
  })

  it('최대 HP 배율 같은 효과도 합계에 들어가고, 조건이 붙은 효과는 조건부로 빠진다', () => {
    // 쌍둥이 현자의 휘석 머리: 지력 +6, 최대 HP·스태미나 ×0.91
    wearHead('twinsage-glintstone-crown')
    const others = useBuffsStore().summary.others
    // 기본 캐릭터가 낀 탈리스만 효과와 함께 곱해지므로, 이 방어구 몫만 본다
    const hp = others.find((o) => o.attribute === 'Maximum Health')!
    expect(hp.parts.map((p) => p.value)).toContain(0.91)
    expect(others.find((o) => o.attribute === 'Intelligence')?.parts.map((p) => p.value)).toContain(6)

    setActivePinia(createPinia())
    wearHead('alberichs-pointed-hat')
    const s = useBuffsStore().summary
    expect(s.attack.physical.multiplier).toBe(1)
    expect(s.conditional.map((c) => c.effect.conditions)).toContainEqual(['Thorn Spell'])
  })

  it('효과 문구는 한국어로 (조건 이름 포함)', () => {
    const hat = PROTECTORS.find((p) => p.id === 'alberichs-pointed-hat')!
    expect(talismanEffectText({ effects: hat.effects! })).toContain('가시 주문 시')
    const names = PROTECTORS.flatMap((p) => p.effects ?? []).map((e) => talismanEffectText({ effects: [e] }))
    // 영어 조건·항목 이름이 그대로 남지 않는다
    expect(names.filter((t) => /[A-Za-z]{3,}/.test(t.replace(/PvP|HP|FP/g, '')))).toEqual([])
  })
})
