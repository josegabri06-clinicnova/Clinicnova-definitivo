import ClientHome from './ClientHome';
import PublicRouter from './PublicRouter';
import { metadataFor } from '@/lib/public-pages';

export const metadata = metadataFor('/');

export default function Page() {
  return <PublicRouter path="/"><ClientHome /></PublicRouter>;
}
