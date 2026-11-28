import { WebappThemeProvider } from '@/lib/context/webapp-theme-context';

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <WebappThemeProvider forceLight={true}>
      {children}
    </WebappThemeProvider>
  );
}
