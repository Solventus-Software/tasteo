export interface StaffMember {
  name: string
  email: string
  role: string
  phone?: string
}

export interface OperatingHoursData {
  day_of_week: number
  open_time: string
  close_time: string
  is_closed: boolean
  is_24_hours: boolean
}

export interface FormData {
  restaurantName: string
  description: string
  address: string
  city: string
  province: string
  postalCode: string
  country: string
  phone: string
  email: string
  website: string
  operatingHours: OperatingHoursData[]
  staffMembers: StaffMember[] // This could be typed more specifically if needed
}

export interface UserMetadata {
  dob?: string | null
}