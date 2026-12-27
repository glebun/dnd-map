import { useEffect, useState } from 'react'
import type { LocalStudioStatus } from '../types/localStudio'
import { pingLocalStudio } from '../utils/localStudioApi'

export interface UseLocalStudioResult {
  status: LocalStudioStatus
  available: boolean
}

/**
 * Определяет, доступна ли Локальная студия Мастера.
 * В production-сборке (import.meta.env.DEV === false) запрос не выполняется,
 * статус сразу unavailable — кнопки студии на продакшене не показываются.
 */
export function useLocalStudio(): UseLocalStudioResult {
  const [status, setStatus] = useState<LocalStudioStatus>(() =>
    import.meta.env.DEV ? 'checking' : 'unavailable',
  )

  useEffect(() => {
    if (!import.meta.env.DEV) return
    let active = true
    void pingLocalStudio().then((ok) => {
      if (active) setStatus(ok ? 'available' : 'unavailable')
    })
    return () => {
      active = false
    }
  }, [])

  return { status, available: status === 'available' }
}
