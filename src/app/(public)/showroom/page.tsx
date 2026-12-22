import Showroom from '@/components/showroom/Showroom';
import { getDepartmentsWithVisibility } from '@/lib/category-promotion';
import { ensureDbReady } from '@/lib/init';
import Link from 'next/link';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: '3D Showroom | Alaya Insider',
  description: 'Turn the models, style a look and browse the Alaya Insider catalogue by department.',
  alternates: { canonical: '/showroom' },
};
export default function ShowroomPage() {
  ensureDbReady();
  const departments = getDepartmentsWithVisibility().map(({ name, slug, is_live }) => ({ name, slug, is_live }));
  return (
    <>
      <h1 className="sr-only">Alaya Insider 3D Showroom</h1>
      <Showroom departments={departments} />
      <nav className="container-page discovery-links" aria-label="Continue shopping">
        {departments
          .filter((d) => d.is_live)
          .map((d) => (
            <Link key={d.slug} href={'/category/' + d.slug}>
              <strong>{d.name}</strong>
              <span>Browse products →</span>
            </Link>
          ))}
      </nav>
    </>
  );
}
