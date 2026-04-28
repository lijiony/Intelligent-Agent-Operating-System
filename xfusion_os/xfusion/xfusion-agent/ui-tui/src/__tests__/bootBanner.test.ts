import { describe, expect, it } from 'vitest'

import { bootBanner } from '../bootBanner.js'

describe('bootBanner', () => {
  it('uses lowercase xfusion in the narrow fallback banner', () => {
    expect(bootBanner(40)).toContain('xfusion')
    expect(bootBanner(40)).not.toContain('XFusion')
  })
})
