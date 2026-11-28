"use client"

import { useEffect, useRef, useState } from "react"
import { Check, Copy } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"

interface InviteLinkDialogProps {
  /** The link to share; null keeps the dialog closed. */
  url: string | null
  onClose: () => void
  labels: { title: string; description: string; copy: string; copied: string }
}

/**
 * Shows the link next to a copy button. It is always visible, because old
 * browsers and plain-http installations have no clipboard.
 */
export function InviteLinkDialog({ url, onClose, labels }: InviteLinkDialogProps) {
  const [copied, setCopied] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => setCopied(false), [url])

  const copy = async () => {
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      inputRef.current?.select()
      setCopied(document.execCommand("copy"))
    }
  }

  return (
    <Dialog open={url !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{labels.title}</DialogTitle>
          <DialogDescription>{labels.description}</DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <Input
            ref={inputRef}
            readOnly
            value={url ?? ""}
            aria-label={labels.title}
            onFocus={(event) => event.target.select()}
          />
          <Button type="button" onClick={() => void copy()} className="shrink-0">
            {copied ? <Check className="mr-1 h-4 w-4" /> : <Copy className="mr-1 h-4 w-4" />}
            {copied ? labels.copied : labels.copy}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
