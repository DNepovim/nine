import { describe, expect, it } from 'vitest'

import { currentScreen, type ScreenFacts } from './current-screen'

const AT_INTRO: ScreenFacts = {
  splashDone: true,
  machine: 'menu',
  tutorial: false,
  menuOverlay: 'none',
  titleDialog: 'none',
  feedbackOpen: false,
  adventureOpen: false,
  multi: { waiting: false, game: false, menu: false, results: false },
}

const at = (facts: Partial<ScreenFacts>) => currentScreen({ ...AT_INTRO, ...facts })
const inRoom = (multi: Partial<ScreenFacts['multi']>) =>
  at({ multi: { ...AT_INTRO.multi, ...multi } })

describe('currentScreen', () => {
  it('is the splash until it is done, whatever is under it', () => {
    expect(at({ splashDone: false, machine: 'paused' })).toBe('splash')
  })

  it('names each machine state by its screen', () => {
    expect(at({ machine: 'menu' })).toBe('intro')
    expect(at({ machine: 'ready' })).toBe('game')
    expect(at({ machine: 'playing' })).toBe('game')
    expect(at({ machine: 'paused' })).toBe('pause')
    expect(at({ machine: 'gameOver' })).toBe('game_over')
  })

  it('calls the game screen the tutorial while a tutorial run is on it', () => {
    expect(at({ machine: 'playing', tutorial: true })).toBe('tutorial')
    expect(at({ machine: 'ready', tutorial: true })).toBe('tutorial')
    expect(at({ machine: 'paused', tutorial: true })).toBe('pause')
  })

  it('names a menu overlay over the intro or the pause screen', () => {
    expect(at({ menuOverlay: 'advanced' })).toBe('options')
    expect(at({ menuOverlay: 'howToPlay', machine: 'paused' })).toBe('how_to_play')
    expect(at({ menuOverlay: 'admin' })).toBe('admin')
  })

  it('names a title dialog only at the intro', () => {
    expect(at({ titleDialog: 'medals' })).toBe('medals')
    expect(at({ titleDialog: 'achievements', machine: 'playing' })).toBe('game')
  })

  it('puts feedback over any screen but the splash', () => {
    expect(at({ feedbackOpen: true, machine: 'paused' })).toBe('feedback')
    expect(at({ feedbackOpen: true, splashDone: false })).toBe('splash')
  })

  it('names the adventure map over the intro', () => {
    expect(at({ adventureOpen: true })).toBe('adventure')
  })

  it('names each multiplayer screen over the intro', () => {
    expect(inRoom({ waiting: true })).toBe('waiting_room')
    expect(inRoom({ game: true })).toBe('multiplayer_game')
    expect(inRoom({ game: true, menu: true })).toBe('multiplayer_pause')
    expect(inRoom({ results: true })).toBe('multiplayer_results')
  })
})
