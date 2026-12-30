import { createContext, useContext } from 'react'

export const masterContext = createContext<boolean | null>(null)

export function useMasterMode() {
  return useContext(masterContext)
}
