import Image from "next/image"
import { cn } from "@/lib/utils"

interface FlagIconProps {
  countryCode: string
  className?: string
  alt?: string
}

export function FlagIcon({ countryCode, className, alt }: FlagIconProps) {
  return (
    <Image
      src={`/flags/${countryCode.toLowerCase()}.svg`}
      alt={alt || `${countryCode} flag`}
      width={20}
      height={15}
      className={cn("inline-block", className)}
      loading="lazy"
    />
  )
}
