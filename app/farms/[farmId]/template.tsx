/** Remounts on every navigation, so each page arrives with the same soft rise. */
export default function FarmTemplate({ children }: { children: React.ReactNode }) {
  return <div className="page-in">{children}</div>;
}
