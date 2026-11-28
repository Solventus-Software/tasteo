"use client";
import Link from "next/link";
import { motion } from "motion/react";
import { TasteoLogo } from "@/components/ui/tasteo-logo";

export const Logo = () => {
  return (
    <Link
      href="/dashboard"
      className="relative z-20 flex items-center justify-start gap-2 py-2.5 rounded-md px-3 text-sm font-normal transition-all duration-200"
    >
      <TasteoLogo className="h-6 w-6 shrink-0 text-black dark:text-white" />
      <motion.span
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="whitespace-pre text-black dark:text-white"
        style={{ fontFamily: "'Nunito', sans-serif", fontSize: '1.25rem', fontWeight: 700 }}
      >
        tasteo
      </motion.span>
    </Link>
  );
};

export const LogoIcon = () => {
  return (
    <Link
      href="/dashboard"
      className="relative z-20 flex items-center justify-center py-2.5 rounded-md pl-2 pr-3 text-sm font-normal text-black dark:text-white transition-all duration-200"
    >
      <TasteoLogo className="h-6 w-6 shrink-0 text-black dark:text-white" />
    </Link>
  );
};

