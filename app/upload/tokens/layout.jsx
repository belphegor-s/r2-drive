// Auth is enforced by the parent /upload layout and by middleware.
export const metadata = { title: 'API tokens' };

export default function TokensLayout({ children }) {
  return children;
}
