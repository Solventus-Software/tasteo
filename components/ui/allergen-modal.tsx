"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { AllergenBoard } from "./allergen-board";
import { type AllergenInfo, useAllergenMetadata } from "@/lib/data/allergens-i18n";

interface AllergenModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    selectedAllergens?: string[];
    onAllergenSelect?: (allergen: AllergenInfo) => void;
    title?: string;
    description?: string;
    mode?: "view" | "select";
}

export function AllergenModal({
    open,
    onOpenChange,
    selectedAllergens = [],
    onAllergenSelect,
    title,
    mode = "view",
}: AllergenModalProps) {
    const [mounted, setMounted] = useState(false);
    const [isAnimating, setIsAnimating] = useState(false);

    const metadata = useAllergenMetadata();
    const modalTitle = title || metadata.title;
    const handleAllergenClick =
        mode === "select" ? onAllergenSelect : undefined;

    useEffect(() => {
        setMounted(true);
    }, []);

    useEffect(() => {
        if (open) {
            // Use setTimeout to ensure the modal renders first, then animates
            setTimeout(() => {
                setIsAnimating(true);
            }, 10);
            // Disable background scroll completely
            document.body.style.overflow = "hidden";
            document.body.style.position = "fixed";
            document.body.style.width = "100%";
            document.body.style.top = "0";
        } else {
            setIsAnimating(false);
            // Re-enable background scroll
            document.body.style.overflow = "";
            document.body.style.position = "";
            document.body.style.width = "";
            document.body.style.top = "";
        }

        return () => {
            // Cleanup on unmount
            document.body.style.overflow = "";
            document.body.style.position = "";
            document.body.style.width = "";
            document.body.style.top = "";
        };
    }, [open]);

    const handleClose = () => {
        setIsAnimating(false);
        setTimeout(() => {
            onOpenChange(false);
        }, 150);
    };

    const handleBackdropClick = (e: React.MouseEvent) => {
        if (e.target === e.currentTarget) {
            handleClose();
        }
    };

    if (!mounted) {
        return null;
    }

    // Don't render if modal is closed and not animating out
    if (!open && !isAnimating) {
        return null;
    }

    const modalContent = (
        <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 restaurant-theme"
            style={{
                backgroundColor: "rgba(0, 0, 0, 0.6)",
                backdropFilter: "blur(4px)",
                opacity: isAnimating ? 1 : 0,
                transition: "opacity 0.15s ease-out",
                touchAction: "none",
            }}
            onClick={handleBackdropClick}
            onTouchMove={(e) => e.preventDefault()}
            onWheel={(e) => e.preventDefault()}
        >
            <div
                className="relative w-full max-w-[320px] rounded-2xl shadow-2xl overflow-hidden"
                style={{
                    backgroundColor:
                        "rgb(var(--restaurant-background-primary, 248, 250, 252))",
                    transform: isAnimating
                        ? "translateY(0) scale(1)"
                        : "translateY(20px) scale(0.95)",
                    opacity: isAnimating ? 1 : 0,
                    transition: "all 0.2s ease-out",
                    maxHeight: "75vh",
                }}
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="px-3 pt-3 pb-2 border-b border-gray-200/50">
                    <div className="flex items-center justify-between">
                        <h2
                            className="text-base font-semibold"
                            style={{
                                color: "rgb(var(--restaurant-text-primary, 31, 41, 55))",
                            }}
                        >
                            {modalTitle}
                        </h2>
                        <button
                            onClick={handleClose}
                            className="p-1.5 rounded-full hover:bg-gray-100 transition-colors duration-200"
                            style={{
                                color: "rgb(var(--restaurant-text-secondary, 107, 114, 128))",
                            }}
                        >
                            <X size={18} />
                        </button>
                    </div>
                </div>

                {/* Content */}
                <div className="px-3 py-2 overflow-y-auto">
                    <AllergenBoard
                        selectedAllergens={selectedAllergens}
                        onAllergenClick={handleAllergenClick}
                        showLabels={true}
                        iconSize={20}
                        className="gap-1.5"
                    />
                </div>

                {/* Footer */}
                <div className="px-3 pb-3">
                    <div
                        className="p-2 rounded-lg"
                        style={{
                            backgroundColor:
                                "rgb(var(--restaurant-background-secondary, 243, 244, 246))",
                        }}
                    >
                        <p
                            className="text-xs leading-relaxed"
                            style={{
                                color: "rgb(var(--restaurant-text-secondary, 107, 114, 128))",
                            }}
                        >
                            {metadata.disclaimer}
                        </p>
                    </div>
                </div>
            </div>

        </div>
    );

    return createPortal(modalContent, document.body);
}
