import { WebappThemeProvider } from '@/lib/context/webapp-theme-context';

export default function LandingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <WebappThemeProvider forceLight={false}>
      {children}
    </WebappThemeProvider>
  );
}