import Image from "next/image";
import { useTranslations } from "next-intl";
import { ALLERGEN_ICON_MAP } from "@/lib/data/allergens-i18n";

interface AllergenIconProps {
    allergen: string;
    size?: number;
    className?: string;
    variant?: "colored" | "outline";
    title?: string;
}

export function AllergenIcon({
    allergen,
    size = 24,
    className = "",
    variant = "colored",
    title,
}: AllergenIconProps) {
    const t = useTranslations("allergens.items");
    const fileName = ALLERGEN_ICON_MAP[allergen];

    if (!fileName) {
        return null;
    }

    // Build path based on variant
    const iconPath = variant === "outline" 
        ? `/icons/allergens/outline/${fileName}.svg`
        : `/icons/allergens/${fileName}.svg`;

    return (
        <div
            style={{
                width: `${size}px`,
                height: `${size}px`,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
            }}
            className={className}
            title={title}
        >
            <Image
                src={iconPath}
                alt={title || t(`${allergen}.name`)}
                width={size}
                height={size}
                style={{
                    width: "100%",
                    height: "100%",
                }}
            />
        </div>
    );
}
