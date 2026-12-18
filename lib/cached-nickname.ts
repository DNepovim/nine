import AsyncStorage from '@react-native-async-storage/async-storage'

import { NICKNAME_CACHE_KEY } from '@/constants/storage'

// What the device remembers of the signed-in player's name.
//
// A launch with no connection cannot read `profiles`, and a missing answer is not the
// answer "no nickname" — it used to read as one, and asked a signed-in player to pick a
// name. So the last name the server confirmed is kept beside the profile's id, and used
// only while the server cannot be asked and only for that same profile.
export type CachedNickname = { userId: string; nickname: string }

// The name to show: what the server said if it answered, else the cache — and the cache
// only when it belongs to this profile. `null` is a real answer from the server (the
// player has none) and is never replaced by a cached one.
export function nicknameFor(
  read: { answered: boolean; nickname: string | null },
  cached: CachedNickname | null,
  userId: string,
): string | null {
  if (read.answered) return read.nickname
  return cached?.userId === userId ? cached.nickname : null
}

async function readCachedNickname(): Promise<CachedNickname | null> {
  try {
    const raw = await AsyncStorage.getItem(NICKNAME_CACHE_KEY)
    if (raw === null) return null
    const parsed = JSON.parse(raw) as Partial<CachedNickname>
    return typeof parsed.userId === 'string' && typeof parsed.nickname === 'string'
      ? { userId: parsed.userId, nickname: parsed.nickname }
      : null
  } catch {
    return null
  }
}

// Written after every answer the server gives, so the cache is never older than the last
// time the player was online. No name clears it.
export async function writeCachedNickname(
  userId: string,
  nickname: string | null,
): Promise<void> {
  try {
    if (nickname === null) await AsyncStorage.removeItem(NICKNAME_CACHE_KEY)
    else
      await AsyncStorage.setItem(NICKNAME_CACHE_KEY, JSON.stringify({ userId, nickname }))
  } catch {
    // Storage unavailable: the cost is one launch without a name offline.
  }
}

// The launch's whole answer in one call: the name to start with, and the cache brought up
// to date whenever the server was the one who gave it.
export async function settleNickname(
  read: { answered: boolean; nickname: string | null },
  userId: string,
): Promise<string | null> {
  const nickname = nicknameFor(read, await readCachedNickname(), userId)
  if (read.answered) void writeCachedNickname(userId, read.nickname)
  return nickname
}
