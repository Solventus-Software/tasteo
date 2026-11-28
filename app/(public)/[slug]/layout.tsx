import { BrandTheme } from "@/components/restaurant/brand-theme";

export default function PublicLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return (
        <>
            <BrandTheme />
            {children}
        </>
    );
}
