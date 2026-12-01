import { describe, expect, it } from 'vitest'
import { interpolate } from '@i18n-micro/core'
import en from '../../../locales/pages/diary/en.json'
import fr from '../../../locales/pages/diary/fr.json'

describe('diary version translations', () => {
  it.each([
    ['English', en.version],
    ['French', fr.version],
  ])('interpolates the configured version in %s', (_locale, translation) => {
    expect(interpolate(translation, { version: '1.2.3' })).toBe('v1.2.3')
  })
})
