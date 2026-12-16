/** The app's one marketplace client, with its anonymous sign-in kept in AsyncStorage. */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { configFromEnv, createMarket, type Market } from './market'

const cfg = configFromEnv(process.env.EXPO_PUBLIC_FIREBASE_CONFIG)
export const marketOn = !!cfg
export const market: Market | null = cfg
  ? createMarket(cfg, { get: (k) => AsyncStorage.getItem(k), set: (k, v) => AsyncStorage.setItem(k, v) })
  : null
