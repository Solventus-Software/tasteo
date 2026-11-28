import { useId, forwardRef, useState, useEffect, useRef } from "react"
import { cn } from "@/lib/utils"

interface InsetInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string
  error?: string
  inputClassName?: string
}

const InsetInput = forwardRef<HTMLInputElement, InsetInputProps>(
  ({ label, error, className, inputClassName, value, placeholder, onFocus, onBlur, ...props }, ref) => {
    const id = useId()
    const [isFocused, setIsFocused] = useState(false)
    const inputRef = useRef<HTMLInputElement>(null)

    const hasValue = value !== undefined && value !== null && value !== '' && value.toString().trim().length > 0
    const shouldFloat = isFocused || hasValue
    
    // Simple autofill detection: check DOM input value after mount
    useEffect(() => {
      const input = inputRef.current
      if (!input) return
      
      // Check if input has value but React state doesn't (indicates autofill)
      if (input.value && input.value.length > 0 && !value) {
        // Call onChange directly to update React state
        const syntheticEvent = {
          target: input,
          currentTarget: input,
        } as React.ChangeEvent<HTMLInputElement>
        props.onChange?.(syntheticEvent)
      }
    }, [value, props])
    
    return (
      <div className="relative">
        <div className={cn(
          "relative rounded-md border border-input bg-background shadow-xs transition-[color,box-shadow,border-width] outline-none hover:border-orange-400 focus-within:border-2 focus-within:border-orange-500 has-disabled:pointer-events-none has-disabled:cursor-not-allowed has-disabled:opacity-50 has-aria-invalid:border-destructive has-aria-invalid:ring-destructive/20 has-[input:is(:disabled)]:*:pointer-events-none dark:has-aria-invalid:ring-destructive/40",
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
          <input
            id={id}
            ref={(node) => {
              inputRef.current = node
              if (typeof ref === 'function') {
                ref(node)
              } else if (ref) {
                ref.current = node
              }
            }}
            value={value ?? ''}
            onFocus={(e) => {
              setIsFocused(true)
              onFocus?.(e)
            }}
            onBlur={(e) => {
              setIsFocused(false)
              onBlur?.(e)
            }}
            className={cn("flex h-16 w-full bg-transparent px-3 pt-6 pb-2 text-base text-foreground focus-visible:outline-none", inputClassName)}
            placeholder={isFocused && !hasValue ? placeholder : ""}
            {...props}
          />
        </div>
        {error && (
          <p className="mt-1 text-xs text-destructive">{error}</p>
        )}
      </div>
    )
  }
)

InsetInput.displayName = "InsetInput"

export { InsetInput }
