import { useEffect, useRef, useCallback } from 'react'
import { FormData } from '@/components/onboarding/types'

const STORAGE_KEY_FORM_DATA = 'onboarding-form-data'
const STORAGE_KEY_CURRENT_STEP = 'onboarding-current-step'

// Debounce delay in milliseconds (500ms = save after user stops typing for 500ms)
const DEBOUNCE_DELAY = 500

/**
 * Custom hook to persist onboarding form data and current step to localStorage
 * Uses debouncing to avoid excessive localStorage writes for better performance
 * 
 * @param formData - Current form data state
 * @param currentStep - Current step number
 * @param isLoaded - Whether initial data has been loaded (prevents saving on initial load)
 */
export function useOnboardingPersistence(
  formData: FormData,
  currentStep: number,
  isLoaded: boolean
) {
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null)

  // Debounced save function
  const saveToStorage = useCallback(() => {
    // Check if localStorage is available
    if (typeof window === 'undefined' || !window.localStorage) {
      return
    }

    // Clear existing timer
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current)
    }

    // Set new timer
    debounceTimerRef.current = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY_FORM_DATA, JSON.stringify(formData))
        localStorage.setItem(STORAGE_KEY_CURRENT_STEP, currentStep.toString())
      } catch (error) {
        // Handle quota exceeded or other localStorage errors gracefully
        if (error instanceof Error && error.name === 'QuotaExceededError') {
          console.warn('localStorage quota exceeded, cannot save onboarding data')
        } else {
          console.error('Error saving onboarding data to localStorage:', error)
        }
      }
    }, DEBOUNCE_DELAY)
  }, [formData, currentStep])

  // Save to localStorage when formData or currentStep changes (debounced)
  // Only save after initial load is complete
  useEffect(() => {
    // Don't save on initial load
    if (!isLoaded) {
      return
    }

    saveToStorage()

    // Cleanup timer on unmount
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current)
      }
    }
  }, [formData, currentStep, isLoaded, saveToStorage])

  // Function to clear persisted data (call this on successful completion)
  const clearPersistence = useCallback(() => {
    try {
      localStorage.removeItem(STORAGE_KEY_FORM_DATA)
      localStorage.removeItem(STORAGE_KEY_CURRENT_STEP)
    } catch (error) {
      console.error('Error clearing onboarding data from localStorage:', error)
    }
  }, [])

  return { clearPersistence }
}

