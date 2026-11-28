import { create } from 'zustand'

interface RegisterUIStore {
  isFullscreen: boolean
  setFullscreen: (value: boolean) => void
  toggleFullscreen: () => void
}

export const useRegisterUIStore = create<RegisterUIStore>((set) => ({
  isFullscreen: false,
  setFullscreen: (value) => set({ isFullscreen: value }),
  toggleFullscreen: () => set((state) => ({ isFullscreen: !state.isFullscreen })),
}))
