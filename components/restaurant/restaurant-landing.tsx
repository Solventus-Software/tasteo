"use client";

import { MARKETING_URL } from "@/lib/config/site"
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { motion } from "framer-motion";
import { MapPin, ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { TasteoLogo } from "@/components/ui/tasteo-logo";

interface RestaurantLandingProps {
  restaurant: {
    id: string;
    name: string;
    slug: string;
    description?: string;
    address?: string;
    contact_phone?: string;
    logo_url?: string;
    cover_image_url?: string;
    accent_color?: string;
    google_place_id?: string;
  };
  slug: string;
}

export function RestaurantLanding({ restaurant, slug }: RestaurantLandingProps) {
  const router = useRouter();
  const [imageLoaded, setImageLoaded] = useState(false);
  const t = useTranslations("landing");

  useEffect(() => {
    router.prefetch(`/${slug}/menu`);
  }, [router, slug]);

  const getRestaurantInitials = (name: string) => {
    return name
      .split(" ")
      .map((word) => word.charAt(0))
      .join("")
      .toUpperCase()
      .slice(0, 2);
  };

  const googleReviewUrl = restaurant.google_place_id
    ? `https://search.google.com/local/writereview?placeid=${restaurant.google_place_id}`
    : null;

  return (
    <div className="restaurant-landing fixed inset-0 flex flex-col bg-[#FAFAF8] overflow-hidden">
      {/* Hero Section - Takes ~40% of viewport */}
      <div className="relative h-[40%] min-h-[180px] flex-shrink-0 overflow-hidden">
        <div className="absolute inset-0">
          {restaurant.cover_image_url ? (
            <Image
              src={restaurant.cover_image_url}
              alt={restaurant.name}
              fill
              priority
              className={`object-cover transition-all duration-700 ease-out ${
                imageLoaded ? "scale-100 opacity-100" : "scale-[1.02] opacity-0"
              }`}
              onLoad={() => setImageLoaded(true)}
            />
          ) : (
            <div
              className="absolute inset-0"
              style={{
                background: 'var(--tasteo-gradient-primary)',
              }}
            />
          )}
        </div>

        {/* Refined gradient overlay */}
        <div className="absolute inset-0 bg-gradient-to-b from-black/10 via-transparent to-black/30" />

        {/* Logo */}
        <motion.div
          className="absolute inset-0 flex items-center justify-center z-10"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.2, ease: [0.25, 0.1, 0.25, 1] }}
        >
          <div className="w-20 h-20 rounded-2xl overflow-hidden bg-white/95 backdrop-blur-sm">
            {restaurant.logo_url ? (
              <Image
                src={restaurant.logo_url}
                alt={`${restaurant.name} logo`}
                fill
                className="object-contain p-2.5"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                <span
                  className="text-xl font-semibold tracking-tight"
                  style={{
                    background: 'var(--tasteo-gradient-primary)',
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                  }}
                >
                  {getRestaurantInitials(restaurant.name)}
                </span>
              </div>
            )}
          </div>
        </motion.div>
      </div>

      {/* Content - Flexible section that fills remaining space */}
      <div className="flex-1 bg-[#FAFAF8] relative z-10 -mt-5 flex flex-col min-h-0">
        <div className="absolute -top-5 left-0 right-0 h-6 bg-[#FAFAF8] rounded-t-[20px]" />

        <div className="relative flex-1 flex flex-col px-6 pt-3 pb-4 max-w-md mx-auto w-full min-h-0">
          {/* Restaurant Info - Compact */}
          <div className="flex-shrink-0">
            <motion.h1
              className="text-[20px] font-semibold text-[#1a1a1a] text-center tracking-[-0.02em] leading-tight"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.3 }}
            >
              {restaurant.name}
            </motion.h1>

            {restaurant.description && (
              <motion.p
                className="mt-2 text-[#6b6b6b] text-center text-[13px] leading-relaxed max-w-sm mx-auto"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.4 }}
              >
                {restaurant.description}
              </motion.p>
            )}

            {/* Location */}
            {restaurant.address && (
              <motion.div
                className="mt-4 flex items-center justify-center gap-2 text-[#777]"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.5 }}
              >
                <MapPin className="w-3.5 h-3.5 flex-shrink-0" strokeWidth={1.5} />
                <span className="text-[12px] tracking-wide">{restaurant.address}</span>
              </motion.div>
            )}
          </div>

          {/* Spacer */}
          <div className="flex-1 min-h-3" />

          {/* Actions - Centered */}
          <div className="flex-shrink-0">
            {/* Primary CTA - View Menu */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.6 }}
            >
              <Link
                href={`/${slug}/menu`}
                className="group flex items-center justify-center gap-3 w-full py-4 rounded-2xl text-white font-semibold text-[16px] tracking-[-0.01em] transition-all duration-200 active:scale-[0.98]"
                style={{
                  background: 'var(--tasteo-gradient-primary)',
                }}
              >
                <span>{t("viewMenu")}</span>
                <ArrowRight
                  className="w-5 h-5 transition-transform duration-200 group-hover:translate-x-0.5"
                  strokeWidth={2}
                />
              </Link>
            </motion.div>

            {/* Google Review */}
            {googleReviewUrl && (
              <motion.div
                className="mt-3"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.4, delay: 0.7 }}
              >
                <a
                  href={googleReviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-center justify-center gap-2 w-full py-3 text-[14px] text-[#777] hover:text-[#555] transition-colors"
                >
                  <svg viewBox="0 0 24 24" className="w-4 h-4">
                    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                  </svg>
                  <span className="font-medium">{t("leaveReview")}</span>
                </a>
              </motion.div>
            )}
          </div>

          {/* Spacer */}
          <div className="flex-1 min-h-3" />

          {/* Powered by Tasteo - Always at bottom */}
          <motion.div
            className="flex-shrink-0 flex items-center justify-center pb-safe"
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.5 }}
            transition={{ duration: 0.4, delay: 0.8 }}
          >
            <a
              href={`${MARKETING_URL}?utm_source=menu&utm_medium=landing&utm_campaign=powered_by&utm_content=${encodeURIComponent(restaurant.slug)}&restaurant=${encodeURIComponent(restaurant.name)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 hover:opacity-80 transition-opacity"
            >
              <span className="text-[11px] text-[#888] tracking-wide">{t("poweredBy")}</span>
              <div className="flex items-center gap-0.5 ml-0.5">
                <TasteoLogo className="h-4 w-4 text-[#555]" />
                <span
                  className="text-[#555]"
                  style={{ fontFamily: "'Nunito', sans-serif", fontSize: '0.875rem', fontWeight: 700 }}
                >
                  tasteo
                </span>
              </div>
            </a>
          </motion.div>
        </div>
      </div>

      <style jsx global>{`
        .restaurant-landing {
          -webkit-font-smoothing: antialiased;
          -moz-osx-font-smoothing: grayscale;
        }

        .pb-safe {
          padding-bottom: env(safe-area-inset-bottom, 8px);
        }

        .line-clamp-2 {
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
      `}</style>
    </div>
  );
}
