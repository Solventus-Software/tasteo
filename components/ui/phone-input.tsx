"use client"

import React, { useState, useEffect, useMemo } from "react"
import { useLocale, useTranslations } from "next-intl"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Input } from "@/components/ui/input"
import { FlagIcon } from "@/components/ui/flag-icon"
import { cn } from "@/lib/utils"

export interface CountryCode {
  code: string
  dialCode: string
}

const commonCountries: CountryCode[] = [
  { code: "ES", dialCode: "+34" },
  { code: "US", dialCode: "+1" },
  { code: "GB", dialCode: "+44" },
  { code: "FR", dialCode: "+33" },
  { code: "DE", dialCode: "+49" },
  { code: "IT", dialCode: "+39" },
  { code: "PT", dialCode: "+351" },
  { code: "MX", dialCode: "+52" },
  { code: "AR", dialCode: "+54" },
  { code: "BR", dialCode: "+55" },
  { code: "CA", dialCode: "+1" },
  { code: "AU", dialCode: "+61" },
  { code: "JP", dialCode: "+81" },
  { code: "CN", dialCode: "+86" },
  { code: "IN", dialCode: "+91" },
]

interface PhoneInputProps {
  value?: string
  onChange?: (value: string) => void
  placeholder?: string
  className?: string
  disabled?: boolean
  error?: boolean
  defaultCountry?: string
}

export function PhoneInput({
  value = "",
  onChange,
  placeholder,
  className,
  disabled = false,
  error = false,
  defaultCountry = "ES"
}: PhoneInputProps) {
  const t = useTranslations("common")
  const locale = useLocale()
  const countryNames = useMemo(() => new Intl.DisplayNames([locale], { type: "region" }), [locale])
  const [selectedCountry, setSelectedCountry] = useState<CountryCode>(
    commonCountries.find(c => c.code === defaultCountry) || commonCountries[0]
  )
  const [phoneNumber, setPhoneNumber] = useState("")

  useEffect(() => {
    if (value) {
      // Parse existing value to extract country code and phone number
      const country = commonCountries.find(c => value.startsWith(c.dialCode))
      if (country) {
        setSelectedCountry(country)
        setPhoneNumber(value.replace(country.dialCode, "").trim())
      } else {
        setPhoneNumber(value)
      }
    }
  }, [value])

  const handleCountryChange = (countryCode: string) => {
    const country = commonCountries.find(c => c.code === countryCode)
    if (country) {
      setSelectedCountry(country)
      const fullNumber = country.dialCode + " " + phoneNumber
      onChange?.(fullNumber)
    }
  }

  const handlePhoneChange = (newPhoneNumber: string) => {
    // Remove any non-digit characters except spaces and dashes
    const cleaned = newPhoneNumber.replace(/[^\d\s\-]/g, "")
    setPhoneNumber(cleaned)
    
    const fullNumber = selectedCountry.dialCode + " " + cleaned
    onChange?.(fullNumber)
  }

  return (
    <div className={cn("flex gap-2", className)}>
      <Select value={selectedCountry.code} onValueChange={handleCountryChange} disabled={disabled}>
        <SelectTrigger className="w-[120px]">
          <SelectValue>
            <div className="flex items-center gap-2">
              <FlagIcon
                countryCode={selectedCountry.code}
                className="w-5 h-4 object-cover rounded-sm"
                alt={countryNames.of(selectedCountry.code)}
              />
              <span className="text-xs">{selectedCountry.dialCode}</span>
            </div>
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {commonCountries.map((country) => (
            <SelectItem key={country.code} value={country.code}>
              <div className="flex items-center gap-2">
                <FlagIcon
                  countryCode={country.code}
                  className="w-5 h-4 object-cover rounded-sm"
                  alt={countryNames.of(country.code)}
                />
                <span className="text-sm">{countryNames.of(country.code)}</span>
                <span className="text-xs text-muted-foreground">{country.dialCode}</span>
              </div>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      
      <Input
        value={phoneNumber}
        onChange={(e) => handlePhoneChange(e.target.value)}
        placeholder={placeholder ?? t("phonePlaceholder")}
        disabled={disabled}
        className={cn("flex-1", error && "border-destructive")}
      />
    </div>
  )
}
