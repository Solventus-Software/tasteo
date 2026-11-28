import { TasteoLogo } from './tasteo-logo';

interface TasteoBrandingProps {
  className?: string;
}

export function TasteoBranding({ className = '' }: TasteoBrandingProps) {
  return (
    <div className={`flex items-center gap-1 ${className}`}>
      <TasteoLogo className="h-9 w-9 text-black" />
      <span
        className="text-[#1A1A1A]"
        style={{ fontFamily: "'Nunito', sans-serif", fontSize: '2rem', fontWeight: 700 }}
      >
        tasteo
      </span>
    </div>
  );
}
