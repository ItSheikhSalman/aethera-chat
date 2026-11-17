import '@/app/portal.css';

export default function PortalFrame({ children }) {
  return <div className="p-scope"><a className="p-skip" href="#main-content">Skip to content</a>{children}</div>;
}
