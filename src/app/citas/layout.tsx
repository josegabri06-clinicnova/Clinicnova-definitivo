import { privateMetadata } from '@/lib/public-pages';

export const metadata = privateMetadata;

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
