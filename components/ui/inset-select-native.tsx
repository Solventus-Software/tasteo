import { forwardRef } from "react"
import { CustomSelect } from "@/components/ui/custom-select"

interface InsetSelectNativeProps {
  label: string
  value: string
  onChange: (e: { target: { value: string } }) => void
  children: React.ReactNode
  error?: string
  className?: string
  placeholder?: string
}

const InsetSelectNative = forwardRef<HTMLDivElement, InsetSelectNativeProps>(
  ({ label, value, onChange, children, error, className, placeholder }, ref) => {
    const handleChange = (newValue: string) => {
      onChange({ target: { value: newValue } })
    }

    return (
      <CustomSelect
        ref={ref}
        label={label}
        value={value}
        onChange={handleChange}
        error={error}
        className={className}
        placeholder={placeholder}
      >
        {children}
      </CustomSelect>
    )
  }
)

InsetSelectNative.displayName = "InsetSelectNative"

export { InsetSelectNative }
