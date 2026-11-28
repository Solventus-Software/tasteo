import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Normalizes a URL by adding https:// protocol if it's missing
 * @param url - The URL to normalize
 * @returns The normalized URL with https:// protocol, or undefined if input is empty
 */
export function normalizeUrl(url: string | undefined): string | undefined {
  if (!url || url.trim() === '') {
    return undefined;
  }
  
  const trimmedUrl = url.trim();
  
  // If URL already has a protocol, return as is
  if (trimmedUrl.match(/^https?:\/\//)) {
    return trimmedUrl;
  }
  
  // Add https:// if no protocol is present
  return `https://${trimmedUrl}`;
}
