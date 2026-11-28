import React, { useId, forwardRef, useState, useRef, useEffect } from "react"
import { cn } from "@/lib/utils"
import { ChevronDownIcon } from "lucide-react"

interface CustomSelectProps {
  label: string
  value: string
  onChange: (value: string) => void
  children: React.ReactNode
  error?: string
  className?: string
  placeholder?: string
}

interface CustomSelectOptionProps {
  value: string
  children: React.ReactNode
}

const CustomSelectOption = ({ value, children }: CustomSelectOptionProps) => {
  return <option value={value}>{children}</option>
}

const CustomSelect = forwardRef<HTMLDivElement, CustomSelectProps>(
  ({ label, value, onChange, children, error, className, placeholder }, ref) => {
    const id = useId()
    const [isOpen, setIsOpen] = useState(false)
    const [, setIsFocused] = useState(false)
    const selectRef = useRef<HTMLDivElement>(null)
    const [selectedOption, setSelectedOption] = useState<React.ReactNode>("")

    // Extract options from children
    const options = React.Children.toArray(children).filter(
      (child): child is React.ReactElement<CustomSelectOptionProps> =>
        React.isValidElement(child) && child.type === CustomSelectOption
    )

    // Find selected option text
    useEffect(() => {
      const option = options.find(opt => opt.props.value === value)
      setSelectedOption(option?.props.children || placeholder || "")
    }, [value, options, placeholder])

    const hasValue = value && value.length > 0
    // const shouldFloat = isFocused || hasValue || isOpen
    const shouldFloat = true

    // Close dropdown when clicking outside
    useEffect(() => {
      const handleClickOutside = (event: MouseEvent) => {
        if (selectRef.current && !selectRef.current.contains(event.target as Node)) {
          setIsOpen(false)
          setIsFocused(false)
        }
      }

      document.addEventListener("mousedown", handleClickOutside)
      return () => document.removeEventListener("mousedown", handleClickOutside)
    }, [])

    const handleOptionClick = (optionValue: string) => {
      onChange(optionValue)
      setIsOpen(false)
      setIsFocused(false)
    }

    return (
      <div className="relative" ref={ref}>
        <div className={cn(
          "relative rounded-md border border-input bg-background shadow-xs transition-[color,box-shadow,border-width] outline-none hover:border-orange-400 focus-within:border-2 focus-within:border-orange-500 has-aria-invalid:border-destructive has-aria-invalid:ring-destructive/20",
          error && "border-destructive ring-destructive/20",
          className
        )}>
          <label
            htmlFor={id}
            className={cn(
              "absolute left-3 transition-all duration-200 ease-in-out text-foreground pointer-events-none",
              shouldFloat 
                ? "top-1 text-sm font-bold" 
                : "top-1/2 -translate-y-1/2 text-sm text-muted-foreground"
            )}
          >
            {label}
          </label>
          <div
            ref={selectRef}
            className="relative"
          >
            <button
              type="button"
              id={id}
              onClick={() => setIsOpen(!isOpen)}
              onFocus={() => setIsFocused(true)}
              onBlur={() => setIsFocused(false)}
              className="flex h-16 w-full items-center justify-between bg-transparent px-3 pt-6 pb-2 text-base text-foreground focus-visible:outline-none text-left"
            >
              <span className={cn(
                !hasValue && !isOpen && "text-muted-foreground"
              )}>
                {selectedOption || placeholder}
              </span>
              <ChevronDownIcon 
                className={cn(
                  "h-6 w-6 text-muted-foreground transition-transform duration-200 -mt-4",
                  isOpen && "rotate-180"
                )}
              />
            </button>
            
            {isOpen && (
              <div className="absolute top-full left-0 right-0 z-50 mt-1 max-h-60 overflow-auto rounded-md border border-input bg-background shadow-lg">
                {options.map((option) => (
                  <button
                    key={option.props.value}
                    type="button"
                    onClick={() => handleOptionClick(option.props.value)}
                    className={cn(
                      "w-full px-3 py-2 text-left text-sm text-foreground transition-colors hover:bg-orange-100 hover:text-orange-900",
                      value === option.props.value && "bg-orange-100 text-orange-900"
                    )}
                  >
                    {option.props.children}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        {error && (
          <p className="mt-1 text-xs text-destructive">{error}</p>
        )}
      </div>
    )
  }
)

CustomSelect.displayName = "CustomSelect"

export { CustomSelect, CustomSelectOption }
