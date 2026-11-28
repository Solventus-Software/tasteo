import { useState } from "react"
import { useTranslations } from "next-intl"
import { validateStep1, validateStep2, validateStep2Hours, validateAllSteps } from "@/lib/validations/onboarding"
import type { FormData } from "@/components/onboarding/types"

export interface ValidationErrors {
  [key: string]: string
}

export const useOnboardingValidation = () => {
  const t = useTranslations('onboarding.validation')
  const [errors, setErrors] = useState<ValidationErrors>({})

  const validateStep = (step: number, formData: FormData) => {
    let result: ReturnType<typeof validateStep1> | ReturnType<typeof validateStep2> | ReturnType<typeof validateStep2Hours> | ReturnType<typeof validateAllSteps>

    switch (step) {
      case 1:
        result = validateStep1(formData, t)
        break
      case 2:
        result = validateStep2(formData, t)
        break
      case 3:
        // Step 3: Operating Hours
        result = validateStep2Hours(formData, t)
        break
      case 5:
        // For step 5, validate all required fields for restaurant creation
        result = validateAllSteps(formData, t)
        break
      default:
        return { isValid: true, errors: {} }
    }

    if (result.success) {
      setErrors({})
      return { isValid: true, errors: {} }
    } else {
      const errorMap: ValidationErrors = {}
      result.error.issues.forEach((issue) => {
        if (issue.path) {
          const field = String(issue.path[0])
          errorMap[field] = issue.message
        }
      })
      setErrors(errorMap)
      return { isValid: false, errors: errorMap }
    }
  }

  const clearErrors = () => {
    setErrors({})
  }

  const getFieldError = (field: string) => {
    return errors[field] || ""
  }

  return {
    errors,
    validateStep,
    clearErrors,
    getFieldError,
  }
} 