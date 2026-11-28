import './restaurant.css';

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="restaurant-theme">
      {children}
    </div>
  );
}
