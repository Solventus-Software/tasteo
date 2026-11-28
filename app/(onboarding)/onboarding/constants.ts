import {
  Building2,
  CheckCircle,
  Clock,
  CreditCard,
  MapPin,
  Users,
} from "lucide-react"
import { FormData } from "@/components/onboarding/types"

export const defaultOnboardingFormData: FormData = {
  restaurantName: "",
  description: "",
  address: "",
  city: "",
  province: "",
  postalCode: "",
  country: "ES",
  phone: "",
  email: "",
  website: "",
  operatingHours: [
    { day_of_week: 0, open_time: "12:00", close_time: "23:00", is_closed: false, is_24_hours: false },
    { day_of_week: 1, open_time: "12:00", close_time: "23:00", is_closed: false, is_24_hours: false },
    { day_of_week: 2, open_time: "12:00", close_time: "23:00", is_closed: false, is_24_hours: false },
    { day_of_week: 3, open_time: "12:00", close_time: "23:00", is_closed: false, is_24_hours: false },
    { day_of_week: 4, open_time: "12:00", close_time: "23:00", is_closed: false, is_24_hours: false },
    { day_of_week: 5, open_time: "12:00", close_time: "23:00", is_closed: false, is_24_hours: false },
    { day_of_week: 6, open_time: "", close_time: "", is_closed: true, is_24_hours: false },
  ],
  staffMembers: [],
}

export function getOnboardingSteps(t: (key: string) => string, withPlans: boolean) {
  const steps = [
    { id: 1, title: t("step1Title"), description: t("step1Description"), icon: Building2 },
    { id: 2, title: t("step2Title"), description: t("step2Description"), icon: MapPin },
    { id: 3, title: t("step3Title"), description: t("step3Description"), icon: Clock },
    { id: 4, title: t("step4Title"), description: t("step4Description"), icon: Users },
    { id: 5, title: t("step5Title"), description: t("step5Description"), icon: CheckCircle },
    { id: 6, title: t("step6Title"), description: t("step6Description"), icon: CreditCard },
  ]
  return withPlans ? steps : steps.filter((step) => step.id !== 6)
}
