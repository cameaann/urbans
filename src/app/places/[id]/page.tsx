import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getPlace } from '@/lib/place-library';
import { readerClient } from '@/lib/supabase-server';

export default async function PlacePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const place = await getPlace(readerClient(), id);
  if (!place) notFound();

  return (
    <main className="place-page">
      <p>
        <Link href="/">← Map</Link>
      </p>
      <h1>{place.name}</h1>
    </main>
  );
}
